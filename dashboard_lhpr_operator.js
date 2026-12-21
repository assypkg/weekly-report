/* Dashboard LHPR — mode share untuk operator */
(function () {
    "use strict";

    const WEEKS = ["w1", "w2", "w3", "w4", "w5"];
    const STATE_KEY = "dashboard_lhpr_operator_inputs_v1";
    const CONCLUSION_FORMAT_VERSION = 2;
    const MONTHS = {
        JANUARI:1, JAN:1, FEBRUARI:2, FEB:2, MARET:3, MAR:3, APRIL:4, APR:4,
        MEI:5, MAY:5, JUNI:6, JUN:6, JULI:7, JUL:7, AGUSTUS:8, AGU:8, AUG:8,
        SEPTEMBER:9, SEP:9, OKTOBER:10, OKT:10, OCT:10, NOVEMBER:11, NOV:11,
        DESEMBER:12, DES:12, DEC:12
    };

    function defaultInputs() {
        return {
            w1: { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" },
            w2: { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" },
            w3: { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" },
            w4: { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" },
            w5: { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" }
        };
    }
    function defaultRejectFinalTables() {
        return { w1: null, w2: null, w3: null, w4: null, w5: null };
    }
    let weeklyInputs = defaultInputs();
    let rejectFinalTables = defaultRejectFinalTables();
    let rejectFinalTablesScope = "";
    let rejectFinalTargetWeek = "w1";
    function defaultWeeklyVisibility() {
        return { w1: true, w2: true, w3: true, w4: true, w5: true };
    }
    function normalizeWeeklyVisibility(source, legacyValue) {
        const result = defaultWeeklyVisibility();
        WEEKS.forEach(function (week) {
            if (source && typeof source[week] === "boolean") result[week] = source[week];
            else if (typeof legacyValue === "boolean") result[week] = legacyValue;
        });
        return result;
    }
    let weeklyVisibility = defaultWeeklyVisibility();
    let operatorParetoWeek = "w1";
    let operatorConclusionEdited = false;
    let operatorConclusionOverride = "";
    let productionCache = { plantKey: "", periodKey: "", weekTotals: {}, status: "Belum diperiksa" };
    let weeklyInputRefreshTimer = null;
    let weeklyInputIsDirty = false;

    function normalizeInputs(source) {
        const result = {};
        WEEKS.forEach(function (week) {
            const row = source && source[week] ? source[week] : {};
            result[week] = {
                productionOverride: row.productionOverride == null ? "" : String(row.productionOverride),
                rejectPcsOverride: row.rejectPcsOverride == null ? "" : String(row.rejectPcsOverride),
                rejectSorted: row.rejectSorted == null ? "" : String(row.rejectSorted)
            };
        });
        return result;
    }

    function persistState() {
        try {
            localStorage.setItem(STATE_KEY, JSON.stringify({
                weeklyInputs: weeklyInputs,
                rejectFinalTables: rejectFinalTables,
                rejectFinalTablesScope: rejectFinalTablesScope,
                rejectFinalTargetWeek: rejectFinalTargetWeek,
                weeklyVisibility: weeklyVisibility,
                operatorParetoWeek: operatorParetoWeek,
                operatorConclusionFormatVersion: CONCLUSION_FORMAT_VERSION,
                operatorConclusionEdited: operatorConclusionEdited,
                operatorConclusionOverride: operatorConclusionOverride,
                productionCache: productionCache
            }));
        } catch (error) {
            console.warn("Data operator tidak dapat disimpan ke localStorage:", error);
        }
    }

    function flushWeeklyInputRefresh() {
        if (weeklyInputRefreshTimer !== null) {
            clearTimeout(weeklyInputRefreshTimer);
            weeklyInputRefreshTimer = null;
        }
        if (!weeklyInputIsDirty) return;
        weeklyInputIsDirty = false;
        persistState();
        // Jangan menghitung ulang dashboard operator selama pengguna berada di mode Meeting.
        if (window.activeDashboardModeForExport === "operator") renderOperatorDashboard();
    }

    function scheduleWeeklyInputRefresh() {
        weeklyInputIsDirty = true;
        if (weeklyInputRefreshTimer !== null) clearTimeout(weeklyInputRefreshTimer);
        weeklyInputRefreshTimer = setTimeout(flushWeeklyInputRefresh, 600);
    }

    function restoreConclusionState(source) {
        const isCurrentFormat = Number(source && source.operatorConclusionFormatVersion) >= CONCLUSION_FORMAT_VERSION;
        operatorConclusionEdited = isCurrentFormat && !!source.operatorConclusionEdited;
        operatorConclusionOverride = isCurrentFormat ? String(source.operatorConclusionOverride || "") : "";
    }

    function restoreState() {
        try {
            const raw = localStorage.getItem(STATE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                weeklyInputs = normalizeInputs(parsed.weeklyInputs);
                rejectFinalTables = normalizeRejectFinalTables(parsed.rejectFinalTables);
                rejectFinalTablesScope = String(parsed.rejectFinalTablesScope || "");
                rejectFinalTargetWeek = WEEKS.indexOf(parsed.rejectFinalTargetWeek) >= 0 ? parsed.rejectFinalTargetWeek : "w1";
                weeklyVisibility = normalizeWeeklyVisibility(parsed.weeklyVisibility, parsed.weeklyDetailsVisible);
                operatorParetoWeek = WEEKS.indexOf(parsed.operatorParetoWeek) >= 0 ? parsed.operatorParetoWeek : "w1";
                restoreConclusionState(parsed);
                if (parsed.productionCache) productionCache = parsed.productionCache;
            }
        } catch (error) {
            weeklyInputs = defaultInputs();
        }

        if (window.operatorShareExportState) {
            weeklyInputs = normalizeInputs(window.operatorShareExportState.weeklyInputs);
            weeklyVisibility = normalizeWeeklyVisibility(window.operatorShareExportState.weeklyVisibility, window.operatorShareExportState.weeklyDetailsVisible);
            operatorParetoWeek = WEEKS.indexOf(window.operatorShareExportState.operatorParetoWeek) >= 0
                ? window.operatorShareExportState.operatorParetoWeek : operatorParetoWeek;
            restoreConclusionState(window.operatorShareExportState);
            if (window.operatorShareExportState.productionCache) productionCache = window.operatorShareExportState.productionCache;
            rejectFinalTables = normalizeRejectFinalTables(window.operatorShareExportState.rejectFinalTables);
            rejectFinalTablesScope = String(window.operatorShareExportState.rejectFinalTablesScope || "");
            rejectFinalTargetWeek = WEEKS.indexOf(window.operatorShareExportState.rejectFinalTargetWeek) >= 0 ? window.operatorShareExportState.rejectFinalTargetWeek : "w1";
            if (window.operatorShareExportState.activeDashboardMode) {
                window.activeDashboardModeForExport = window.operatorShareExportState.activeDashboardMode;
            }
        }

        // Fallback untuk file HTML yang disimpan: baca nilai input yang ikut tersimpan di HTML.
        WEEKS.forEach(function (week) {
            const productionInput = document.getElementById("operatorProductionOverride_" + week);
            const sortedInput = document.getElementById("operatorRejectSorted_" + week);
            if (productionInput && productionInput.value !== "") weeklyInputs[week].productionOverride = productionInput.value;
            if (sortedInput && sortedInput.value !== "") weeklyInputs[week].rejectSorted = sortedInput.value;
        });
        // Simpan format terbaru; override lama yang berbentuk uraian sudah dikembalikan ke instruksi otomatis.
        persistState();
    }


    function normalizeRejectFinalTables(source) {
        const normalized = defaultRejectFinalTables();
        WEEKS.forEach(function (week) {
            const item = source && source[week];
            if (!item || !Array.isArray(item.rows)) return;
            normalized[week] = {
                rows: item.rows.map(function (row) {
                    return {
                        code: String(row.code || ""),
                        name: String(row.name || ""),
                        rejectQty: parseCountValue(row.rejectQty),
                        productionQty: parseCountValue(row.productionQty),
                        percentage: Number(row.percentage) || 0,
                        lhpr: String(row.lhpr == null ? "" : row.lhpr)
                    };
                }),
                totalReject: parseCountValue(item.totalReject),
                totalProduction: parseCountValue(item.totalProduction),
                totalPercentage: Number(item.totalPercentage) || 0,
                importedAt: String(item.importedAt || ""),
                sourceTotalProvided: !!item.sourceTotalProvided
            };
        });
        return normalized;
    }
    function parseRejectFinalPercent(value) {
        const raw = String(value == null ? "" : value).trim().replace(/%/g, "").replace(/\s/g, "");
        if (!raw) return null;
        const valueNumber = Number(raw.replace(",", "."));
        return Number.isFinite(valueNumber) ? valueNumber : null;
    }
    function parseRejectFinalTable(pasteText) {
        const rows = String(pasteText || "").replace(/\r/g, "").split("\n")
            .map(function (line) { return line.split("\t").map(function (cell) { return String(cell || "").trim(); }); })
            .filter(function (cells) { return cells.some(function (cell) { return cell !== ""; }); });
        const norm = function (value) { return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); };
        let headerIndex = -1, columns = null;
        rows.forEach(function (cells, index) {
            const normalized = cells.map(norm);
            const code = normalized.findIndex(function (cell) { return cell === "KODEITEM"; });
            const name = normalized.findIndex(function (cell) { return cell === "ITEMNAME" || cell === "NAMAPRODUK"; });
            const reject = normalized.findIndex(function (cell) { return cell === "QTYREJECT" || cell === "QTYREJEC" || cell === "QTYREJECTPCS"; });
            const production = normalized.findIndex(function (cell) { return cell === "QTYHASILPRODUKSI" || cell === "HASILPRODUKSI"; });
            let percentage = normalized.findIndex(function (cell) { return cell === "PERCENT" || cell === "PERSEN" || cell === "PERCENTAGE"; });
            if (percentage < 0) percentage = cells.findIndex(function (cell) { return String(cell).trim() === "%"; });
            const lhpr = normalized.findIndex(function (cell) { return cell === "NOURUTSORTIR" || cell === "LHPR"; });
            if ([code, name, reject, production, percentage].every(function (value) { return value >= 0; })) {
                headerIndex = index;
                columns = { code: code, name: name, reject: reject, production: production, percentage: percentage, lhpr: lhpr };
            }
        });
        if (headerIndex < 0 || !columns) throw new Error("Header Excel tidak dikenali. Harus ada KODE ITEM, ITEM NAME, QTY REJECT, QTY HASIL PRODUKSI, dan %.");

        const detailRows = [];
        let totalRow = null;
        rows.slice(headerIndex + 1).forEach(function (cells) {
            if (cells.some(function (cell) { return /^TOTAL\b/i.test(cell); })) {
                totalRow = cells;
                return;
            }
            const code = cells[columns.code] || "";
            const name = cells[columns.name] || "";
            if (!code && !name) return;
            const rejectQty = parseCountValue(cells[columns.reject]);
            const productionQty = parseCountValue(cells[columns.production]);
            const suppliedPercentage = parseRejectFinalPercent(cells[columns.percentage]);
            const percentage = suppliedPercentage !== null ? suppliedPercentage : (productionQty > 0 ? rejectQty / productionQty * 100 : 0);
            detailRows.push({
                code: code,
                name: name,
                rejectQty: rejectQty,
                productionQty: productionQty,
                percentage: percentage,
                lhpr: columns.lhpr >= 0 ? String(cells[columns.lhpr] || "").trim() : ""
            });
        });
        if (!detailRows.length) throw new Error("Tidak ada baris item yang terbaca. Salin mulai dari header hingga baris TOTAL.");

        const calculatedReject = detailRows.reduce(function (sum, row) { return sum + row.rejectQty; }, 0);
        const calculatedProduction = detailRows.reduce(function (sum, row) { return sum + row.productionQty; }, 0);
        const rejectTotalText = totalRow ? String(totalRow[columns.reject] || "").trim() : "";
        const productionTotalText = totalRow ? String(totalRow[columns.production] || "").trim() : "";
        const hasRejectTotal = rejectTotalText !== "";
        const hasProductionTotal = productionTotalText !== "";
        const totalReject = hasRejectTotal ? parseCountValue(rejectTotalText) : calculatedReject;
        const totalProduction = hasProductionTotal ? parseCountValue(productionTotalText) : calculatedProduction;
        const suppliedTotalPercent = totalRow ? parseRejectFinalPercent(totalRow[columns.percentage]) : null;
        const totalPercentage = suppliedTotalPercent !== null ? suppliedTotalPercent : (totalProduction > 0 ? totalReject / totalProduction * 100 : 0);
        return {
            rows: detailRows,
            totalReject: totalReject,
            totalProduction: totalProduction,
            totalPercentage: totalPercentage,
            importedAt: new Date().toISOString(),
            sourceTotalProvided: hasRejectTotal || hasProductionTotal
        };
    }
    function renderRejectFinalTable() {
        const container = document.getElementById("operatorRejectFinalTable");
        if (!container) return;
        const week = rejectFinalTargetWeek;
        const record = rejectFinalTables[week];
        const weekBadge = document.getElementById("operatorRejectFinalTableWeekBadge");
        if (weekBadge) weekBadge.textContent = week.toUpperCase();
        if (!record || !record.rows || !record.rows.length) {
            container.innerHTML = '<div class="py-6 text-center text-xs text-slate-400">Belum ada data rekap sementara reject final untuk ' + week.toUpperCase() + '. Paste data Excel melalui panel samping.</div>';
            return;
        }
        const body = record.rows.map(function (row) {
            return '<tr class="operator-reject-final-row">' +
                '<td class="operator-reject-final-cell operator-reject-final-code">' + escapeHtmlText(row.code) + '</td>' +
                '<td class="operator-reject-final-cell operator-reject-final-name">' + escapeHtmlText(row.name) + '</td>' +
                '<td class="operator-reject-final-cell operator-reject-final-number operator-reject-final-reject">' + row.rejectQty.toLocaleString("id-ID") + '</td>' +
                '<td class="operator-reject-final-cell operator-reject-final-number">' + row.productionQty.toLocaleString("id-ID") + '</td>' +
                '<td class="operator-reject-final-cell operator-reject-final-number operator-reject-final-percent">' + row.percentage.toFixed(2).replace(".", ",") + '%</td>' +
                '<td class="operator-reject-final-cell operator-reject-final-lhpr">' + escapeHtmlText(row.lhpr || "—") + '</td>' +
                '</tr>';
        }).join("");
        const fmt = function (value) { return Number(value || 0).toLocaleString("id-ID"); };
        container.innerHTML =
            '<div class="mb-2 flex flex-wrap items-center justify-between gap-2"><span class="text-[10px] font-bold text-slate-500">DATA UNTUK ' + week.toUpperCase() + '</span><span class="text-[9px] text-slate-400">' + record.rows.length + ' item • ' + (record.importedAt ? new Date(record.importedAt).toLocaleString("id-ID") : "Data tersimpan") + '</span></div>' +
            '<div class="operator-reject-final-scroll overflow-x-auto rounded-lg border border-slate-300">' +
            '<table class="operator-reject-final-table w-full min-w-[900px] text-xs">' +
            '<colgroup><col style="width:16%"><col style="width:36%"><col style="width:12%"><col style="width:15%"><col style="width:8%"><col style="width:13%"></colgroup>' +
            '<thead><tr><th class="operator-reject-final-head text-left">KODE ITEM</th><th class="operator-reject-final-head text-left">ITEM NAME</th><th class="operator-reject-final-head text-right">QTY<br>REJECT</th><th class="operator-reject-final-head text-right">QTY HASIL<br>PRODUKSI</th><th class="operator-reject-final-head text-right">%</th><th class="operator-reject-final-head text-center">LHPR</th></tr></thead>' +
            '<tbody>' + body + '</tbody>' +
            '<tfoot><tr><td colspan="2" class="operator-reject-final-total text-center">TOTAL</td><td class="operator-reject-final-total operator-reject-final-number operator-reject-final-reject">' + fmt(record.totalReject) + '</td><td class="operator-reject-final-total operator-reject-final-number">' + fmt(record.totalProduction) + '</td><td class="operator-reject-final-total operator-reject-final-number">' + record.totalPercentage.toFixed(2).replace(".", ",") + '%</td><td class="operator-reject-final-total text-center">—</td></tr></tfoot>' +
            '</table></div>';
    }
    function updateRejectFinalPasteStatus(message, isError) {
        const status = document.getElementById("operatorRejectFinalPasteStatus");
        if (!status) return;
        status.textContent = message;
        status.className = "text-[10px] leading-relaxed " + (isError ? "text-rose-600" : "text-emerald-700");
    }
    function processRejectFinalPaste(showAlert) {
        const textarea = document.getElementById("operatorRejectFinalPasteBox");
        const weekSelect = document.getElementById("operatorRejectFinalWeek");
        const week = weekSelect && WEEKS.indexOf(weekSelect.value) >= 0 ? weekSelect.value : rejectFinalTargetWeek;
        const pasteText = textarea ? textarea.value : "";
        if (typeof window.validasiMetadataLaporan === "function" && !window.validasiMetadataLaporan(true)) {
            updateRejectFinalPasteStatus("Lengkapi Nama Plant, Label Week Header, serta tanggal mulai dan akhir sebelum memproses data. Teks paste tetap tersimpan.", true);
            return false;
        }
        if (!pasteText.trim()) {
            updateRejectFinalPasteStatus("Paste box masih kosong.", true);
            return false;
        }
        try {
            const parsed = parseRejectFinalTable(pasteText);
            rejectFinalTargetWeek = week;
            rejectFinalTables = normalizeRejectFinalTables(rejectFinalTables);
            rejectFinalTables[week] = parsed;
            weeklyVisibility[week] = true;
            const context = periodContext();
            if (context) rejectFinalTablesScope = plantKey() + "|" + context.key;
            persistState();
            renderInputControls();
            renderOperatorDashboard();
            renderRejectFinalTable();
            updateRejectFinalPasteStatus("Berhasil membaca " + parsed.rows.length + " item untuk " + week.toUpperCase() + ". Total reject " + parsed.totalReject.toLocaleString("id-ID") + " pcs • hasil produksi " + parsed.totalProduction.toLocaleString("id-ID") + " pcs.", false);
            return true;
        } catch (error) {
            updateRejectFinalPasteStatus(error.message, true);
            if (showAlert) alert(error.message);
            return false;
        }
    }
    function changeRejectFinalTargetWeek(week) {
        if (WEEKS.indexOf(week) < 0) return;
        rejectFinalTargetWeek = week;
        persistState();
        renderRejectFinalTable();
        const status = document.getElementById("operatorRejectFinalPasteStatus");
        if (status) {
            const item = rejectFinalTables[week];
            status.textContent = item ? week.toUpperCase() + " tersimpan: " + item.rows.length + " item • " + item.totalReject.toLocaleString("id-ID") + " pcs reject • " + item.totalProduction.toLocaleString("id-ID") + " pcs produksi." : "Belum ada data untuk " + week.toUpperCase() + ". Paste data Excel ke kotak di bawah.";
            status.className = "text-[10px] leading-relaxed text-slate-500";
        }
    }
    function clearRejectFinalTargetWeek() {
        const week = rejectFinalTargetWeek;
        if (!rejectFinalTables[week]) return;
        rejectFinalTables[week] = null;
        persistState();
        renderInputControls();
        renderOperatorDashboard();
        updateRejectFinalPasteStatus("Data Rekap Sementara Reject Final " + week.toUpperCase() + " dihapus.", false);
    }

    function plantKey() {
        const name = String(
            document.getElementById("inputPlantName") &&
            document.getElementById("inputPlantName").value || ""
        ).trim().toUpperCase();
        const hasAlpha = /\\bALPHA\\b/.test(name);
        const hasBeta = /\\bBETA\\b/.test(name);

        // Jangan pernah menganggap nama plant yang belum jelas sebagai Alpha.
        if (hasAlpha === hasBeta) return "";
        return hasBeta ? "beta" : "alpha";
    }

    function periodContext() {
        const startInput = document.getElementById("dashboardReportDateStart");
        const endInput = document.getElementById("dashboardReportDateEnd");
        let startValue = startInput ? String(startInput.value || "") : "";
        let endValue = endInput ? String(endInput.value || "") : "";

        // Backward compatibility for older saved dashboards.
        if (!startValue || !endValue) {
            const source = String(document.getElementById("inputPeriodeText") && document.getElementById("inputPeriodeText").value || "").toUpperCase();
            const yearMatch = source.match(/\b(20\d{2})\b/);
            let month = 0;
            Object.keys(MONTHS).some(function (name) {
                if (new RegExp("\\b" + name + "\\b").test(source)) { month = MONTHS[name]; return true; }
                return false;
            });
            const rangeMatch = source.match(/\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\b/);
            if (!yearMatch || !month || !rangeMatch) return null;
            const padLegacy = value => String(value).padStart(2, "0");
            startValue = yearMatch[1] + "-" + padLegacy(month) + "-" + padLegacy(Number(rangeMatch[1]));
            endValue = yearMatch[1] + "-" + padLegacy(month) + "-" + padLegacy(Number(rangeMatch[2]));
        }

        const parseDate = function (value) {
            const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (!match) return null;
            const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
            const date = new Date(year, month - 1, day);
            return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
        };
        const startDate = parseDate(startValue);
        const endDate = parseDate(endValue);
        if (!startDate || !endDate || startDate > endDate) return null;

        const pad = value => String(value).padStart(2, "0");
        const toISO = date => date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
        const weeks = [];
        let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
        let number = 1;
        while (cursor <= endDate && number <= 5) {
            const daysUntilWednesday = (3 - cursor.getDay() + 7) % 7;
            const segmentEnd = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + daysUntilWednesday);
            if (segmentEnd > endDate) segmentEnd.setTime(endDate.getTime());
            weeks.push({ key: "w" + number, startDate: toISO(cursor), endDate: toISO(segmentEnd) });
            cursor = new Date(segmentEnd.getFullYear(), segmentEnd.getMonth(), segmentEnd.getDate() + 1);
            number++;
        }
        return { startDate: startValue, endDate: endValue, key: startValue + "|" + endValue, weeks: weeks };
    }

    function getCurrentScopedProductionCache() {
        const plant = plantKey();
        const context = periodContext();
        if (!plant || !context || !productionCache) return null;
        if (productionCache.plantKey !== plant || productionCache.periodKey !== context.key) return null;
        return productionCache;
    }

    function refreshProduction(showAlert) {
        const context = periodContext();
        const plant = plantKey();

        // Begitu plant/periode berubah, buang cache lama dari tampilan.
        // Ini mencegah snapshot Beta terbaca ketika laporan yang aktif adalah Alpha (atau sebaliknya).
        const scopeMatches = !!plant && !!context &&
            productionCache &&
            productionCache.plantKey === plant &&
            productionCache.periodKey === context.key;
        if (!scopeMatches) {
            productionCache = {
                plantKey: plant || "",
                periodKey: context ? context.key : "",
                weekTotals: {},
                status: !plant
                    ? "Nama Plant harus menyebut ALPHA atau BETA."
                    : !context
                        ? "Pilih tanggal mulai dan tanggal akhir periode laporan."
                        : "Memeriksa data Performance Plant " + plant.toUpperCase() + "."
            };
        }

        if (!plant) {
            productionCache.status = "Nama Plant tidak dikenali. Gunakan nama yang memuat ALPHA atau BETA.";
            persistState();
            renderInputControls();
            renderOperatorDashboard();
            if (showAlert) alert("Nama Plant harus menyebut ALPHA atau BETA agar data Performance tidak tertukar.");
            return;
        }

        if (typeof window.validasiMetadataLaporan === "function" && !window.validasiMetadataLaporan(false)) {
            productionCache.status = "Lengkapi nama plant, label week, dan periode tanggal laporan.";
            persistState();
            renderOperatorDashboard();
            if (showAlert) window.validasiMetadataLaporan(true);
            return;
        }

        if (!context) {
            productionCache.status = "Pilih tanggal mulai dan tanggal akhir periode laporan.";
            persistState();
            renderOperatorDashboard();
            if (showAlert) alert("Periode Tanggal perlu memuat nama bulan dan tahun. Contoh: 01-21 OKTOBER 2026.");
            return;
        }

        const currentRejectScope = plant + "|" + context.key;
        if (rejectFinalTablesScope && rejectFinalTablesScope !== currentRejectScope) {
            rejectFinalTables = defaultRejectFinalTables();
            rejectFinalTargetWeek = "w1";
        }
        rejectFinalTablesScope = currentRejectScope;

        const cacheMatches = productionCache &&
            productionCache.plantKey === plant &&
            productionCache.periodKey === context.key &&
            productionCache.weekTotals;

        try {
            const storageKey = plant === "beta"
                ? "plant_beta_assembling_jobs_v1"
                : "plant_alpha_assembling_jobs_v1";
            const raw = localStorage.getItem(storageKey);

            if (!raw) {
                if (!cacheMatches) {
                    productionCache = {
                        plantKey: plant,
                        periodKey: context.key,
                        weekTotals: {},
                        status: "Data Performance belum ditemukan pada browser ini."
                    };
                } else {
                    productionCache.status = "Menggunakan snapshot produksi yang tersimpan.";
                }
                if (showAlert) {
                    alert("Data Performance Plant " + plant.toUpperCase() +
                        " belum ditemukan. Buka modul Performance dan pastikan data tersimpan, " +
                        "atau isi Override Produksi per minggu.");
                }
            } else {
                const jobs = JSON.parse(raw);
                if (!Array.isArray(jobs)) throw new Error("Format data Performance bukan array.");

                const totals = {};
                context.weeks.forEach(function (period) {
                    const periodJobs = jobs.filter(function (job) {
                        const date = String(job.date || "").slice(0, 10);
                        return date >= period.startDate && date <= period.endDate;
                    });
                    totals[period.key] = {
                        actualQty: periodJobs.reduce(function (sum, job) {
                            return sum + (Number(job.actQty) || 0);
                        }, 0),
                        jobCount: periodJobs.length,
                        startDate: period.startDate,
                        endDate: period.endDate
                    };
                });

                productionCache = {
                    plantKey: plant,
                    periodKey: context.key,
                    weekTotals: totals,
                    status: "Terhubung ke Performance Plant " + plant.toUpperCase() + " • " + context.key,
                    updatedAt: new Date().toISOString()
                };
                if (showAlert) alert("Data produksi aktual berhasil dibaca dari Performance Plant " + plant.toUpperCase() + ".");
            }
        } catch (error) {
            if (!cacheMatches) {
                productionCache = {
                    plantKey: plant,
                    periodKey: context.key,
                    weekTotals: {},
                    status: "Gagal membaca data Performance: " + error.message
                };
            } else {
                productionCache.status = "Snapshot tersimpan digunakan karena pembacaan Performance gagal.";
            }
            if (showAlert) alert("Tidak dapat membaca data Performance: " + error.message);
        }

        persistState();
        renderInputControls();
        renderOperatorDashboard();
    }

    function getStats(week) {
        const detailRows = dataTabel2.filter(function (item) { return item && item.week === week; });
        const groups = detailRows.filter(function (item) { return item.recordType === "rekapProduk"; });
        const legacy = detailRows.filter(function (item) { return item.recordType !== "rekapProduk"; });

        const cases = groups.reduce(function (sum, group) {
            return sum + getCategoryTemuanTotal(group);
        }, 0) + legacy.length;

        const qcFinalPcs = groups.reduce(function (sum, group) {
            return sum + (group.products || []).reduce(function (sub, product) {
                return sub + parseCountValue(product.reject);
            }, 0);
        }, 0) + legacy.reduce(function (sum, item) {
            return sum + parseCountValue(item.jumlah);
        }, 0);
        const importedTable = rejectFinalTables[week];
        const importedTableExists = !!(importedTable && Array.isArray(importedTable.rows) && importedTable.rows.length);
        const autoPcs = importedTableExists ? parseCountValue(importedTable.totalReject) : qcFinalPcs;
        const input = weeklyInputs[week] || { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" };
        const hasPcsOverride = String(input.rejectPcsOverride).trim() !== "";
        const pcs = importedTableExists ? autoPcs : (hasPcsOverride ? parseCountValue(input.rejectPcsOverride) : autoPcs);
        const hasOverride = String(input.productionOverride).trim() !== "";
        const scopedCache = getCurrentScopedProductionCache();
        const cached = scopedCache && scopedCache.weekTotals && scopedCache.weekTotals[week];
        const hasAuto = !!cached && Number(cached.jobCount) > 0;
        // Nilai Override yang diisi pengguna harus mengalahkan data otomatis Performance.
        const production = hasOverride
            ? parseCountValue(input.productionOverride)
            : (hasAuto ? parseCountValue(cached.actualQty) : null);
        const hasSorted = String(input.rejectSorted).trim() !== "";
        const sorted = hasSorted ? parseCountValue(input.rejectSorted) : null;

        return {
            week: week,
            production: production,
            hasProduction: production !== null,
            productionSource: hasOverride
                ? "Override manual"
                : (hasAuto ? "Performance Plant " + plantKey().toUpperCase() : "Belum tersedia"),
            cases: cases,
            pcs: pcs,
            autoPcs: autoPcs,
            hasImportedTable: importedTableExists,
            hasPcsOverride: hasPcsOverride,
            sorted: sorted,
            hasSorted: hasSorted,
            remaining: sorted === null ? null : Math.max(0, pcs - sorted),
            rate: production !== null && production > 0 ? (pcs / production) * 100 : null
        };
    }

    function focusWeeks(stats) {
        const selector = document.getElementById("selectKpiFocusWeek");
        const mode = selector ? selector.value : "auto";
        if (mode === "all") return WEEKS.slice();
        if (mode !== "auto") return [mode];

        for (let i = WEEKS.length - 1; i >= 0; i--) {
            const value = stats[WEEKS[i]];
            if (value.cases > 0 || value.pcs > 0 || value.hasProduction) return [WEEKS[i]];
        }
        return ["w1"];
    }

    function renderOperatorParetoWeekSelector() {
        WEEKS.forEach(function (week) {
            const button = document.getElementById("operatorParetoWeek_" + week);
            if (!button) return;
            const active = week === operatorParetoWeek;
            button.className = active
                ? "rounded-lg border border-indigo-700 bg-indigo-700 px-4 py-2 text-xs font-extrabold text-white shadow-sm"
                : "rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-indigo-50";
            button.setAttribute("aria-pressed", active ? "true" : "false");
        });
    }

    function renderWeekVisibilityControls() {
        const container = document.getElementById("operatorWeekVisibilityOptions");
        if (!container) return;
        container.innerHTML = WEEKS.map(function (week, index) {
            const checked = weeklyVisibility[week] ? " checked" : "";
            return '<label class="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 cursor-pointer hover:bg-slate-50">' +
                '<span class="text-xs font-semibold text-slate-700">Week ' + (index + 1) + '</span>' +
                '<input type="checkbox" id="operatorWeekVisible_' + week + '" value="' + week + '"' + checked +
                ' onchange="toggleOperatorWeekVisibility(\'' + week + '\',this.checked)" class="h-4 w-4 rounded border-slate-300 accent-blue-600">' +
                '</label>';
        }).join("");
    }

    function renderInputControls() {
        const container = document.getElementById("operatorWeeklyInputsPanel");
        if (!container) return;

        let html = "";
        WEEKS.forEach(function (week) {
            const value = weeklyInputs[week];
            const scopedCache = getCurrentScopedProductionCache();
            const cached = scopedCache && scopedCache.weekTotals && scopedCache.weekTotals[week];
            const manualValue = String(value.productionOverride == null ? "" : value.productionOverride).trim();
            const currentPlant = plantKey();
            const autoText = manualValue
                ? "Override aktif: " + parseCountValue(manualValue).toLocaleString("id-ID") + " pcs"
                : (cached && Number(cached.jobCount) > 0
                    ? Number(cached.actualQty || 0).toLocaleString("id-ID") + " pcs dari Performance " + currentPlant.toUpperCase()
                    : (currentPlant
                        ? "Data Performance " + currentPlant.toUpperCase() + " belum tersedia"
                        : "Pilih nama Plant ALPHA/BETA"));
            const autoRejectPcs = getStats(week).autoPcs;

            html += '<div class="rounded-lg border border-slate-200 p-2 space-y-1.5">' +
                '<div class="flex items-center justify-between"><span class="text-[10px] font-extrabold text-slate-700">' + week.toUpperCase() + '</span>' +
                '<span class="text-[9px] text-slate-400">' + autoText + '</span></div>' +
                '<div class="grid grid-cols-2 gap-2">' +
                '<label class="col-span-2 text-[9px] text-slate-500">Override Produksi (pcs)' +
                '<input id="operatorProductionOverride_' + week + '" type="number" min="0" step="1" value="' + escapeHtmlText(value.productionOverride) +
                '" oninput="updateOperatorWeeklyInput(\'' + week + '\',\'productionOverride\',this.value)" onchange="flushOperatorWeeklyInputUpdate()" placeholder="Otomatis" class="mt-1 w-full rounded border border-slate-300 p-1.5 text-xs text-slate-800"></label>' +
                '<label class="text-[9px] text-slate-500">Override Reject QC Final (pcs)' +
                '<input id="operatorRejectPcsOverride_' + week + '" type="number" min="0" step="1" value="' + escapeHtmlText(value.rejectPcsOverride) +
                '" oninput="updateOperatorWeeklyInput(\'' + week + '\',\'rejectPcsOverride\',this.value)" onchange="flushOperatorWeeklyInputUpdate()" placeholder="Otomatis: ' + autoRejectPcs + '" class="mt-1 w-full rounded border border-slate-300 p-1.5 text-xs text-slate-800"></label>' +
                '<label class="text-[9px] text-slate-500">Reject Disortir (pcs)' +
                '<input id="operatorRejectSorted_' + week + '" type="number" min="0" step="1" value="' + escapeHtmlText(value.rejectSorted) +
                '" oninput="updateOperatorWeeklyInput(\'' + week + '\',\'rejectSorted\',this.value)" onchange="flushOperatorWeeklyInputUpdate()" placeholder="Belum diinput" class="mt-1 w-full rounded border border-slate-300 p-1.5 text-xs text-slate-800"></label>' +
                '<div class="col-span-2 text-[8px] leading-relaxed text-slate-400">Paste Rekap Sementara Reject Final menjadi sumber utama. Kosongkan override untuk memakai total otomatis: ' + autoRejectPcs.toLocaleString("id-ID") + ' pcs.</div>' +
                '</div></div>';
        });
        container.innerHTML = html;
        renderWeekVisibilityControls();
        const targetSelect = document.getElementById("operatorRejectFinalWeek");
        if (targetSelect) targetSelect.value = rejectFinalTargetWeek;
        renderRejectFinalTable();
        const pasteStatus = document.getElementById("operatorRejectFinalPasteStatus");
        if (pasteStatus && !pasteStatus.textContent.trim()) {
            const current = rejectFinalTables[rejectFinalTargetWeek];
            pasteStatus.textContent = current
                ? rejectFinalTargetWeek.toUpperCase() + " tersimpan: " + current.rows.length + " item."
                : "Pilih minggu, lalu paste tabel Rekap Sementara Reject Final dari Excel.";
        }

        const status = document.getElementById("operatorInputStatus");
        if (status) status.textContent = productionCache.status || "Produksi dibaca dari Performance Assembly.";
    }

    function updateWeeklyInput(week, key, value) {
        if (WEEKS.indexOf(week) < 0) return;
        if (key !== "productionOverride" && key !== "rejectPcsOverride" && key !== "rejectSorted") return;
        weeklyInputs = normalizeInputs(weeklyInputs);
        weeklyInputs[week][key] = String(value == null ? "" : value);
        persistState();
        renderOperatorDashboard();
    }


    const OPERATOR_ACTION_GUIDANCE = {
        "FOREIGN MATERIAL": [
            "Sebelum line berjalan, lakukan line clearance dan pastikan area kerja serta peralatan bebas dari benda asing.",
            "Operator pemilihan memeriksa kondisi produk dengan teliti sebelum diteruskan ke proses berikutnya.",
            "Operator semprot memastikan tidak ada foreign material yang tertinggal pada permukaan atau bagian produk.",
            "Pisahkan produk yang ditemukan benda asing dan segera laporkan kepada leader."
        ],
        "GORES/GOMPEL": [
            "Operator pemilihan memeriksa kondisi visual produk sesuai limit board QC.",
            "Hindari benturan dan gesekan antarproduk saat mengambil, memindahkan, atau menyusun produk di line.",
            "Gunakan tray dan kemasan sesuai ketentuan agar produk tidak saling bergesekan.",
            "Pisahkan produk yang gores atau gompel dan laporkan jika temuan berulang."
        ],
        "BAD INSTALLATION": [
            "Pastikan setiap komponen dipasang sesuai posisi dan arah yang benar.",
            "Periksa agar komponen terpasang rapat, lurus, dan tidak miring.",
            "Lakukan pemeriksaan visual pada hasil pemasangan sebelum produk diteruskan.",
            "Pisahkan produk dengan pemasangan tidak sesuai dan laporkan kepada leader."
        ],
        "BERCAK": [
            "Periksa permukaan produk secara menyeluruh sebelum diteruskan ke proses berikutnya.",
            "Jaga kebersihan tangan, alat bantu, tray, dan area kerja agar tidak meninggalkan noda.",
            "Pisahkan produk yang memiliki bercak dan jangan dicampur dengan produk OK."
        ],
        "KOTOR LEM": [
            "Pastikan jumlah dan posisi aplikasi lem sesuai standar proses.",
            "Hindari lem mengenai area permukaan produk yang harus tetap bersih.",
            "Periksa hasil aplikasi lem dan pisahkan produk yang terkena kotor lem."
        ],
        "BINTIK HITAM/BASAH": [
            "Periksa kebersihan permukaan produk sebelum dan sesudah proses.",
            "Pastikan produk, tray, dan alat bantu bebas dari kotoran atau cairan.",
            "Pisahkan produk yang memiliki bintik hitam atau basah untuk pemeriksaan."
        ],
        "COATING": [
            "Periksa hasil coating pada seluruh permukaan sesuai standar visual.",
            "Pastikan proses coating merata dan tidak ada bagian yang terlewat.",
            "Pisahkan produk dengan hasil coating tidak sesuai dan laporkan kepada leader."
        ],
        "FLASH/GATE": [
            "Periksa area gate dan pastikan tidak ada sisa material yang tertinggal.",
            "Lakukan trimming dengan rapi tanpa merusak permukaan produk.",
            "Pisahkan produk yang masih memiliki flash atau gate tidak sesuai standar."
        ],
        "KANGO": [
            "Periksa bentuk dan kondisi komponen sebelum dirakit.",
            "Pastikan komponen tidak berubah bentuk dan sesuai standar visual.",
            "Pisahkan komponen yang tidak sesuai dan laporkan kepada leader."
        ],
        "COLOR DIFFERENCE": [
            "Bandingkan warna produk dengan standar atau limit sample QC.",
            "Periksa warna pada kondisi pencahayaan yang sesuai.",
            "Pisahkan produk dengan warna berbeda dan jangan dicampur dengan produk OK."
        ]
    };
    const OPERATOR_GENERIC_ACTIONS = [
        "Periksa produk secara teliti sesuai standar dan limit board QC.",
        "Pisahkan produk yang tidak sesuai agar tidak tercampur dengan produk OK.",
        "Laporkan temuan kepada leader untuk tindak lanjut."
    ];

    function getOperatorActionInstructions(defects) {
        return (Array.isArray(defects) ? defects : []).slice(0, 3).map(function (item) {
            const name = String(item && item.name || "").trim().toUpperCase();
            const cases = Math.max(0, Number(item && item.cases) || 0);
            return {
                name: name,
                cases: cases,
                instructions: (OPERATOR_ACTION_GUIDANCE[name] || OPERATOR_GENERIC_ACTIONS).slice()
            };
        }).filter(function (item) { return !!item.name && item.cases > 0; });
    }

    function renderOperatorDashboard() {
        const area = document.getElementById("operatorShareArea");
        if (!area) return;

        const plantInput = document.getElementById("inputPlantName");
        const weekInput = document.getElementById("inputWeekText");
        const periodInput = document.getElementById("inputPeriodeText");
        const plantNode = document.getElementById("operatorPlantName");
        const weekNode = document.getElementById("operatorWeekBadge");
        const periodNode = document.getElementById("operatorPeriodBadge");
        if (plantNode) plantNode.textContent = plantInput ? plantInput.value : "ASSEMBLY PLANT";
        if (weekNode) weekNode.textContent = weekInput ? weekInput.value : "WEEK";
        if (periodNode) periodNode.textContent = periodInput ? periodInput.value : "PERIODE";
        renderOperatorParetoWeekSelector();

        const stats = {};
        WEEKS.forEach(function (week) { stats[week] = getStats(week); });
        const selectedWeeks = focusWeeks(stats);
        const selectedStats = selectedWeeks.map(function (week) { return stats[week]; });
        const totalProduction = selectedStats.filter(function (item) { return item.hasProduction; })
            .reduce(function (sum, item) { return sum + item.production; }, 0);
        const knownProductionWeeks = selectedStats.filter(function (item) { return item.hasProduction; }).length;
        const sortedStats = selectedStats.filter(function (item) { return item.hasSorted; });
        const sortedTotal = sortedStats.reduce(function (sum, item) { return sum + item.sorted; }, 0);
        const fmt = function (value) { return Number(value || 0).toLocaleString("id-ID"); };
        const totalRejectPcs = selectedStats.reduce(function (sum, item) { return sum + item.pcs; }, 0);
        const totalRejectCases = selectedStats.reduce(function (sum, item) { return sum + item.cases; }, 0);
        const kpiGrid = document.getElementById("operatorKpiGrid");
        if (kpiGrid) kpiGrid.innerHTML =
            '<div class="operator-kpi-card operator-kpi-card--production rounded-xl border p-4 shadow-sm"><div class="text-xs font-extrabold uppercase tracking-wide text-slate-600">Total Produksi</div><div class="text-2xl font-extrabold text-[#000C6F] mt-2">' + (knownProductionWeeks ? fmt(totalProduction) + ' pcs' : 'Belum tersedia') + '</div><div class="text-xs text-slate-600 mt-1">Sumber: Performance Assembly</div></div>' +
            '<div class="operator-kpi-card operator-kpi-card--reject rounded-xl border p-4 shadow-sm"><div class="text-xs font-extrabold uppercase tracking-wide text-slate-600">Total Reject QC Final</div><div class="text-2xl font-extrabold text-rose-700 mt-2">' + fmt(totalRejectPcs) + ' pcs</div><div class="text-xs font-semibold text-slate-600 mt-1">' + fmt(totalRejectCases) + ' kasus ditemukan</div></div>' +
            '<div class="operator-kpi-card operator-kpi-card--sorted rounded-xl border p-4 shadow-sm"><div class="text-xs font-extrabold uppercase tracking-wide text-slate-600">Reject Sudah Disortir</div><div class="text-2xl font-extrabold text-indigo-700 mt-2">' + (sortedStats.length ? fmt(sortedTotal) + ' pcs' : 'Belum diinput') + '</div><div class="text-xs text-slate-600 mt-1">' + sortedStats.length + '/' + selectedStats.length + ' minggu telah diisi</div></div>';

        let rows = "";
        WEEKS.forEach(function (week) {
            const importedTable = rejectFinalTables[week];
            if (!weeklyVisibility[week]) return;
            if (!importedTable || !Array.isArray(importedTable.rows) || !importedTable.rows.length) return;
            const item = stats[week];
            const prodText = item.hasProduction ? fmt(item.production) : "Belum ada data";
            const sortedText = item.hasSorted ? fmt(item.sorted) : "Belum diinput";
            const remainingText = item.hasSorted ? fmt(item.remaining) : "—";
            const rateText = item.rate === null ? "—" : item.rate.toFixed(2).replace(".", ",") + "%";
            const warning = item.hasSorted && item.sorted > item.pcs;

            rows += '<tr class="hover:bg-slate-50">' +
                '<td class="px-3 py-2.5 font-extrabold text-slate-700">' + week.toUpperCase() + '</td>' +
                '<td class="px-3 py-2.5 text-right font-bold ' + (item.hasProduction ? "text-slate-800" : "text-slate-400") + '">' + prodText + '</td>' +
                '<td class="px-3 py-2.5 text-right font-bold text-slate-700">' + fmt(item.cases) + '</td>' +
                '<td class="px-3 py-2.5 text-right font-extrabold text-rose-700">' + fmt(item.pcs) + '</td>' +
                '<td class="px-3 py-2.5 text-right font-bold text-indigo-700">' + sortedText + '</td>' +
                '<td class="px-3 py-2.5 text-right font-bold ' + (warning ? "text-rose-700" : "text-slate-700") + '">' + (warning ? "Melebihi total reject" : remainingText) + '</td>' +
                '<td class="px-3 py-2.5 text-right font-semibold text-slate-600">' + rateText + '</td></tr>';
        });
        const body = document.getElementById("operatorWeeklyTable");
        if (body) {
            body.innerHTML = rows || '<tr><td colspan="7" class="px-3 py-6 text-center text-xs text-slate-400">Pilih minggu yang ingin ditampilkan dan pastikan datanya sudah dipaste.</td></tr>';
        }
        renderRejectFinalTable();

        const source = document.getElementById("operatorProductionSource");
        if (source) {
            source.textContent = productionCache.status || "Produksi diambil dari Performance Assembly.";
            source.title = productionCache.updatedAt ? "Diperbarui: " + productionCache.updatedAt : "";
        }

        const summaryMap = Object.create(null);
        dataTabel2.forEach(function (group) {
            if (group.recordType === "rekapProduk") {
                const name = String(group.category || "LAINNYA").toUpperCase();
                summaryMap[name] = (summaryMap[name] || 0) + (selectedWeeks.indexOf(group.week) >= 0 ? getCategoryTemuanTotal(group) : 0);
            } else if (selectedWeeks.indexOf(group.week) >= 0) {
                const name = String(group.masalah || "LAINNYA").toUpperCase();
                summaryMap[name] = (summaryMap[name] || 0) + 1;
            }
        });
        const problemList = Object.keys(summaryMap).map(function (name) {
            return { name: name, cases: summaryMap[name] };
        }).filter(function (item) { return item.cases > 0; })
          .sort(function (a, b) { return (b.cases - a.cases) || a.name.localeCompare(b.name, "id"); })
          .slice(0, 5);
        const problemNode = document.getElementById("operatorFocusProblems");
        if (problemNode) {
            let problemHtml = '<div class="text-[10px] font-extrabold text-slate-700">JENIS REJECT TERBANYAK</div>';
            if (!problemList.length) problemHtml += '<p class="text-[10px] text-slate-400">Belum ada temuan QC Final.</p>';
            problemList.forEach(function (item, index) {
                problemHtml += '<div class="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-100 px-2.5 py-2">' +
                    '<span class="text-[10px] font-bold text-slate-700">' + (index + 1) + '. ' + escapeHtmlText(item.name) + '</span>' +
                    '<span class="text-[10px] font-extrabold text-[#000C6F] whitespace-nowrap">' + item.cases + ' kasus</span></div>';
            });
            problemNode.innerHTML = problemHtml;
        }

        const topDefectsForConclusion = problemList.slice(0, 3).map(function (item) {
            return { name: item.name, cases: item.cases };
        });
        const conclusionSummary = totalRejectPcs > 0
            ? "TOTAL REJECT QC FINAL: " + fmt(totalRejectPcs) + " pcs" +
                (totalProduction > 0 ? " dari total produksi " + fmt(totalProduction) + " pcs." : ".")
            : "BELUM ADA JUMLAH REJECT QC FINAL YANG TERCATAT.";
        const instructionGroups = getOperatorActionInstructions(topDefectsForConclusion);
        const conclusionNode = document.getElementById("operatorConclusionText");
        window.LHPRCurrentConclusionFacts = {
            factsText: conclusionSummary,
            topDefects: topDefectsForConclusion
        };
        if (conclusionNode) {
            if (operatorConclusionEdited) {
                if (conclusionNode.innerText !== operatorConclusionOverride) {
                    conclusionNode.innerText = operatorConclusionOverride;
                }
            } else {
                const groupsHtml = instructionGroups.map(function (group) {
                    return '<section class="operator-conclusion-group">' +
                        '<h3 class="operator-conclusion-heading">DITEMUKAN ' + escapeHtmlText(group.name) +
                        ' — ' + fmt(group.cases) + ' KASUS</h3>' +
                        '<ol class="operator-conclusion-list">' +
                        group.instructions.map(function (line) {
                            return '<li>' + escapeHtmlText(line) + '</li>';
                        }).join("") +
                        '</ol></section>';
                }).join("");
                conclusionNode.innerHTML =
                    '<div class="operator-conclusion-summary">' + escapeHtmlText(conclusionSummary) + '</div>' +
                    (groupsHtml || '<p class="operator-conclusion-empty">Belum ada kategori reject yang perlu ditindaklanjuti.</p>');
            }
        }
        if (window.LHPRConclusionAI && typeof window.LHPRConclusionAI.refreshButtonState === "function") {
            window.LHPRConclusionAI.refreshButtonState();
        }

        const productMap = Object.create(null);
        dataTabel2.forEach(function (group) {
            if (selectedWeeks.indexOf(group.week) < 0) return;
            if (group.recordType === "rekapProduk") {
                (group.products || []).forEach(function (product) {
                    const key = String(product.kode || "-") + "|" + String(product.nama || "Tanpa Nama");
                    if (!productMap[key]) productMap[key] = {
                        kode: product.kode || "-",
                        nama: product.nama || "Tanpa Nama",
                        cases: 0,
                        pcs: 0,
                        rejectTypes: Object.create(null)
                    };
                    const count = parseCountValue(product.totalTemuan);
                    productMap[key].cases += count;
                    productMap[key].pcs += parseCountValue(product.reject);
                    const cause = String(group.category || "LAINNYA").toUpperCase();
                    productMap[key].rejectTypes[cause] = (productMap[key].rejectTypes[cause] || 0) + count;
                });
            } else {
                const key = String(group.kode || "-") + "|" + String(group.nama || "Tanpa Nama");
                if (!productMap[key]) productMap[key] = {
                    kode: group.kode || "-",
                    nama: group.nama || "Tanpa Nama",
                    cases: 0,
                    pcs: 0,
                    rejectTypes: Object.create(null)
                };
                const cause = String(group.masalah || "LAINNYA").toUpperCase();
                productMap[key].cases += 1;
                productMap[key].pcs += parseCountValue(group.jumlah);
                productMap[key].rejectTypes[cause] = (productMap[key].rejectTypes[cause] || 0) + 1;
            }
        });
        const allProductCases = Object.values(productMap).reduce(function (sum, item) { return sum + item.cases; }, 0);
        const productList = Object.values(productMap)
            .sort(function (a, b) { return (b.cases - a.cases) || a.nama.localeCompare(b.nama, "id"); })
            .slice(0, 3);
        const itemFocusLabel = selectedWeeks.length === 1 ? selectedWeeks[0].toUpperCase() : "W1-W5";
        const itemNode = document.getElementById("operatorFocusItems");
        if (itemNode) {
            let itemHtml = '<div class="flex items-center justify-between gap-2"><span class="text-[11px] font-extrabold tracking-wide text-slate-500">TOP 3 ITEM PALING KRITIS (' + itemFocusLabel + ')</span><span class="rounded-lg bg-amber-50 p-1.5 text-amber-600"><i data-lucide="package-x" class="w-4 h-4"></i></span></div>';
            if (!productList.length) itemHtml += '<p class="text-[10px] text-slate-400">Belum ada produk dengan temuan.</p>';
            productList.forEach(function (item, index) {
                const pct = allProductCases > 0 ? ((item.cases / allProductCases) * 100).toFixed(1) : "0.0";
                const causes = Object.keys(item.rejectTypes).sort(function (a, b) {
                    return (item.rejectTypes[b] - item.rejectTypes[a]) || a.localeCompare(b, "id");
                }).map(function (name) {
                    return '<div class="inline-flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[9px] font-bold text-slate-600"><span>' +
                        escapeHtmlText(name) + '</span><span class="text-slate-800">' + item.rejectTypes[name] + ' kasus</span></div>';
                }).join("");
                itemHtml += '<div class="rounded-lg bg-amber-50/70 px-3 py-2.5 space-y-2">' +
                    '<div class="flex items-start justify-between gap-3"><div class="min-w-0 flex-1"><div class="flex items-start gap-1.5"><span class="text-[11px] font-extrabold text-amber-600">' +
                    (index + 1) + '.</span><span class="text-[11px] font-extrabold leading-snug text-slate-800">' + escapeHtmlText(item.nama) +
                    '</span></div><div class="pl-4 text-[10px] font-semibold text-slate-500">' + escapeHtmlText(item.kode) +
                    '</div></div><div class="shrink-0 text-right"><span class="text-[12px] font-extrabold text-amber-700">' + item.cases +
                    ' kasus</span><span class="block text-[10px] font-semibold text-slate-500">' + item.pcs.toLocaleString("id-ID") +
                    ' pcs · ' + pct + '%</span></div></div><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">' + causes + '</div></div>';
            });
            itemNode.innerHTML = itemHtml;
        }

        if (window.activeDashboardModeForExport === "operator" &&
            typeof window.drawOperatorFinalRejectChart === "function") {
            window.drawOperatorFinalRejectChart(operatorParetoWeek);
        }
        if (window.lucide && typeof window.lucide.createIcons === "function") window.lucide.createIcons();
    }

    function switchMode(mode) {
        const previous = window.activeDashboardModeForExport === "operator" ? "operator" : "meeting";
        const selected = mode === "operator" ? "operator" : "meeting";
        window.activeDashboardModeForExport = selected;
        if (document.body && document.body.classList) document.body.classList.toggle("operator-share-print", selected === "operator");
        const meeting = document.getElementById("captureArea");
        const operator = document.getElementById("operatorShareArea");
        const meetingButton = document.getElementById("btnModeMeeting");
        const operatorButton = document.getElementById("btnModeOperator");
        const hint = document.getElementById("dashboardModeHint");

        if (meeting) meeting.classList.toggle("hidden", selected !== "meeting");
        if (operator) operator.classList.toggle("hidden", selected !== "operator");

        if (meetingButton) meetingButton.className = selected === "meeting"
            ? "flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold bg-slate-800 text-white shadow-sm"
            : "flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200";
        if (operatorButton) operatorButton.className = selected === "operator"
            ? "flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold bg-[#000C6F] text-white shadow-sm"
            : "flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-indigo-50";

        if (hint) hint.textContent = selected === "operator"
            ? "Mode Operator: ringkasan produksi, temuan QC Final, dan pengingat ketelitian kerja."
            : "Mode Meeting: analisis lengkap untuk evaluasi manajemen dan QC.";

        if (selected === "operator") {
            refreshProduction(false);
        } else if (previous === "operator" && typeof window.renderSemuaData === "function") {
            // Gambar ulang laporan Meeting hanya saat kembali dari mode Operator.
            window.renderSemuaData();
        }
    }

    function getActiveArea() {
        return document.getElementById((window.activeDashboardModeForExport === "operator") ? "operatorShareArea" : "captureArea");
    }

    window.switchDashboardMode = function (mode) {
        window.activeDashboardModeForExport = mode === "operator" ? "operator" : "meeting";
        switchMode(mode);
    };
    window.refreshOperatorProductionCache = function (showAlert) { refreshProduction(!!showAlert); };
    window.updateOperatorWeeklyInput = function (week, key, value) {
        if (WEEKS.indexOf(week) < 0 || (key !== "productionOverride" && key !== "rejectPcsOverride" && key !== "rejectSorted")) return;
        weeklyInputs[week][key] = String(value == null ? "" : value);
        scheduleWeeklyInputRefresh();
    };
    window.flushOperatorWeeklyInputUpdate = flushWeeklyInputRefresh;
    window.addEventListener("pagehide", flushWeeklyInputRefresh);
    window.generateOperatorAIConclusion = async function () {
        const button = document.getElementById("operatorAiConclusionButton");
        const status = document.getElementById("operatorAiConclusionStatus");
        const currentFacts = window.LHPRCurrentConclusionFacts || {};
        const ai = window.LHPRConclusionAI;

        if (!ai || typeof ai.generateActionGroups !== "function" || !ai.isConfigured()) {
            if (status) {
                status.textContent = "AI belum dihubungkan. Kesimpulan otomatis berbasis data tetap digunakan.";
                status.className = "text-[10px] text-amber-700";
            }
            return;
        }
        if (!Array.isArray(currentFacts.topDefects) || !currentFacts.topDefects.length) {
            if (status) {
                status.textContent = "Belum ada jenis reject yang dapat disusun oleh AI.";
                status.className = "text-[10px] text-slate-500";
            }
            return;
        }

        if (button) {
            button.disabled = true;
            button.textContent = "Menyusun...";
        }
        if (status) {
            status.textContent = "AI sedang menyusun empat instruksi untuk setiap kategori reject.";
            status.className = "text-[10px] text-indigo-700";
        }

        try {
            const aiGroups = await ai.generateActionGroups(currentFacts.topDefects);
            const casesByCategory = Object.create(null);
            currentFacts.topDefects.forEach(function (item) {
                casesByCategory[String(item.name || "").trim().toUpperCase()] = Math.max(0, Number(item.cases) || 0);
            });
            const groupedInstructions = aiGroups.map(function (group) {
                return "DITEMUKAN " + group.name + " (" +
                    Number(casesByCategory[group.name] || 0).toLocaleString("id-ID") + " KASUS):\n" +
                    group.instructions.map(function (line, index) { return (index + 1) + ". " + line; }).join("\n");
            }).join("\n\n");
            const finalText = [currentFacts.factsText, groupedInstructions].filter(Boolean).join("\n\n");

            operatorConclusionOverride = finalText;
            operatorConclusionEdited = true;
            persistState();
            const conclusionNode = document.getElementById("operatorConclusionText");
            if (conclusionNode) conclusionNode.innerText = finalText;
            if (status) {
                status.textContent = "Instruksi AI berhasil dibuat untuk setiap kategori. Angka dan kategori tetap berasal dari data dashboard.";
                status.className = "text-[10px] text-emerald-700";
            }
        } catch (error) {
            if (status) {
                status.textContent = (error && error.message) ? error.message : "AI gagal menyusun instruksi. Kesimpulan otomatis tetap digunakan.";
                status.className = "text-[10px] text-amber-700";
            }
        } finally {
            if (button) {
                button.disabled = !ai.isConfigured();
                button.textContent = "Susun instruksi dengan AI";
            }
        }
    };

    window.updateOperatorConclusion = function (value) {
        operatorConclusionOverride = String(value == null ? "" : value);
        operatorConclusionEdited = true;
        persistState();
    };
    window.resetOperatorConclusion = function () {
        operatorConclusionEdited = false;
        operatorConclusionOverride = "";
        persistState();
        renderOperatorDashboard();
    };
    window.resetOperatorShareData = function () {
        weeklyInputs = defaultInputs();
        rejectFinalTables = defaultRejectFinalTables();
        rejectFinalTablesScope = "";
        rejectFinalTargetWeek = "w1";
        weeklyVisibility = defaultWeeklyVisibility();
        operatorParetoWeek = "w1";
        operatorConclusionEdited = false;
        operatorConclusionOverride = "";
        productionCache = { plantKey: "", periodKey: "", weekTotals: {}, status: "Belum diperiksa" };
        try { localStorage.removeItem(STATE_KEY); } catch (error) {}
        window.operatorShareExportState = null;
        const pasteBox = document.getElementById("operatorRejectFinalPasteBox");
        if (pasteBox) pasteBox.value = "";
        const pasteStatus = document.getElementById("operatorRejectFinalPasteStatus");
        if (pasteStatus) pasteStatus.textContent = "Data sudah dikosongkan. Lengkapi identitas laporan sebelum paste data baru.";
        const inputStatus = document.getElementById("operatorInputStatus");
        if (inputStatus) inputStatus.textContent = "Data operator sudah dikosongkan.";
        renderInputControls();
        renderOperatorDashboard();
    };

    window.renderOperatorDashboard = renderOperatorDashboard;
    // Dipakai fungsi cetak PDF agar grafik selalu memakai Week yang sedang dipilih.
    window.getOperatorParetoWeek = function () { return operatorParetoWeek; };
    window.setOperatorParetoWeek = function (week) {
        if (WEEKS.indexOf(week) < 0) return;
        operatorParetoWeek = week;
        persistState();
        renderOperatorParetoWeekSelector();
        if (window.activeDashboardModeForExport === "operator" &&
            typeof window.drawOperatorFinalRejectChart === "function") {
            window.drawOperatorFinalRejectChart(operatorParetoWeek);
        }
    };
    window.toggleOperatorWeekVisibility = function (week, show) {
        if (WEEKS.indexOf(week) < 0) return;
        weeklyVisibility[week] = !!show;
        persistState();
        renderInputControls();
        renderOperatorDashboard();
    };
    window.toggleOperatorWeeklyDetails = function (show) {
        WEEKS.forEach(function (week) { weeklyVisibility[week] = !!show; });
        persistState();
        renderInputControls();
        renderOperatorDashboard();
    };
    window.renderOperatorInputControls = renderInputControls;
    window.parseOperatorRejectFinalTable = parseRejectFinalTable;
    window.processOperatorRejectFinalPaste = function () { return processRejectFinalPaste(false); };
    window.clearOperatorRejectFinalWeek = clearRejectFinalTargetWeek;
    window.changeOperatorRejectFinalWeek = changeRejectFinalTargetWeek;
    window.handleOperatorRejectFinalPaste = function () {
        window.setTimeout(function () { processRejectFinalPaste(false); }, 0);
    };
    window.getOperatorShareBackupState = function () {
        return {
            weeklyInputs: weeklyInputs,
            rejectFinalTables: rejectFinalTables,
            rejectFinalTablesScope: rejectFinalTablesScope,
            rejectFinalTargetWeek: rejectFinalTargetWeek,
            weeklyVisibility: weeklyVisibility,
            operatorParetoWeek: operatorParetoWeek,
            operatorConclusionFormatVersion: CONCLUSION_FORMAT_VERSION,
            operatorConclusionEdited: operatorConclusionEdited,
            operatorConclusionOverride: operatorConclusionOverride,
            productionCache: productionCache,
            activeDashboardMode: window.activeDashboardModeForExport || "meeting"
        };
    };
    window.restoreOperatorShareBackupState = function (state) {
        if (!state) return;
        weeklyInputs = normalizeInputs(state.weeklyInputs);
        rejectFinalTables = normalizeRejectFinalTables(state.rejectFinalTables);
        rejectFinalTablesScope = String(state.rejectFinalTablesScope || "");
        rejectFinalTargetWeek = WEEKS.indexOf(state.rejectFinalTargetWeek) >= 0 ? state.rejectFinalTargetWeek : "w1";
        weeklyVisibility = normalizeWeeklyVisibility(state.weeklyVisibility, state.weeklyDetailsVisible);
        operatorParetoWeek = WEEKS.indexOf(state.operatorParetoWeek) >= 0 ? state.operatorParetoWeek : "w1";
        restoreConclusionState(state);
        if (state.productionCache) productionCache = state.productionCache;
        // Backup JSON membawa preferensi mode saat dibuat, tetapi pemulihan data
        // tidak boleh mengubah mode tampilan yang sedang dipilih pengguna.
        persistState();
        renderInputControls();
        renderOperatorDashboard();
    };
    window.getActiveDashboardArea = getActiveArea;

    // Bungkus render utama agar mode operator selalu mengikuti perubahan data QC Final.
    if (typeof window.renderSemuaData === "function" && !window.__operatorRenderWrapped) {
        const originalRender = window.renderSemuaData;
        window.renderSemuaData = function () {
            // Fungsi utama sudah memilih render sesuai mode yang sedang aktif.
            originalRender.apply(this, arguments);
        };
        window.__operatorRenderWrapped = true;
    }

    // Plant/periode berubah: hitung ulang produksi aktual dari sumber Performance yang sesuai.
    if (typeof window.updatePlant === "function" && !window.__operatorPlantWrapped) {
        const originalPlant = window.updatePlant;
        window.updatePlant = function (value) {
            originalPlant.apply(this, arguments);
            refreshProduction(false);
        };
        window.__operatorPlantWrapped = true;
    }
    if (typeof window.updatePeriode === "function" && !window.__operatorPeriodWrapped) {
        const originalPeriod = window.updatePeriode;
        window.updatePeriode = function (value) {
            originalPeriod.apply(this, arguments);
            refreshProduction(false);
        };
        window.__operatorPeriodWrapped = true;
    }
    if (typeof window.updateWeek === "function" && !window.__operatorWeekWrapped) {
        const originalWeek = window.updateWeek;
        window.updateWeek = function (value) {
            originalWeek.apply(this, arguments);
            refreshProduction(false);
        };
        window.__operatorWeekWrapped = true;
    }

    document.addEventListener("DOMContentLoaded", function () {
        restoreState();
        renderInputControls();
        refreshProduction(false);
        renderOperatorDashboard();
        switchMode(window.activeDashboardModeForExport || "meeting");
    });
})();