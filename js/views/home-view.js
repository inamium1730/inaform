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
    expired: "期限切れ",
};

const TEMPLATE_ITEMS = [
    {
        id: "blank",
        title: "空白のフォーム",
        description: "一から自由に質問を組み立てます",
        icon: "plus",
        accent: false,
    },
    {
        id: "attendance",
        title: "出欠確認",
        description: "参加可否と連絡事項をまとめて確認",
        icon: "checkbox",
        accent: false,
    },
    {
        id: "schedule",
        title: "スケジュール確認",
        description: "カレンダーと時間範囲で予定を調整",
        icon: "clock",
        accent: false,
    },
    {
        id: "date_poll",
        title: "日程アンケート",
        description: "参加できる終日の日付を複数選択",
        icon: "calendar",
        accent: false,
    },
];

/**
 * ホームタブ（「新しいフォーム」「最近使用したフォーム」）を描画する。
 * 表示前にローカルの存在確認を行い、公開中・回答済みフォームは Supabase 上の存在確認も行う。
 * @param {{
 *   currentUser: object,
 *   onCreateNew: (templateId: string) => void,
 *   onOpenRecent: (item: object) => void,
 *   onRefresh: () => void
 * }} options
 * @returns {HTMLElement}
 */
export const renderHomeView = ({ currentUser, onCreateNew, onOpenRecent, onRefresh }) => {
    let recents = pruneLocalRecentForms(currentUser.discordId);

    const templateGroup = el(
        "div",
        { className: "template-row" },
        ...TEMPLATE_ITEMS.map((tpl) =>
            el(
                "button",
                {
                    type: "button",
                    className: `template-card${tpl.accent ? " template-card--accent" : ""}`,
                    onClick: () => onCreateNew(tpl.id),
                },
                el(
                    "span",
                    {
                        className: "template-card__icon",
                        style: {
                            backgroundColor: tpl.accent ? "var(--ina-on-secondary)" : "var(--ina-control-tone)",
                            color: tpl.accent ? "var(--ina-secondary)" : "var(--ina-on-primary)",
                        },
                    },
                    createIcon(tpl.icon, 18),
                ),
                el(
                    "div",
                    {},
                    el("p", { className: "template-card__title" }, tpl.title),
                    el(
                        "p",
                        {
                            className: "template-card__desc",
                            style: {
                                opacity: tpl.accent ? "0.78" : "1",
                                color: tpl.accent ? "inherit" : "var(--ina-on-primary-muted)",
                            },
                        },
                        tpl.description,
                    ),
                ),
            ),
        ),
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
                            el(
                                "div",
                                { className: "row-wrap", style: { alignItems: "center", gap: "8px", flexWrap: "nowrap" } },
                                el("p", { className: "form-list-item__title" }, item.title || "無題のフォーム"),
                                el(
                                    "span",
                                    {
                                        className: `ina-badge${isExpired ? " ina-badge--error" : ""}`,
                                        style: { flexShrink: "0" },
                                    },
                                    statusLabel,
                                ),
                            ),
                            el(
                                "div",
                                { className: "form-list-item__meta" },
                                item.expiresAt && !isExpired
                                    ? el("span", {}, formatRelativeExpiry(item.expiresAt))
                                    : null,
                                el("span", {}, formatDateTimeLabel(item.lastUsedAt)),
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
        .filter((item) => item.kind === "published")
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
        el(
            "section",
            {},
            el("h2", { className: "section-heading" }, "新しいフォーム"),
            templateGroup,
        ),
        el(
            "section",
            {},
            el("h2", { className: "section-heading" }, "最近使用したフォーム"),
            recentSlot,
        ),
    );
};
