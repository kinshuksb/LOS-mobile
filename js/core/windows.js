/* ==========================================================================
   Window manager: creation, stacking, dragging, resizing, minimise/maximise
   and taskbar chips.
   ========================================================================== */

import { el, clear, clamp } from "./dom.js";
import { t } from "./i18n.js";
import { store } from "./store.js";

function iconNode(icon, className) {
    if (typeof icon === "string" && /^\s*</.test(icon)) {
        return el("span", { class: className, html: icon });
    }
    return el("span", { class: className, text: icon || "▣" });
}

/* A rotated phone is wider than 760px but still a phone. */
const PHONE_QUERY = "(max-width: 760px), (max-height: 520px) and (pointer: coarse)";
const isPhone = () => window.matchMedia(PHONE_QUERY).matches;

export class WindowManager {
    constructor({ desktop, chips, onChange }) {
        this.desktop = desktop;
        this.chips = chips;
        this.onChange = onChange || (() => {});
        this.apps = new Map();
        this.windows = new Map();
        this.z = 100;
        this.cascade = 0;
        this.layout = store.getJSON("window-layout", {}) || {};
    }

    register(app) {
        this.apps.set(app.id, {
            desktop: true,
            singleton: true,
            ...app
        });
        return app;
    }

    getApp(id) {
        return this.apps.get(id) || null;
    }

    getApps() {
        return Array.from(this.apps.values());
    }

    isOpen(id) {
        const record = this.windows.get(id);
        return Boolean(record && !record.closed);
    }

    getApi(id) {
        const record = this.windows.get(id);
        return record ? record.api : null;
    }

    getBody(id) {
        const record = this.windows.get(id);
        return record ? record.body : null;
    }

    open(id, opts = {}) {
        const app = this.apps.get(id);

        if (!app) {
            console.warn("Unknown app", id);
            return null;
        }

        let record = this.windows.get(id);

        if (record) {
            record.closed = false;
            record.win.hidden = false;
            record.win.removeAttribute("aria-hidden");

            if (record.minimized) this.restore(id);
            else this.focus(id);

            if (app.onOpen) app.onOpen(record.api, opts);
            this.notify();
            return record;
        }

        const win = el("section", {
            class: "window",
            id: "win-" + id,
            role: "dialog",
            "aria-labelledby": "win-title-" + id,
            tabindex: "-1"
        });

        win.dataset.app = id;

        const titleId = "win-title-" + id;

        const title = el(
            "div",
            { class: "window-title" },
            iconNode(app.icon, "window-icon"),
            el("h2", { id: titleId, text: t(app.nameKey) })
        );

        const minBtn = el("button", {
            class: "win-btn win-min",
            type: "button",
            title: t("minimize"),
            "aria-label": t("minimize"),
            text: "—"
        });

        const maxBtn = el("button", {
            class: "win-btn win-max",
            type: "button",
            title: t("maximize"),
            "aria-label": t("maximize"),
            text: "□"
        });

        const closeBtn = el("button", {
            class: "win-btn win-close",
            type: "button",
            title: t("close"),
            "aria-label": t("close"),
            text: "✕"
        });

        const actions = el("div", { class: "window-actions" }, minBtn, maxBtn, closeBtn);

        const bar = el("header", { class: "window-bar" }, title, actions);

        const body = el("div", {
            class: "window-body" + (app.bodyClass ? " " + app.bodyClass : "")
        });

        const resize = el("div", { class: "window-resize", "aria-hidden": "true" });

        win.append(bar, body, resize);
        this.desktop.append(win);

        const size = app.size || { width: 780, height: 560 };
        const minSize = app.minSize || { width: 340, height: 240 };
        const saved = this.layout[id] || {};

        const width = clamp(
            Number(saved.width) || size.width,
            minSize.width,
            Math.max(minSize.width, window.innerWidth - 16)
        );
        const height = clamp(
            Number(saved.height) || size.height,
            minSize.height,
            Math.max(minSize.height, window.innerHeight - 66)
        );

        const offset = (this.cascade++ % 7) * 24;
        const left = clamp(
            Number.isFinite(saved.left) ? saved.left : (window.innerWidth - width) / 2 - 60 + offset,
            8,
            Math.max(8, window.innerWidth - width - 8)
        );
        const top = clamp(
            Number.isFinite(saved.top) ? saved.top : (window.innerHeight - height) / 2 - 80 + offset,
            8,
            Math.max(8, window.innerHeight - height - 60)
        );

        win.style.width = width + "px";
        win.style.height = height + "px";
        win.style.left = left + "px";
        win.style.top = top + "px";

        record = {
            id,
            app,
            win,
            body,
            api: null,
            minimized: false,
            closed: false,
            maximized: false,
            restoreRect: null,
            minSize
        };

        this.windows.set(id, record);

        minBtn.addEventListener("click", () => this.minimize(id));
        maxBtn.addEventListener("click", () => this.toggleMaximize(id));
        closeBtn.addEventListener("click", () => this.close(id));

        bar.addEventListener("dblclick", (event) => {
            if (event.target.closest("button")) return;
            this.toggleMaximize(id);
        });

        win.addEventListener("pointerdown", () => this.focus(id));

        this.makeDraggable(record, bar);
        this.makeResizable(record, resize);

        let api = {};

        try {
            api = app.mount({ win, body, wm: this, opts }) || {};
        } catch (error) {
            console.error("App failed to mount", id, error);
            body.append(
                el("p", {
                    class: "window-error",
                    text: "This app could not start. Open the console for details."
                })
            );
        }

        record.api = api;

        if (app.full || isPhone()) {
            this.setMaximized(record, true);
        }

        this.focus(id);

        if (app.onOpen) app.onOpen(api, opts);

        this.notify();
        return record;
    }

