/* Dashboard LHPR — global font-size controls for Meeting and Operator views */
(function () {
    "use strict";

    const STORAGE_KEY = "dashboard_lhpr_font_scale_v1";
    const MIN_SCALE = 75;
    const MAX_SCALE = 150;
    const STEP = 5;
    const SIZE_CLASS = /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[[^\]]+\])$/;
    let currentScale = 100;
    let observer = null;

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

        applyScale(saved, false);

        if (observer) observer.disconnect();
        observer = new MutationObserver(function (mutations) {
            mutations.forEach(function (mutation) {
                if (mutation.type === "childList") {
                    mutation.addedNodes.forEach(function (node) {
                        if (node.nodeType === 1) applyTree(node);
                    });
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