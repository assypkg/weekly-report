// Deployment revision: refresh function deployment after Supabase token permission update.
// Deployment retry after correcting CLI project-ref argument.
const ALLOWED_ORIGINS = new Set([
  "https://assypkg.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5500",
]);

const CATEGORY_GUIDANCE: Record<string, string> = {
  "FOREIGN MATERIAL": "Cegah benda asing pada produk. Periksa kebersihan area, peralatan, produk, dan lakukan line clearance sebelum produksi.",
  "GORES/GOMPEL": "Cegah gores dan gompel. Periksa visual sesuai limit board QC serta hindari benturan dan gesekan selama handling.",
  "BAD INSTALLATION": "Cegah kesalahan pemasangan. Pastikan posisi, arah, kerapatan, kelurusan, dan hasil pemasangan komponen sesuai standar.",
  "BERCAK": "Cegah bercak pada permukaan. Jaga kebersihan tangan, alat bantu, tray, area kerja, dan permukaan produk.",
  "KOTOR LEM": "Cegah lem berlebih atau mengenai area yang tidak semestinya. Periksa jumlah, posisi aplikasi, dan hasil proses lem.",
  "BINTIK HITAM/BASAH": "Periksa kebersihan dan kondisi visual permukaan produk, tray, serta alat bantu dari kotoran atau cairan.",
  "COATING": "Periksa hasil coating secara merata pada seluruh permukaan sesuai standar visual.",
  "FLASH/GATE": "Periksa area gate dan hasil trimming. Pastikan tidak ada sisa material dan permukaan produk tidak rusak.",
  "KANGO": "Periksa bentuk dan kondisi komponen sebelum dirakit serta pastikan sesuai standar visual.",
  "COLOR DIFFERENCE": "Bandingkan warna produk dengan standar atau limit sample QC pada kondisi pencahayaan yang sesuai."
};

function jsonResponse(body: unknown, status: number, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

function getSupabasePublishableKeys(): string[] {
  const values: string[] = [];
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    if (parsed && typeof parsed === "object") {
      Object.values(parsed).forEach((value) => {
        if (typeof value === "string" && value) values.push(value);
      });
    }
  } catch (_) {}
  ["SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY"].forEach((key) => {
    const value = Deno.env.get(key);
    if (value) values.push(value);
  });
  return [...new Set(values)];
}