    focus(id) {
        const record = this.windows.get(id);
        if (!record || record.closed) return;

        if (record.minimized) {
            record.minimized = false;
            record.win.classList.remove("is-min");
        }

        this.z += 1;
        record.win.style.zIndex = String(this.z);

        for (const other of this.windows.values()) {
            other.win.classList.toggle("is-active", other === record && !other.closed);
        }

        if (record.app.onFocus) record.app.onFocus(record.api);
        this.notify();
    }

    minimize(id) {
        const record = this.windows.get(id);
        if (!record || record.closed) return;

        record.minimized = true;
        record.win.classList.add("is-min");
        record.win.classList.remove("is-active");
        record.win.setAttribute("aria-hidden", "true");

        this.notify();
    }

    restore(id) {
        const record = this.windows.get(id);
        if (!record) return;

        record.closed = false;
        record.minimized = false;
        record.win.hidden = false;
        record.win.classList.remove("is-min");
        record.win.removeAttribute("aria-hidden");

        this.focus(id);
    }

    close(id) {
        const record = this.windows.get(id);
        if (!record) return;

        record.closed = true;
        record.minimized = false;
        record.win.hidden = true;
        record.win.classList.remove("is-active");
        record.win.setAttribute("aria-hidden", "true");

        if (record.app.onClose) record.app.onClose(record.api);

        this.notify();
    }

    toggleMaximize(id) {
        const record = this.windows.get(id);
        if (!record) return;
        this.setMaximized(record, !record.maximized);
    }

    setMaximized(record, on) {
        if (!record) return;

        const { win } = record;

        if (on === record.maximized) {
            win.classList.toggle("is-max", on);
            return;
        }

        if (on) {
            const rect = win.getBoundingClientRect();
            record.restoreRect = {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height
            };
        }

        record.maximized = on;
        win.classList.toggle("is-max", on);

        if (!on && record.restoreRect) {
            const rect = record.restoreRect;
            win.style.left = rect.left + "px";
            win.style.top = rect.top + "px";
            win.style.width = rect.width + "px";
            win.style.height = rect.height + "px";
        }

        const maxBtn = win.querySelector(".win-max");
        if (maxBtn) {
            maxBtn.textContent = on ? "❐" : "□";
            maxBtn.title = on ? t("restore") : t("maximize");
            maxBtn.setAttribute("aria-label", maxBtn.title);
        }

        if (record.app.onResize) record.app.onResize(record.api);
        this.notify();
    }

    cycle() {
        const records = Array.from(this.windows.values())
            .filter((record) => !record.closed)
            .sort((a, b) => Number(a.win.style.zIndex || 0) - Number(b.win.style.zIndex || 0));

        if (!records.length) return;

        const active = records.find((record) => record.win.classList.contains("is-active"));
        const index = active ? records.indexOf(active) : -1;
        const next = records[(index + 1) % records.length];

        this.focus(next.id);
    }

    topRecord() {
        return Array.from(this.windows.values())
            .filter((record) => !record.closed && !record.minimized)
            .sort((a, b) => Number(b.win.style.zIndex || 0) - Number(a.win.style.zIndex || 0))[0] || null;
    }

