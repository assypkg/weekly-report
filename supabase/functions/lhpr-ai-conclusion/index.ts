const ALLOWED_ORIGINS = new Set([
  "https://assypkg.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5500",
]);

const CATEGORY_GUIDANCE: Record<string, string> = {
  "FOREIGN MATERIAL": "Jaga kebersihan produk dan area kerja. Periksa agar tidak ada benda asing sebelum produk diteruskan.",
  "GORES/GOMPEL": "Hindari gesekan dan benturan saat mengambil, memindahkan, dan menyusun produk.",
  "BAD INSTALLATION": "Pastikan setiap komponen terpasang tepat, rapat, lurus, dan tidak miring.",
  "BERCAK": "Periksa permukaan produk dan jaga agar tidak terkena noda atau kotoran.",
  "KOTOR LEM": "Periksa jumlah dan posisi lem agar tidak berlebih atau mengenai permukaan produk.",
  "BINTIK HITAM/BASAH": "Periksa kebersihan dan kondisi visual permukaan produk sebelum diteruskan.",
  "COATING": "Periksa hasil coating secara merata dan pastikan tidak ada bagian yang terlewat.",
  "FLASH/GATE": "Periksa sisa material pada area gate dan pastikan hasil trimming rapi.",
  "KANGO": "Periksa bentuk dan kondisi komponen sebelum proses berikutnya.",
  "COLOR DIFFERENCE": "Bandingkan warna produk dengan standar dan pisahkan produk yang tidak sesuai."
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
    if (parsed && typeof parsed.default === "string") return parsed.default;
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

  const openAiKey = Deno.env.get("OPENAI_API_KEY") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = getServiceRoleKey();
  if (!openAiKey || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Konfigurasi layanan AI belum lengkap di server." }, 503, corsHeaders);
  }

  let body: any;
  try {
    body = await request.json();
  } catch (_) {
    return jsonResponse({ error: "Format permintaan tidak valid." }, 400, corsHeaders);
  }

  // The model receives category names only. Counts, rates, quantities and production totals
  // remain exclusively in the dashboard and are never sent to the language model.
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

  // A persistent daily budget prevents an exposed public-page endpoint from being called without limit.
  const budgetResponse = await fetch(
    supabaseUrl + "/rest/v1/rpc/consume_lhpr_ai_budget",
    {
      method: "POST",
      headers: {
        "apikey": serviceRoleKey,
        "Authorization": "Bearer " + serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_ip_hash: ipHash, p_daily_limit: 25 }),
    },
  );
  if (!budgetResponse.ok) {
    return jsonResponse({ error: "Pemeriksaan batas penggunaan AI gagal. Gunakan kesimpulan otomatis." }, 503, corsHeaders);
  }
  const withinBudget = await budgetResponse.json();
  if (withinBudget !== true) {
    return jsonResponse({ error: "Batas penyusunan AI harian tercapai. Kesimpulan otomatis tetap tersedia." }, 429, corsHeaders);
  }

  const guidance = categories.map((category) => ({
    category,
    actionGuidance: CATEGORY_GUIDANCE[category],
  }));

  const model = Deno.env.get("OPENAI_MODEL") || "gpt-6.3-astra";
  const aiResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + openAiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      max_output_tokens: 140,
      input: [
        {
          role: "system",
          content: [
            "Anda hanya bertugas menyusun kalimat bahasa Indonesia untuk operator produksi.",
            "Aplikasi telah menentukan jenis reject yang benar. Anda DILARANG menentukan, menambah, menghapus, mengurutkan, atau menafsirkan kategori reject.",
            "Gunakan hanya kategori dan arahan tindakan yang diberikan. Jangan menambahkan jenis reject lain, angka, jumlah kasus, persentase, jumlah pcs, nama produk, atau dugaan penyebab.",
            "Susun 1 sampai 2 kalimat singkat, langsung, sopan, dan mudah dipahami pembaca dengan pendidikan SMP/SMA.",
            "Berikan arahan tindakan yang bisa dilakukan operator. Jangan menyalahkan individu.",
            "Keluarkan hanya JSON sesuai skema."
          ].join(" "),
        },
        {
          role: "user",
          content: JSON.stringify({ defectGuidance: guidance }),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "lhpr_operator_action_text",
          strict: true,
          schema: {
            type: "object",
            properties: { actionText: { type: "string" } },
            required: ["actionText"],
            additionalProperties: false,
          },
        },
      },
    }),
  });

  if (!aiResponse.ok) {
    return jsonResponse({ error: "AI tidak dapat menyusun kalimat saat ini. Kesimpulan otomatis tetap tersedia." }, 502, corsHeaders);
  }

  const aiData = await aiResponse.json();
  let parsed: any;
  try {
    parsed = JSON.parse(extractOutputText(aiData));
  } catch (_) {
    return jsonResponse({ error: "Jawaban AI tidak sesuai format. Gunakan kesimpulan otomatis." }, 502, corsHeaders);
  }

  const actionText = String(parsed?.actionText || "").trim();
  if (!actionText || actionText.length > 500 || /\d|%/.test(actionText)) {
    return jsonResponse({ error: "Jawaban AI tidak lolos validasi isi. Gunakan kesimpulan otomatis." }, 502, corsHeaders);
  }

  // Reject output that introduces another known reject category.
  const normalizedOutput = actionText.toUpperCase();
  const introducedCategory = Object.keys(CATEGORY_GUIDANCE).find((category) =>
    normalizedOutput.includes(category) && !categories.includes(category)
  );
  if (introducedCategory) {
    return jsonResponse({ error: "Jawaban AI menambahkan kategori yang tidak ada pada data. Gunakan kesimpulan otomatis." }, 502, corsHeaders);
  }

  return jsonResponse({ actionText, source: "ai-wording-only" }, 200, corsHeaders);
});
