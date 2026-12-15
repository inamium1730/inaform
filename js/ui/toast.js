import { el } from "./dom.js";
import { createIcon } from "./icons.js";

const MAX_TOASTS = 3;

/**
 * 画面下部のすりガラス粒子トースト通知を表示する。左右スワイプで消去可能。
 * @param {string} text
 * @param {"info" | "warning" | "error"} [kind]
 */
export const showToast = (text, kind = "info") => {
    const root = document.getElementById("toast-root");
    if (!root) {
        return;
    }

    while (root.children.length >= MAX_TOASTS) {
        root.firstElementChild?.remove();
    }

    const iconName = kind === "error" ? "error" : kind === "warning" ? "warning" : "info";
    const kindClass =
        kind === "error"
            ? " ina-toast--error"
            : kind === "warning"
              ? " ina-toast--warning"
              : "";

    const toastEl = el(
        "output",
        {
            className: `ina-toast${kindClass}`,
            role: kind === "error" ? "alert" : "status",
        },
        el("span", { className: "ina-toast__icon" }, createIcon(iconName, 16)),
        el("span", { className: "ina-toast__text" }, text),
    );

    let removed = false;
    let startX = null;
    let offsetX = 0;

    const dismiss = () => {
        if (removed) {
            return;
        }
        removed = true;
        window.clearTimeout(timerId);
        toastEl.remove();
    };

    const duration = kind === "error" ? 8000 : 5500;
    const timerId = window.setTimeout(dismiss, duration);

    toastEl.addEventListener("pointerdown", (event) => {
        startX = event.clientX;
        toastEl.style.transition = "none";
    });

    toastEl.addEventListener("pointermove", (event) => {
        if (startX === null) {
            return;
        }
        offsetX = event.clientX - startX;
        toastEl.style.transform = `translateX(${offsetX}px)`;
        toastEl.style.opacity = String(Math.max(0.15, 1 - Math.abs(offsetX) / 140));
    });

    const handlePointerEnd = () => {
        if (startX === null) {
            return;
        }
        startX = null;
        if (Math.abs(offsetX) >= 48) {
            dismiss();
            return;
        }
        offsetX = 0;
        toastEl.style.transition = "transform 180ms ease-out, opacity 180ms ease-out";
        toastEl.style.transform = "translateX(0)";
        toastEl.style.opacity = "1";
    };

    toastEl.addEventListener("pointerup", handlePointerEnd);
    toastEl.addEventListener("pointercancel", handlePointerEnd);

    root.appendChild(toastEl);
};
