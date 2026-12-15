(function () {
    "use strict";

    const ACTION_GUIDANCE = {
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

    function getConfig() {
        const config = window.LHPR_AI_CONFIG || {};
        return {
            supabaseUrl: String(config.supabaseUrl || "").trim().replace(/\/+$/, ""),
            publishableKey: String(config.publishableKey || "").trim()
        };
    }

    function isConfigured() {
        const config = getConfig();
        return /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.supabaseUrl) && !!config.publishableKey;
    }

    function fallbackActionText(topDefects) {
        const categories = (Array.isArray(topDefects) ? topDefects : [])
            .map(function (item) { return String(item && item.name || "").trim().toUpperCase(); })
            .filter(function (name, index, list) { return ACTION_GUIDANCE[name] && list.indexOf(name) === index; })
            .slice(0, 3);
        if (!categories.length) {
            return "Belum ada jenis reject yang tercatat. Tetap periksa kondisi produk sebelum diteruskan ke proses berikutnya.";
        }
        return categories.map(function (name) { return ACTION_GUIDANCE[name]; }).join(" ");
    }

    async function generateActionText(topDefects) {
        const config = getConfig();
        if (!isConfigured()) {
            throw new Error("AI belum terhubung. Kesimpulan otomatis berbasis data tetap digunakan.");
        }
        const categories = (Array.isArray(topDefects) ? topDefects : [])
            .map(function (item) { return String(item && item.name || "").trim().toUpperCase(); })
            .filter(function (name, index, list) { return ACTION_GUIDANCE[name] && list.indexOf(name) === index; })
            .slice(0, 3);
        if (!categories.length) throw new Error("Belum ada kategori reject untuk disusun oleh AI.");

        const controller = new AbortController();
        const timeout = window.setTimeout(function () { controller.abort(); }, 18000);
        try {
            const response = await fetch(config.supabaseUrl + "/functions/v1/lhpr-ai-conclusion", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "apikey": config.publishableKey
                },
                body: JSON.stringify({ categories: categories }),
                signal: controller.signal
            });
            const data = await response.json().catch(function () { return {}; });
            if (!response.ok) throw new Error(data.error || "AI gagal menyusun kalimat.");
            const actionText = String(data.actionText || "").trim();
            if (!actionText || actionText.length > 500 || /\d|%/.test(actionText)) {
                throw new Error("Kalimat AI tidak lolos pemeriksaan. Kesimpulan otomatis tetap digunakan.");
            }
            return actionText;
        } catch (error) {
            if (error && error.name === "AbortError") throw new Error("Permintaan AI terlalu lama. Kesimpulan otomatis tetap tersedia.");
            throw error;
        } finally {
            window.clearTimeout(timeout);
        }
    }

    function refreshButtonState() {
        const button = document.getElementById("operatorAiConclusionButton");
        const status = document.getElementById("operatorAiConclusionStatus");
        const ready = isConfigured();
        if (button) {
            button.disabled = !ready;
            button.title = ready ? "AI hanya menyusun kalimat dari jenis reject yang dihitung aplikasi." : "AI menunggu konfigurasi Supabase Edge Function.";
        }
        if (status && !ready) {
            status.textContent = "AI belum dihubungkan. Kesimpulan otomatis berbasis data tetap aktif.";
            status.className = "text-[10px] text-slate-500";
        } else if (status && ready && !status.textContent) {
            status.textContent = "AI siap. AI hanya menyusun kalimat, bukan menghitung data.";
            status.className = "text-[10px] text-emerald-700";
        }
    }

    window.LHPRConclusionAI = {
        isConfigured: isConfigured,
        fallbackActionText: fallbackActionText,
        generateActionText: generateActionText,
        refreshButtonState: refreshButtonState
    };

    document.addEventListener("DOMContentLoaded", refreshButtonState);
})();