    makeDraggable(record, handle) {
        const { win, id } = record;

        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            if (event.target.closest("button")) return;
            if (win.classList.contains("is-max")) return;
            if (isPhone()) return;

            const rect = win.getBoundingClientRect();
            const startX = event.clientX;
            const startY = event.clientY;
            const startLeft = rect.left;
            const startTop = rect.top;

            handle.setPointerCapture(event.pointerId);
            win.classList.add("is-dragging");

            const move = (moveEvent) => {
                const left = clamp(
                    startLeft + moveEvent.clientX - startX,
                    0,
                    Math.max(0, window.innerWidth - win.offsetWidth)
                );
                const top = clamp(
                    startTop + moveEvent.clientY - startY,
                    0,
                    Math.max(0, window.innerHeight - 60 - win.offsetHeight)
                );

                win.style.left = left + "px";
                win.style.top = top + "px";
            };

            const stop = () => {
                handle.removeEventListener("pointermove", move);
                handle.removeEventListener("pointerup", stop);
                handle.removeEventListener("pointercancel", stop);
                win.classList.remove("is-dragging");
                this.persistLayout(record);
            };

            handle.addEventListener("pointermove", move);
            handle.addEventListener("pointerup", stop);
            handle.addEventListener("pointercancel", stop);
        });
    }

    makeResizable(record, handle) {
        const { win, minSize } = record;

        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            if (win.classList.contains("is-max")) return;
            if (isPhone()) return;

            event.preventDefault();

            const rect = win.getBoundingClientRect();
            const startX = event.clientX;
            const startY = event.clientY;
            const startWidth = rect.width;
            const startHeight = rect.height;

            handle.setPointerCapture(event.pointerId);
            win.classList.add("is-resizing");

            const move = (moveEvent) => {
                const width = clamp(
                    startWidth + moveEvent.clientX - startX,
                    minSize.width,
                    window.innerWidth - rect.left - 4
                );
                const height = clamp(
                    startHeight + moveEvent.clientY - startY,
                    minSize.height,
                    window.innerHeight - rect.top - 56
                );

                win.style.width = width + "px";
                win.style.height = height + "px";

                if (record.app.onResize) record.app.onResize(record.api);
            };

            const stop = () => {
                handle.removeEventListener("pointermove", move);
                handle.removeEventListener("pointerup", stop);
                handle.removeEventListener("pointercancel", stop);
                win.classList.remove("is-resizing");
                this.persistLayout(record);
                if (record.app.onResize) record.app.onResize(record.api);
            };

            handle.addEventListener("pointermove", move);
            handle.addEventListener("pointerup", stop);
            handle.addEventListener("pointercancel", stop);
        });
    }

    persistLayout(record) {
        if (!record || record.maximized) return;
        const rect = record.win.getBoundingClientRect();
        this.layout[record.id] = {
            left: Math.round(rect.left),
            top: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
        };
        store.setJSON("window-layout", this.layout);
    }

    updateLabels() {
        for (const record of this.windows.values()) {
            const { app, win, api } = record;
            const title = win.querySelector(".window-title h2");
            if (title) title.textContent = t(app.nameKey);

            const buttons = {
                ".win-min": "minimize",
                ".win-max": record.maximized ? "restore" : "maximize",
                ".win-close": "close"
            };

            for (const [selector, key] of Object.entries(buttons)) {
                const button = win.querySelector(selector);
                if (!button) continue;
                button.title = t(key);
                button.setAttribute("aria-label", t(key));
            }

            if (app.onLanguageChange) app.onLanguageChange(api);
        }

        this.notify();
    }

    notify() {
        this.renderChips();
        this.onChange(this);
    }

    renderChips() {
        if (!this.chips) return;
        clear(this.chips);

        const records = Array.from(this.windows.values())
            .filter((record) => !record.closed)
            .sort((a, b) => Number(a.win.style.zIndex || 0) - Number(b.win.style.zIndex || 0));

        for (const record of records) {
            const active =
                !record.minimized && record.win.classList.contains("is-active");

            const chip = el(
                "button",
                {
                    class:
                        "task-chip" +
                        (active ? " is-active" : "") +
                        (record.minimized ? " is-min" : ""),
                    type: "button",
                    title: t(record.app.nameKey),
                    "aria-label": t(record.app.nameKey),
                    onclick: () => {
                        if (record.minimized) this.restore(record.id);
                        else if (active) this.minimize(record.id);
                        else this.focus(record.id);
                    }
                },
                iconNode(record.app.icon, "chip-ico"),
                el("span", { class: "chip-label", text: t(record.app.nameKey) })
            );

            this.chips.append(chip);
        }
    }
}
