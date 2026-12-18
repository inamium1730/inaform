const RIPPLE_SELECTOR = [
    ".ina-group-item--interactive",
    ".ina-btn",
    ".ina-icon-btn",
    ".template-card",
    ".theme-card",
    ".ina-dropdown__trigger",
    ".user-pill",
].join(", ");

const setRippleCoords = (target, clientX, clientY) => {
    const rect = target.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const maxX = Math.max(x, rect.width - x);
    const maxY = Math.max(y, rect.height - y);
    const radius = Math.ceil(Math.hypot(maxX, maxY) * 1.45);

    target.style.setProperty("--ripple-x", `${x}px`);
    target.style.setProperty("--ripple-y", `${y}px`);
    target.style.setProperty("--ripple-r", `${Math.max(24, radius)}px`);
};

/**
 * マウスホバー開始地点およびタッチタップ開始地点を基準に、縁ぼかし付きリップル座標と状態を制御する。
 */
export const initHoverRipple = () => {
    let activeTouchTarget = null;
    let touchStartX = 0;
    let touchStartY = 0;

    const clearTouchRipple = () => {
        if (activeTouchTarget) {
            activeTouchTarget.classList.remove("is-rippling");
            activeTouchTarget = null;
        }
    };

    // マウス: ホバー開始地点からリップル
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
            setRippleCoords(target, event.clientX, event.clientY);
        },
        true,
    );

    // タッチ: タップ・長押し開始地点から最後まで広げ、離すかスクロールしたらフェードアウト
    document.addEventListener(
        "pointerdown",
        (event) => {
            if (event.pointerType === "mouse") {
                return;
            }
            const rawTarget = event.target;
            if (!(rawTarget instanceof Element)) {
                return;
            }
            const target = rawTarget.closest(RIPPLE_SELECTOR);
            if (!(target instanceof HTMLElement) || target.hasAttribute("disabled")) {
                return;
            }
            clearTouchRipple();
            setRippleCoords(target, event.clientX, event.clientY);
            // 初期座標を確定してから .is-rippling を付与してアニメーションを確実に開始する
            void target.offsetWidth;
            target.classList.add("is-rippling");
            activeTouchTarget = target;
            touchStartX = event.clientX;
            touchStartY = event.clientY;
        },
        true,
    );

    document.addEventListener(
        "pointermove",
        (event) => {
            if (!activeTouchTarget || event.pointerType === "mouse") {
                return;
            }
            if (Math.hypot(event.clientX - touchStartX, event.clientY - touchStartY) > 10) {
                clearTouchRipple();
            }
        },
        true,
    );

    document.addEventListener("pointerup", clearTouchRipple, true);
    document.addEventListener("pointercancel", clearTouchRipple, true);
};
