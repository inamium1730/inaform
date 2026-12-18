const RIPPLE_SELECTOR = [
    ".ina-group-item--interactive",
    ".ina-btn",
    ".ina-icon-btn",
    ".template-card",
    ".theme-card",
    ".ina-dropdown__trigger",
    ".user-pill",
].join(", ");

/**
 * ホバー開始地点を基準に縁のぼかし付きリップル座標を CSS 変数へ設定する。
 */
export const initHoverRipple = () => {
    document.addEventListener(
        "pointerover",
        (event) => {
            if (event.pointerType && event.pointerType !== "mouse") {
                return;
            }
            const rawTarget = event.target;
            if (!(rawTarget instanceof Element)) {
                return;
            }
            const target = rawTarget.closest(RIPPLE_SELECTOR);
            if (!(target instanceof HTMLElement)) {
                return;
            }
            if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) {
                return;
            }

            const rect = target.getBoundingClientRect();
            const x = event.clientX - rect.left;
            const y = event.clientY - rect.top;
            const maxX = Math.max(x, rect.width - x);
            const maxY = Math.max(y, rect.height - y);
            const radius = Math.ceil(Math.hypot(maxX, maxY) * 1.45);

            target.style.setProperty("--ripple-x", `${x}px`);
            target.style.setProperty("--ripple-y", `${y}px`);
            target.style.setProperty("--ripple-r", `${Math.max(24, radius)}px`);
        },
        true,
    );
};
