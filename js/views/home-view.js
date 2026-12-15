import { isSupabaseConfigured } from "../config.js";
import {
    pruneLocalRecentForms,
    removePublishedForm,
    removeRecentForm,
} from "../lib/local-store.js";
import { fetchExistingFormIds } from "../lib/supabase.js";
import { formatDateTimeLabel, formatRelativeExpiry } from "../lib/time-utils.js";
import { el, mountContent } from "../ui/dom.js";
import { createIcon } from "../ui/icons.js";

const KIND_LABELS = {
    draft: "一時保存",
    published: "公開中",
    answered: "回答・閲覧",
    expired: "期限切れ",
};

/**
 * ホームタブ（「新しいフォームを作成」「最近使用したフォーム」）を描画する。
 * 表示前にローカルの存在確認を行い、公開中・回答済みフォームは Supabase 上の存在確認も行う。
 * @param {{
 *   currentUser: object,
 *   onCreateNew: () => void,
 *   onOpenRecent: (item: object) => void,
 *   onRefresh: () => void
 * }} options
 * @returns {HTMLElement}
 */
export const renderHomeView = ({ currentUser, onCreateNew, onOpenRecent, onRefresh }) => {
    let recents = pruneLocalRecentForms(currentUser.discordId);

    const createCard = el(
        "button",
        {
            type: "button",
            className: "create-cta",
            onClick: onCreateNew,
        },
        el(
            "div",
            {},
            el("div", { style: { fontSize: "var(--ina-text-lg)", fontWeight: "800" } }, "新しいフォームを作成"),
        ),
        el("span", { className: "create-cta__icon" }, createIcon("plus", 22)),
    );

    const recentSlot = el("div");

    const renderRecentList = (items) => {
        if (items.length === 0) {
            mountContent(
                recentSlot,
                el(
                    "div",
                    { className: "ina-container", style: { textAlign: "center" } },
                    el(
                        "p",
                        { className: "muted-text", style: { margin: "8px 0" } },
                        "最近使用したフォームはまだありません。",
                    ),
                ),
            );
            return;
        }

        mountContent(
            recentSlot,
            el(
                "div",
                { className: "ina-group ina-group--vertical" },
                ...items.map((item) => {
                    const isExpired =
                        item.kind === "expired" ||
                        (item.expiresAt && Date.parse(item.expiresAt) <= Date.now());
                    const statusLabel = isExpired
                        ? "期限切れ"
                        : KIND_LABELS[item.kind] ?? "フォーム";

                    return el(
                        "div",
                        {
                            className: "ina-group-item ina-group-item--interactive form-list-item",
                            style: { cursor: "pointer" },
                            onClick: () => onOpenRecent(item),
                        },
                        el(
                            "div",
                            { className: "form-list-item__main" },
                            el("p", { className: "form-list-item__title" }, item.title || "無題のフォーム"),
                            el(
                                "div",
                                { className: "form-list-item__meta" },
                                el(
                                    "span",
                                    { className: `ina-badge${isExpired ? " ina-badge--error" : ""}` },
                                    statusLabel,
                                ),
                                item.expiresAt && !isExpired
                                    ? el("span", {}, formatRelativeExpiry(item.expiresAt))
                                    : null,
                                el("span", {}, `最終利用: ${formatDateTimeLabel(item.lastUsedAt)}`),
                            ),
                        ),
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--sm",
                                "aria-label": "履歴から削除",
                                onClick: (event) => {
                                    event.stopPropagation();
                                    removeRecentForm(currentUser.discordId, item.id);
                                    onRefresh();
                                },
                            },
                            createIcon("close", 15),
                        ),
                    );
                }),
            ),
        );
    };

    const remoteIds = recents
        .filter((item) => item.kind === "published" || item.kind === "answered")
        .map((item) => item.id);

    if (remoteIds.length > 0 && isSupabaseConfigured()) {
        mountContent(
            recentSlot,
            el(
                "div",
                { className: "ina-container", style: { textAlign: "center" } },
                el("p", { className: "muted-text", style: { margin: "8px 0" } }, "読み込み中..."),
            ),
        );

        fetchExistingFormIds(remoteIds)
            .then((existingSet) => {
                if (!recentSlot.isConnected) {
                    return;
                }
                const next = [];
                for (const item of recents) {
                    if (
                        (item.kind === "published" || item.kind === "answered") &&
                        !existingSet.has(item.id)
                    ) {
                        removeRecentForm(currentUser.discordId, item.id);
                        if (item.kind === "published") {
                            removePublishedForm(currentUser.discordId, item.id);
                        }
                        continue;
                    }
                    next.push(item);
                }
                recents = next;
                renderRecentList(recents);
            })
            .catch(() => {
                if (recentSlot.isConnected) {
                    renderRecentList(recents);
                }
            });
    } else {
        renderRecentList(recents);
    }

    return el(
        "div",
        { className: "stack-lg" },
        createCard,
        el(
            "section",
            {},
            el("h2", { className: "section-heading" }, "最近使用したフォーム"),
            recentSlot,
        ),
    );
};
