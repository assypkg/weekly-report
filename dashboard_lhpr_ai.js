(function () {
    "use strict";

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

    async function generateActionGroups(topDefects) {
        const config = getConfig();
        if (!isConfigured()) throw new Error("AI belum terhubung. Kesimpulan otomatis berbasis data tetap digunakan.");

        const categories = (Array.isArray(topDefects) ? topDefects : [])
            .map(function (item) { return String(item && item.name || "").trim().toUpperCase(); })
            .filter(function (name, index, list) { return name && list.indexOf(name) === index; })
            .slice(0, 3);
        if (!categories.length) throw new Error("Belum ada kategori reject untuk disusun oleh AI.");

        const controller = new AbortController();
        const timeout = window.setTimeout(function () { controller.abort(); }, 25000);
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
            if (!response.ok) throw new Error(data.error || "AI gagal menyusun instruksi.");
            const groups = Array.isArray(data.actionGroups) ? data.actionGroups : [];
            if (groups.length !== categories.length) throw new Error("Hasil AI tidak lengkap. Kesimpulan otomatis tetap digunakan.");

            return groups.map(function (group, index) {
                const instructions = Array.isArray(group.instructions) ? group.instructions : [];
                if (group.category !== categories[index] || instructions.length !== 4 ||
                    instructions.some(function (line) {
                        return typeof line !== "string" || !line.trim() || line.length > 220 || /\d|%/.test(line);
                    })) {
                    throw new Error("Instruksi AI tidak lolos validasi. Kesimpulan otomatis tetap digunakan.");
                }
                return { name: group.category, instructions: instructions.map(function (line) { return line.trim(); }) };
            });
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
            button.title = ready ? "AI menyusun instruksi berdasarkan kategori reject yang dihitung aplikasi." : "AI menunggu konfigurasi Supabase Edge Function.";
        }
        if (status && !ready) {
            status.textContent = "AI belum dihubungkan. Kesimpulan otomatis berbasis data tetap aktif.";
            status.className = "text-[10px] text-slate-500";
        } else if (status && ready && !status.textContent) {
            status.textContent = "AI siap. Angka dan kategori tetap dihitung oleh aplikasi.";
            status.className = "text-[10px] text-emerald-700";
        }
    }

    window.LHPRConclusionAI = {
        isConfigured: isConfigured,
        generateActionGroups: generateActionGroups,
        refreshButtonState: refreshButtonState
    };

    document.addEventListener("DOMContentLoaded", refreshButtonState);
})();
