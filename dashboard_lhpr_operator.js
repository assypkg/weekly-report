/* Dashboard LHPR — mode share untuk operator */
(function () {
    "use strict";

    const WEEKS = ["w1", "w2", "w3", "w4", "w5"];
    const STATE_KEY = "dashboard_lhpr_operator_inputs_v1";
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

    let weeklyInputs = defaultInputs();
    let productionCache = { plantKey: "", periodKey: "", weekTotals: {}, status: "Belum diperiksa" };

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
                productionCache: productionCache
            }));
        } catch (error) {
            console.warn("Data operator tidak dapat disimpan ke localStorage:", error);
        }
    }

    function restoreState() {
        try {
            const raw = localStorage.getItem(STATE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                weeklyInputs = normalizeInputs(parsed.weeklyInputs);
                if (parsed.productionCache) productionCache = parsed.productionCache;
            }
        } catch (error) {
            weeklyInputs = defaultInputs();
        }

        if (window.operatorShareExportState) {
            weeklyInputs = normalizeInputs(window.operatorShareExportState.weeklyInputs);
            if (window.operatorShareExportState.productionCache) productionCache = window.operatorShareExportState.productionCache;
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
    }

    function plantKey() {
        const name = String(document.getElementById("inputPlantName") && document.getElementById("inputPlantName").value || "").toUpperCase();
        return name.indexOf("BETA") >= 0 ? "beta" : "alpha";
    }

    function periodContext() {
        const source = String(document.getElementById("inputPeriodeText") && document.getElementById("inputPeriodeText").value || "").toUpperCase();
        const yearMatch = source.match(/\b(20\d{2})\b/);
        let month = 0;
        Object.keys(MONTHS).some(function (name) {
            if (new RegExp("\\b" + name + "\\b").test(source)) {
                month = MONTHS[name];
                return true;
            }
            return false;
        });
        if (!yearMatch || !month) return null;

        const year = Number(yearMatch[1]);
        const daysInMonth = new Date(year, month, 0).getDate();
        const rangeMatch = source.match(/\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\b/);
        const requestedStart = rangeMatch ? Math.max(1, Math.min(daysInMonth, Number(rangeMatch[1]))) : 1;
        const requestedEnd = rangeMatch ? Math.max(requestedStart, Math.min(daysInMonth, Number(rangeMatch[2]))) : daysInMonth;
        const pad = function (n) { return String(n).padStart(2, "0"); };
        const weeks = [];
        let startDay = 1;
        let number = 1;

        // Sama dengan Performance Assembly: Week 1 dimulai tanggal 1,
        // lalu periode berlanjut Kamis–Rabu. Pembacaan dibatasi ke
        // rentang tanggal yang tertulis pada header LHPR.
        while (startDay <= daysInMonth && number <= 5) {
            let endDay = startDay;
            while (endDay < daysInMonth) {
                if (new Date(year, month - 1, endDay).getDay() === 3) break;
                endDay++;
            }
            const clampedStart = Math.max(startDay, requestedStart);
            const clampedEnd = Math.min(endDay, requestedEnd);
            if (clampedStart <= clampedEnd) {
                weeks.push({
                    key: "w" + number,
                    startDate: year + "-" + pad(month) + "-" + pad(clampedStart),
                    endDate: year + "-" + pad(month) + "-" + pad(clampedEnd)
                });
            }
            startDay = endDay + 1;
            number++;
        }
        const periodKey = year + "-" + pad(month) + "-" + pad(requestedStart) + "-" + pad(requestedEnd);
        return { year: year, month: month, key: periodKey, weeks: weeks };
    }

    function refreshProduction(showAlert) {
        const context = periodContext();
        const plant = plantKey();

        if (!context) {
            productionCache.status = "Periode belum memuat nama bulan dan tahun.";
            persistState();
            renderOperatorDashboard();
            if (showAlert) alert("Periode Tanggal perlu memuat nama bulan dan tahun. Contoh: 01-21 OKTOBER 2026.");
            return;
        }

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

        const autoPcs = groups.reduce(function (sum, group) {
            return sum + (group.products || []).reduce(function (sub, product) {
                return sub + parseCountValue(product.reject);
            }, 0);
        }, 0) + legacy.reduce(function (sum, item) {
            return sum + parseCountValue(item.jumlah);
        }, 0);

        const input = weeklyInputs[week] || { productionOverride: "", rejectPcsOverride: "", rejectSorted: "" };
        const hasPcsOverride = String(input.rejectPcsOverride).trim() !== "";
        const pcs = hasPcsOverride ? parseCountValue(input.rejectPcsOverride) : autoPcs;
        const hasOverride = String(input.productionOverride).trim() !== "";
        const cached = productionCache && productionCache.weekTotals && productionCache.weekTotals[week];
        const hasAuto = !!cached && Number(cached.jobCount) > 0;
        const production = hasOverride
            ? parseCountValue(input.productionOverride)
            : (hasAuto ? parseCountValue(cached.actualQty) : null);
        const hasSorted = String(input.rejectSorted).trim() !== "";
        const sorted = hasSorted ? parseCountValue(input.rejectSorted) : null;

        return {
            week: week,
            production: production,
            hasProduction: production !== null,
            productionSource: hasOverride ? "Manual" : (hasAuto ? "Performance" : "Belum tersedia"),
            cases: cases,
            pcs: pcs,
            autoPcs: autoPcs,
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

    function renderInputControls() {
        const container = document.getElementById("operatorWeeklyInputsPanel");
        if (!container) return;

        let html = "";
        WEEKS.forEach(function (week) {
            const value = weeklyInputs[week];
            const cached = productionCache && productionCache.weekTotals && productionCache.weekTotals[week];
            const autoText = cached && Number(cached.jobCount) > 0
                ? Number(cached.actualQty || 0).toLocaleString("id-ID") + " pcs dari Performance"
                : "Belum tersedia dari Performance";
            const autoRejectPcs = getStats(week).autoPcs;

            html += '<div class="rounded-lg border border-slate-200 p-2 space-y-1.5">' +
                '<div class="flex items-center justify-between"><span class="text-[10px] font-extrabold text-slate-700">' + week.toUpperCase() + '</span>' +
                '<span class="text-[9px] text-slate-400">' + autoText + '</span></div>' +
                '<div class="grid grid-cols-2 gap-2">' +
                '<label class="col-span-2 text-[9px] text-slate-500">Override Produksi (pcs)' +
                '<input id="operatorProductionOverride_' + week + '" type="number" min="0" step="1" value="' + escapeHtmlText(value.productionOverride) +
                '" onchange="updateOperatorWeeklyInput(\'' + week + '\',\'productionOverride\',this.value)" placeholder="Otomatis" class="mt-1 w-full rounded border border-slate-300 p-1.5 text-xs text-slate-800"></label>' +
                '<label class="text-[9px] text-slate-500">Reject QC Final (pcs)' +
                '<input id="operatorRejectPcsOverride_' + week + '" type="number" min="0" step="1" value="' + escapeHtmlText(value.rejectPcsOverride) +
                '" onchange="updateOperatorWeeklyInput(\'' + week + '\',\'rejectPcsOverride\',this.value)" placeholder="Otomatis: ' + autoRejectPcs + '" class="mt-1 w-full rounded border border-slate-300 p-1.5 text-xs text-slate-800"></label>' +
                '<label class="text-[9px] text-slate-500">Reject Disortir (pcs)' +
                '<input id="operatorRejectSorted_' + week + '" type="number" min="0" step="1" value="' + escapeHtmlText(value.rejectSorted) +
                '" onchange="updateOperatorWeeklyInput(\'' + week + '\',\'rejectSorted\',this.value)" placeholder="Belum diinput" class="mt-1 w-full rounded border border-slate-300 p-1.5 text-xs text-slate-800"></label>' +
                '<div class="col-span-2 text-[8px] leading-relaxed text-slate-400">Kosongkan untuk memakai total otomatis dari rekap QC Final: ' + autoRejectPcs.toLocaleString("id-ID") + ' pcs.</div>' +
                '</div></div>';
        });
        container.innerHTML = html;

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
        const meetingKpis = document.getElementById("kpiBlockFinal");
        let meetingKpiHtml = meetingKpis ? meetingKpis.innerHTML : "";
        if (meetingKpiHtml) {
            const kpiTemp = document.createElement("div");
            kpiTemp.innerHTML = meetingKpiHtml;
            const kpiCards = kpiTemp.querySelectorAll(".kpi-card-item");
            if (kpiCards.length >= 3) kpiCards[2].classList.add("operator-kpi-critical");
            const totalRejectPcsSpan = kpiCards.length ? kpiCards[0].querySelector("span.text-2xl") : null;
            if (totalRejectPcsSpan) {
                totalRejectPcsSpan.innerHTML = fmt(totalRejectPcs) + ' <span class="text-xs font-semibold text-slate-500">pcs</span>';
            }
            meetingKpiHtml = kpiTemp.innerHTML;
        }
        const extraKpis =
            '<div class="bg-white rounded-xl border border-slate-200 border-t-4 border-t-[#000C6F] p-4 shadow-sm flex flex-col justify-between">' +
            '<div class="flex items-center justify-between"><span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Total Produksi</span><i data-lucide="factory" class="w-4 h-4 text-[#000C6F]"></i></div>' +
            '<div class="text-xl sm:text-2xl font-extrabold text-[#000C6F] mt-3">' + (knownProductionWeeks ? fmt(totalProduction) + " pcs" : "Belum tersedia") + '</div>' +
            '<div class="text-[9px] text-slate-500 mt-1">' + knownProductionWeeks + "/" + selectedStats.length + ' minggu memiliki data produksi</div></div>' +
            '<div class="bg-white rounded-xl border border-slate-200 border-t-4 border-t-indigo-500 p-4 shadow-sm flex flex-col justify-between">' +
            '<div class="flex items-center justify-between"><span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">Reject Sudah Disortir</span><i data-lucide="list-checks" class="w-4 h-4 text-indigo-600"></i></div>' +
            '<div class="text-xl sm:text-2xl font-extrabold text-indigo-700 mt-3">' + (sortedStats.length ? fmt(sortedTotal) + " pcs" : "Belum diinput") + '</div>' +
            '<div class="text-[9px] text-slate-500 mt-1">' + sortedStats.length + "/" + selectedStats.length + ' minggu telah diisi</div></div>';
        const kpiGrid = document.getElementById("operatorKpiGrid");
        if (kpiGrid) kpiGrid.innerHTML = extraKpis + meetingKpiHtml;

        let rows = "";
        WEEKS.forEach(function (week) {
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
        if (body) body.innerHTML = rows;

        const allProduction = WEEKS.map(function (week) { return stats[week]; })
            .filter(function (item) { return item.hasProduction; })
            .reduce(function (sum, item) { return sum + item.production; }, 0);
        const allCases = WEEKS.reduce(function (sum, week) { return sum + stats[week].cases; }, 0);
        const allRejectPcs = WEEKS.reduce(function (sum, week) { return sum + stats[week].pcs; }, 0);
        const allSortedStats = WEEKS.map(function (week) { return stats[week]; }).filter(function (item) { return item.hasSorted; });
        const allSorted = allSortedStats.reduce(function (sum, item) { return sum + item.sorted; }, 0);
        const allRemaining = allSortedStats.reduce(function (sum, item) { return sum + item.remaining; }, 0);
        const totalRate = allProduction > 0 ? (allRejectPcs / allProduction) * 100 : null;
        const foot = document.getElementById("operatorWeeklyTableFoot");
        if (foot) foot.innerHTML =
            '<tr><td class="px-3 py-3">TOTAL W1–W5</td>' +
            '<td class="px-3 py-3 text-right">' + fmt(allProduction) + ' pcs</td>' +
            '<td class="px-3 py-3 text-right">' + fmt(allCases) + ' kasus</td>' +
            '<td class="px-3 py-3 text-right text-rose-700">' + fmt(allRejectPcs) + ' pcs</td>' +
            '<td class="px-3 py-3 text-right text-indigo-700">' + (allSortedStats.length ? fmt(allSorted) + " pcs" : "Belum diinput") + '</td>' +
            '<td class="px-3 py-3 text-right">' + (allSortedStats.length ? fmt(allRemaining) + " pcs" : "—") + '</td>' +
            '<td class="px-3 py-3 text-right">' + (totalRate === null ? "—" : totalRate.toFixed(2).replace(".", ",") + "%") + '</td></tr>';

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
                        rejectTypes: Object.create(null)
                    };
                    const count = parseCountValue(product.totalTemuan);
                    productMap[key].cases += count;
                    const cause = String(group.category || "LAINNYA").toUpperCase();
                    productMap[key].rejectTypes[cause] = (productMap[key].rejectTypes[cause] || 0) + count;
                });
            } else {
                const key = String(group.kode || "-") + "|" + String(group.nama || "Tanpa Nama");
                if (!productMap[key]) productMap[key] = {
                    kode: group.kode || "-",
                    nama: group.nama || "Tanpa Nama",
                    cases: 0,
                    rejectTypes: Object.create(null)
                };
                const cause = String(group.masalah || "LAINNYA").toUpperCase();
                productMap[key].cases += 1;
                productMap[key].rejectTypes[cause] = (productMap[key].rejectTypes[cause] || 0) + 1;
            }
        });
        const productList = Object.values(productMap)
            .sort(function (a, b) { return (b.cases - a.cases) || a.nama.localeCompare(b.nama, "id"); })
            .slice(0, 5);
        const itemNode = document.getElementById("operatorFocusItems");
        if (itemNode) {
            let itemHtml = '<div class="text-[10px] font-extrabold text-slate-700">PRODUK DENGAN TEMUAN TERBANYAK</div>';
            if (!productList.length) itemHtml += '<p class="text-[10px] text-slate-400">Belum ada produk dengan temuan.</p>';
            productList.forEach(function (item, index) {
                const causes = Object.keys(item.rejectTypes).sort(function (a, b) {
                    return item.rejectTypes[b] - item.rejectTypes[a];
                }).map(function (name) {
                    return '<span class="text-[8px] bg-white border border-indigo-100 rounded px-1.5 py-0.5 text-slate-600">' +
                        escapeHtmlText(name) + ' · ' + item.rejectTypes[name] + ' kasus</span>';
                }).join("");
                itemHtml += '<div class="rounded-lg bg-indigo-50/60 border border-indigo-100 px-2.5 py-2 space-y-1">' +
                    '<div class="flex items-center justify-between gap-2"><span class="text-[10px] font-bold text-slate-800">' +
                    (index + 1) + '. ' + escapeHtmlText(item.kode) + '</span><span class="text-[10px] font-extrabold text-indigo-800">' +
                    item.cases + ' kasus</span></div><div class="text-[9px] text-slate-600">' + escapeHtmlText(item.nama) +
                    '</div><div class="flex flex-wrap gap-1">' + causes + '</div></div>';
            });
            itemNode.innerHTML = itemHtml;
        }

        if (typeof window.drawOperatorFinalRejectChart === "function") window.drawOperatorFinalRejectChart();
        if (window.lucide && typeof window.lucide.createIcons === "function") window.lucide.createIcons();
    }

    function switchMode(mode) {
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

        if (selected === "operator") refreshProduction(false);
        else renderOperatorDashboard();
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
        persistState();
        renderOperatorDashboard();
    };
    window.renderOperatorDashboard = renderOperatorDashboard;
    window.renderOperatorInputControls = renderInputControls;
    window.getOperatorShareBackupState = function () {
        return {
            weeklyInputs: weeklyInputs,
            productionCache: productionCache,
            activeDashboardMode: window.activeDashboardModeForExport || "meeting"
        };
    };
    window.restoreOperatorShareBackupState = function (state) {
        if (!state) return;
        weeklyInputs = normalizeInputs(state.weeklyInputs);
        if (state.productionCache) productionCache = state.productionCache;
        if (state.activeDashboardMode) window.activeDashboardModeForExport = state.activeDashboardMode;
        persistState();
        renderInputControls();
        renderOperatorDashboard();
    };
    window.getActiveDashboardArea = getActiveArea;

    // Bungkus render utama agar mode operator selalu mengikuti perubahan data QC Final.
    if (typeof window.renderSemuaData === "function" && !window.__operatorRenderWrapped) {
        const originalRender = window.renderSemuaData;
        window.renderSemuaData = function () {
            originalRender.apply(this, arguments);
            renderOperatorDashboard();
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

    document.addEventListener("DOMContentLoaded", function () {
        restoreState();
        renderInputControls();
        refreshProduction(false);
        renderOperatorDashboard();
        switchMode(window.activeDashboardModeForExport || "meeting");
    });
})();