/* Dashboard LHPR — global font-size controls for Meeting and Operator views */
(function () {
    "use strict";

    const STORAGE_KEY = "dashboard_lhpr_font_scale_v1";
    const FONT_STORAGE_KEY = "dashboard_lhpr_font_family_v1";
    const FONT_FAMILIES = {
        inter: '"Inter", Arial, sans-serif',
        montserrat: '"Montserrat", sans-serif',
        arial: 'Arial, Helvetica, sans-serif',
        calibri: 'Calibri, "Segoe UI", sans-serif',
        times: '"Times New Roman", Times, serif'
    };
    let currentFontFamily = "montserrat";
    const MIN_SCALE = 75;
    const MAX_SCALE = 150;
    const STEP = 5;
    const SIZE_CLASS = /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[[^\]]+\])$/;
    let currentScale = 100;
    let observer = null;
    function clampPt(v){return Math.max(12,Math.min(16,Math.round(Number(v)||12)));}
    function applyReportRoles(){
        const headers=[];const oh=document.querySelector("#operatorShareArea > header");if(oh)headers.push(oh);
        document.querySelectorAll("#captureArea .header-card-shared").forEach(n=>headers.push(n));
        headers.forEach(root=>{root.setAttribute("data-lhpr-role","header");root.querySelectorAll("*").forEach(n=>{if(!n.closest("svg")&&!["I","BUTTON","INPUT","SELECT","TEXTAREA"].includes(n.tagName)&&n.textContent.trim())n.setAttribute("data-lhpr-role","header");});});
        [document.getElementById("operatorShareArea"),document.getElementById("captureArea")].forEach(root=>{if(!root)return;root.querySelectorAll("*").forEach(n=>{if(!n.closest("header")&&!n.closest(".header-card-shared")&&!n.closest("svg")&&!["I","BUTTON","INPUT","SELECT","TEXTAREA","SCRIPT","STYLE"].includes(n.tagName)&&n.textContent.trim())n.setAttribute("data-lhpr-role","content");});});
    }
    function setReportPt(role,value,persist){const pt=clampPt(value),key=role==="header"?"dashboard_lhpr_header_font_pt":"dashboard_lhpr_content_font_pt";document.documentElement.style.setProperty(role==="header"?"--lhpr-header-pt":"--lhpr-content-pt",pt+"pt");const el=document.getElementById(role==="header"?"dashboardHeaderFontPt":"dashboardContentFontPt");if(el)el.value=String(pt);applyReportRoles();if(persist!==false)try{localStorage.setItem(key,String(pt));}catch(e){}}
    function resetReportPt(){setReportPt("header",14,true);setReportPt("content",12,true);}

    function applyFontFamily(value,persist){
        const selected = Object.prototype.hasOwnProperty.call(FONT_FAMILIES, value) ? value : "montserrat";
        currentFontFamily = selected;
        const stack = FONT_FAMILIES[selected];
        document.documentElement.style.setProperty("--lhpr-font-family", stack);
        if (document.body) document.body.style.fontFamily = stack;
        const selector = document.getElementById("dashboardFontFamily");
        if (selector) selector.value = selected;
        if (persist !== false) {
            try { localStorage.setItem(FONT_STORAGE_KEY, selected); }
            catch (error) { console.warn("Pilihan font LHPR tidak dapat disimpan:", error); }
        }
    }
    function setDashboardFontFamily(value){applyFontFamily(value,true);}

    function clampScale(value) {
        const number = Number(value);
        const rounded = Math.round(number / STEP) * STEP;
        return Math.max(MIN_SCALE, Math.min(MAX_SCALE, rounded));
    }

    function storeBaseFontSize(element, key, value) {
        if (!element.dataset[key] && Number.isFinite(value) && value > 0) {
            element.dataset[key] = String(value);
        }
        return Number(element.dataset[key]) || value;
    }

    function getUtilityFontBase(element) {
        if (!element.classList) return null;
        const token = Array.from(element.classList).find(function (item) {
            return SIZE_CLASS.test(item);
        });
        if (!token) return null;

        const match = token.match(/^text-\[(\d+(?:\.\d+)?)(px|rem|em)\]$/);
        if (match && match[2] === "px") return Number(match[1]);

        const computed = window.getComputedStyle(element).fontSize;
        const parsed = parseFloat(computed);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }

    function applyElementScale(element) {
        if (!element || element.nodeType !== 1) return;

        const utilityBase = getUtilityFontBase(element);
        if (utilityBase !== null) {
            const base = storeBaseFontSize(element, "lhprBaseUtilityFont", utilityBase);
            const scaled = base * currentScale / 100;
            if (Math.abs(parseFloat(element.style.fontSize || "0") - scaled) > 0.01) {
                element.style.fontSize = scaled.toFixed(3) + "px";
            }
        } else if (element.style && element.style.fontSize) {
            const inlineBase = parseFloat(element.dataset.lhprBaseInlineFont || "");
            const base = storeBaseFontSize(element, "lhprBaseInlineFont",
                inlineBase || parseFloat(window.getComputedStyle(element).fontSize));
            if (base > 0) {
                const scaled = base * currentScale / 100;
                if (Math.abs(parseFloat(element.style.fontSize || "0") - scaled) > 0.01) {
                    element.style.fontSize = scaled.toFixed(3) + "px";
                }
            }
        }

        if (element.hasAttribute && element.hasAttribute("font-size")) {
            const attrBase = storeBaseFontSize(element, "lhprBaseSvgFont", parseFloat(element.getAttribute("font-size")));
            if (attrBase > 0) {
                const scaled = (attrBase * currentScale / 100).toFixed(3);
                if (element.getAttribute("font-size") !== scaled) element.setAttribute("font-size", scaled);
            }
        }
    }

    function applyTree(root) {
        if (!root) return;
        if (root.nodeType === 1) applyElementScale(root);
        if (root.querySelectorAll) {
            root.querySelectorAll("*").forEach(applyElementScale);
        }
    }

    function updateControls() {
        const value = document.getElementById("dashboardFontSizeValue");
        const range = document.getElementById("dashboardFontSizeRange");
        const decrease = document.getElementById("dashboardFontSizeDecrease");
        const increase = document.getElementById("dashboardFontSizeIncrease");
        if (value) value.textContent = currentScale + "%";
        if (range) range.value = String(currentScale);
        if (decrease) decrease.disabled = currentScale <= MIN_SCALE;
        if (increase) increase.disabled = currentScale >= MAX_SCALE;
    }

    function applyScale(value, persist) {
        currentScale = clampScale(value);
        const scale = currentScale / 100;

        document.documentElement.style.setProperty("--lhpr-font-scale", String(scale));
        if (document.body) {
            const bodyBase = storeBaseFontSize(document.body, "lhprBaseBodyFont", 16);
            document.body.style.fontSize = (bodyBase * scale).toFixed(3) + "px";
        }

        applyTree(document.body || document.documentElement);
        applyReportRoles();
        updateControls();

        if (persist !== false) {
            try {
                localStorage.setItem(STORAGE_KEY, String(currentScale));
            } catch (error) {
                console.warn("Ukuran huruf LHPR tidak dapat disimpan:", error);
            }
        }

        window.dispatchEvent(new CustomEvent("lhpr-font-size-change", {
            detail: { scale: currentScale, factor: scale }
        }));
    }

    function setDashboardFontScale(value) {
        applyScale(value, true);
    }

    function adjustDashboardFontSize(direction) {
        setDashboardFontScale(currentScale + (Number(direction) || 0) * STEP);
    }

    function resetDashboardFontSize() {
        setDashboardFontScale(100);
    }

    function initialize() {
        let saved = 100;
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw !== null) saved = clampScale(raw);
        } catch (error) {
            saved = 100;
        }

        window.setDashboardFontScale = setDashboardFontScale;
        window.adjustDashboardFontSize = adjustDashboardFontSize;
        window.resetDashboardFontSize = resetDashboardFontSize;
        window.setDashboardHeaderFontPt = v => setReportPt("header",v,true);
        window.setDashboardContentFontPt = v => setReportPt("content",v,true);
        window.resetDashboardReportFonts = resetReportPt;
        window.setDashboardFontFamily = setDashboardFontFamily;
        let hp=14,cp=12;try{hp=clampPt(localStorage.getItem("dashboard_lhpr_header_font_pt")||14);cp=clampPt(localStorage.getItem("dashboard_lhpr_content_font_pt")||12);}catch(e){}
        setReportPt("header",hp,false);setReportPt("content",cp,false);
        let savedFont = "montserrat";
        try {
            const storedFont = localStorage.getItem(FONT_STORAGE_KEY);
            if (storedFont && Object.prototype.hasOwnProperty.call(FONT_FAMILIES, storedFont)) savedFont = storedFont;
        } catch (error) {}
        applyFontFamily(savedFont,false);
        applyScale(saved, false);

        if (observer) observer.disconnect();
        observer = new MutationObserver(function (mutations) {
            mutations.forEach(function (mutation) {
                if (mutation.type === "childList") {
                    mutation.addedNodes.forEach(function (node) {
                        if (node.nodeType === 1) applyTree(node);
                    });
                    applyReportRoles();
                } else if (mutation.type === "attributes") {
                    applyElementScale(mutation.target);
                }
            });
        });

        observer.observe(document.body || document.documentElement, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ["class", "font-size"]
        });

        updateControls();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize, { once: true });
    } else {
        initialize();
    }
})();