function getServiceRoleKey(): string {
  const direct = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (typeof parsed.default === "string") return parsed.default;
  } catch (_) {}
  return "";
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function extractOutputText(data: any): string {
  if (typeof data.output_text === "string") return data.output_text;
  const parts: string[] = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && typeof content.text === "string") parts.push(content.text);
    }
  }
  return parts.join("\n").trim();
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin") || "";
  const corsHeaders = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://assypkg.github.io",
    "Access-Control-Allow-Headers": "apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!ALLOWED_ORIGINS.has(origin)) return jsonResponse({ error: "Origin tidak diizinkan." }, 403, corsHeaders);
  if (request.method !== "POST") return jsonResponse({ error: "Metode tidak diizinkan." }, 405, corsHeaders);

  const receivedKey = request.headers.get("apikey") || "";
  const publishableKeys = getSupabasePublishableKeys();
  if (!receivedKey || !publishableKeys.some((key) => safeEqual(receivedKey, key))) {
    return jsonResponse({ error: "Akses tidak valid." }, 401, corsHeaders);
  }

  const groqApiKey = Deno.env.get("GROQ_API_KEY") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = getServiceRoleKey();
  if (!groqApiKey || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Konfigurasi Groq AI belum lengkap di server. Periksa GROQ_API_KEY pada Supabase Secrets." }, 503, corsHeaders);
  }

  let body: any;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Format permintaan tidak valid." }, 400, corsHeaders);
  }

  // Only preselected category names are sent to AI. All counts and report figures stay in the dashboard.
  const rawCategories = Array.isArray(body?.categories) ? body.categories : [];
  const categories = [...new Set(rawCategories
    .filter((value: unknown): value is string => typeof value === "string")
    .map((value: string) => value.trim().toUpperCase())
    .filter((value: string) => Object.prototype.hasOwnProperty.call(CATEGORY_GUIDANCE, value)))].slice(0, 3);

  if (!categories.length) {
    return jsonResponse({ error: "Tidak ada kategori reject yang valid untuk disusun." }, 400, corsHeaders);
  }

  const clientIp = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0].trim()
    || request.headers.get("x-real-ip")
    || "unknown";
  const ipHash = await sha256(clientIp + "|" + (Deno.env.get("LHPR_RATE_LIMIT_SALT") || "lhpr-ai"));

  const budgetResponse = await fetch(supabaseUrl + "/rest/v1/rpc/consume_lhpr_ai_budget", {
    method: "POST",
    headers: {
      "apikey": serviceRoleKey,
      "Authorization": "Bearer " + serviceRoleKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_ip_hash: ipHash, p_daily_limit: 25 }),
  });
  if (!budgetResponse.ok) {
    return jsonResponse({ error: "Pemeriksaan batas penggunaan AI gagal. Gunakan kesimpulan otomatis." }, 503, corsHeaders);
  }
  if (await budgetResponse.json() !== true) {
    return jsonResponse({ error: "Batas penyusunan AI harian tercapai. Kesimpulan otomatis tetap tersedia." }, 429, corsHeaders);
  }

  const guidance = categories.map((category) => ({
    category,
    actionGuidance: CATEGORY_GUIDANCE[category],
  }));
  const categorySchema = {
    type: "object",
    properties: {
      category: { type: "string", enum: categories },
      instructions: { type: "array", items: { type: "string" } },
    },
    required: ["category", "instructions"],
    additionalProperties: false,
  };

  const model = Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-120b";
  const aiResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + groqApiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_tokens: 900,
      messages: [
        {
          role: "system",
          content: [
            "Anda menyusun instruksi tindakan QC Final untuk operator assembly kosmetik.",
            "Buat satu kelompok instruksi untuk setiap kategori yang diberikan, tanpa mengubah nama atau urutannya.",
            "Setiap kategori harus memiliki tepat empat instruksi; keluarkan teks instruksinya saja sebagai empat elemen array.",
            "Gunakan bahasa Indonesia sederhana yang mudah dipahami operator lulusan SMP/SMA, kalimat singkat, spesifik, dan berupa tindakan yang dapat dilakukan.",
            "Gunakan hanya konteks arahan yang diberikan. Jangan mengarang mesin, parameter proses, standar angka, limit, penyebab, atau prosedur yang tidak disebutkan.",
            "Jangan menyalahkan individu. Jangan menulis angka, jumlah kasus, persentase, jumlah pcs, atau nama produk.",
            "Keluarkan hanya JSON sesuai skema."
          ].join(" "),
        },
        {
          role: "user",
          content: JSON.stringify({ defectGuidance: guidance }),
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "lhpr_operator_action_groups",
          strict: true,
          schema: {
            type: "object",
            properties: {
              actionGroups: {
                type: "array",
                items: categorySchema,
              },
            },
            required: ["actionGroups"],
            additionalProperties: false,
          },
        },
      },
    }),
  });

  if (!aiResponse.ok) {
    const providerError = await aiResponse.text().catch(() => "");
    console.error("Groq API error:", aiResponse.status, providerError.slice(0, 1200));
    return jsonResponse({ error: aiResponse.status === 429
      ? "Kuota gratis Groq sedang habis atau mencapai batas. Coba lagi nanti; kesimpulan otomatis tetap tersedia."
      : "Groq AI tidak dapat menyusun instruksi saat ini. Kesimpulan otomatis tetap tersedia." }, 502, corsHeaders);
  }

  const aiData = await aiResponse.json();
  const outputText = aiData?.choices?.[0]?.message?.content;
  let parsed: any;
  try {
    parsed = JSON.parse(typeof outputText === "string" ? outputText : "");
  } catch (_) {
    return jsonResponse({ error: "Jawaban Groq AI tidak sesuai format. Gunakan kesimpulan otomatis." }, 502, corsHeaders);
  }

  const groups = Array.isArray(parsed?.actionGroups) ? parsed.actionGroups : [];
  if (groups.length !== categories.length) {
    return jsonResponse({ error: "AI tidak menghasilkan seluruh kategori. Gunakan kesimpulan otomatis." }, 502, corsHeaders);
  }

  const validatedGroups: Array<{ category: string; instructions: string[] }> = [];
  for (let index = 0; index < categories.length; index++) {
    const group = groups[index];
    const instructions = Array.isArray(group?.instructions) ? group.instructions : [];
    if (group?.category !== categories[index] || instructions.length !== 4 ||
        instructions.some((line: unknown) =>
          typeof line !== "string" || !line.trim() || line.length > 220 || /\d|%/.test(line)
        )) {
      return jsonResponse({ error: "Instruksi AI tidak lolos validasi. Gunakan kesimpulan otomatis." }, 502, corsHeaders);
    }
    validatedGroups.push({
      category: categories[index],
      instructions: instructions.map((line: string) => line.trim()),
    });
  }

  return jsonResponse({ actionGroups: validatedGroups, source: "ai-instructions-by-category" }, 200, corsHeaders);
});
