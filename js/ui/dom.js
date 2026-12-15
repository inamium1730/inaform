import { createIcon } from "./icons.js";

/**
 * 安全な DOM 要素生成ヘルパー。文字列はすべて textContent として挿入する。
 * @param {string} tag
 * @param {object} [props]
 * @param  {...(Node | string | null | undefined | false)} children
 * @returns {HTMLElement}
 */
export const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    if (props && typeof props === "object") {
        for (const [key, value] of Object.entries(props)) {
            if (value === undefined || value === null || value === false) {
                continue;
            }
            if (key === "className") {
                node.className = String(value);
            } else if (key === "style" && typeof value === "object") {
                Object.assign(node.style, value);
            } else if (key === "dataset" && typeof value === "object") {
                for (const [dKey, dVal] of Object.entries(value)) {
                    if (dVal !== undefined && dVal !== null) {
                        node.dataset[dKey] = String(dVal);
                    }
                }
            } else if (key.startsWith("on") && typeof value === "function") {
                node.addEventListener(key.slice(2).toLowerCase(), value);
            } else if (key === "checked" || key === "disabled" || key === "selected" || key === "required") {
                node[key] = Boolean(value);
            } else if (key === "value") {
                node.value = String(value);
            } else {
                node.setAttribute(key, value === true ? "" : String(value));
            }
        }
    }

    const appendChild = (child) => {
        if (child === null || child === undefined || child === false) {
            return;
        }
        if (Array.isArray(child)) {
            for (const nested of child) {
                appendChild(nested);
            }
            return;
        }
        if (child instanceof Node) {
            node.appendChild(child);
        } else {
            node.appendChild(document.createTextNode(String(child)));
        }
    };

    for (const child of children) {
        appendChild(child);
    }
    return node;
};

/**
 * コンテナ内の子要素をすべてクリアし、新しいノードを追加する。
 * @param {HTMLElement} container
 * @param  {...(Node | string | null | undefined | false)} children
 */
export const mountContent = (container, ...children) => {
    container.replaceChildren();
    for (const child of children) {
        if (child === null || child === undefined || child === false) {
            continue;
        }
        if (Array.isArray(child)) {
            for (const item of child) {
                if (item instanceof Node) {
                    container.appendChild(item);
                } else if (item !== null && item !== undefined && item !== false) {
                    container.appendChild(document.createTextNode(String(item)));
                }
            }
        } else if (child instanceof Node) {
            container.appendChild(child);
        } else {
            container.appendChild(document.createTextNode(String(child)));
        }
    }
};

/**
 * モーダルを表示し、閉じる関数を返す。
 * @param {{ title: string, subtitle?: string, content: Node, footer?: Node[], narrow?: boolean, onClose?: () => void }} options
 * @returns {() => void}
 */
export const showModal = ({ title, subtitle = "", content, footer = [], narrow = false, onClose }) => {
    const root = document.getElementById("modal-root");
    if (!root) {
        return () => {};
    }

    let closed = false;
    const close = () => {
        if (closed) {
            return;
        }
        closed = true;
        window.removeEventListener("keydown", handleKeyDown);
        backdrop.classList.add("is-closing");
        window.setTimeout(() => {
            backdrop.remove();
            onClose?.();
        }, 210);
    };

    const handleKeyDown = (event) => {
        if (event.key === "Escape" && root.lastElementChild === backdrop) {
            close();
        }
    };

    const closeBtn = el(
        "button",
        {
            type: "button",
            className: "ina-icon-btn ina-icon-btn--sm",
            "aria-label": "閉じる",
            onClick: close,
        },
        createIcon("close", 18),
    );

    const panel = el(
        "div",
        {
            className: `ina-modal-panel${narrow ? " ina-modal-panel--narrow" : ""}`,
            role: "dialog",
            "aria-modal": "true",
            onClick: (event) => event.stopPropagation(),
        },
        el(
            "div",
            { className: "ina-modal-header" },
            el(
                "div",
                { style: { minWidth: "0" } },
                el("h2", { className: "ina-modal-title" }, title),
                subtitle
                    ? el("p", { className: "muted-text", style: { margin: "2px 0 0" } }, subtitle)
                    : null,
            ),
            closeBtn,
        ),
        el("div", { className: "ina-modal-body" }, content),
        footer.length > 0 ? el("div", { className: "ina-modal-footer" }, ...footer) : null,
    );

    const backdrop = el(
        "div",
        {
            className: "ina-modal-backdrop",
            onClick: close,
        },
        panel,
    );

    root.appendChild(backdrop);
    window.addEventListener("keydown", handleKeyDown);
    return close;
};

/**
 * 確認ダイアログを表示し、ユーザーの選択結果を Promise<boolean> で返す。
 * @param {{ title: string, message: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean }} options
 * @returns {Promise<boolean>}
 */
export const confirmDialog = ({
    title,
    message,
    confirmLabel = "実行する",
    cancelLabel = "キャンセル",
    danger = false,
}) => {
    return new Promise((resolve) => {
        let settled = false;
        const finish = (result) => {
            if (settled) {
                return;
            }
            settled = true;
            close();
            resolve(result);
        };

        const cancelBtn = el(
            "button",
            {
                type: "button",
                className: "ina-btn ina-btn--tonal",
                onClick: () => finish(false),
            },
            cancelLabel,
        );

        const confirmBtn = el(
            "button",
            {
                type: "button",
                className: `ina-btn ${danger ? "ina-btn--danger" : "ina-btn--primary"}`,
                onClick: () => finish(true),
            },
            confirmLabel,
        );

        const close = showModal({
            title,
            narrow: true,
            content: el("p", { style: { margin: "0", whiteSpace: "pre-wrap" } }, message),
            footer: [cancelBtn, confirmBtn],
            onClose: () => {
                if (!settled) {
                    settled = true;
                    resolve(false);
                }
            },
        });
    });
};

/**
 * Ina UI のトグルスイッチ要素を生成する。
 * @param {{ checked: boolean, label?: string, onChange: (next: boolean) => void }} options
 * @returns {HTMLButtonElement}
 */
export const createSwitch = ({ checked, label, onChange }) => {
    let isChecked = Boolean(checked);
    const btn = el(
        "button",
        {
            type: "button",
            role: "switch",
            className: "ina-switch",
            "aria-checked": isChecked ? "true" : "false",
            "aria-label": label ?? "切り替え",
            onClick: () => {
                isChecked = !isChecked;
                btn.setAttribute("aria-checked", isChecked ? "true" : "false");
                onChange(isChecked);
            },
        },
        el("span", { className: "ina-switch__thumb" }),
    );
    return btn;
};

/**
 * Discord アバター＋表示名チップを生成する。
 * @param {object | null | undefined} profile
 * @param {string} fallbackId
 * @returns {HTMLElement}
 */
export const createMemberChip = (profile, fallbackId) => {
    const name = profile?.displayName ?? `ユーザー(${String(fallbackId).slice(-4)})`;
    const avatar = profile?.avatarUrl
        ? el("img", {
              src: profile.avatarUrl,
              alt: name,
              className: "member-chip__avatar",
          })
        : el("span", { className: "member-chip__avatar" }, name.slice(0, 1));
    return el("span", { className: "member-chip" }, avatar, el("span", {}, name));
};
