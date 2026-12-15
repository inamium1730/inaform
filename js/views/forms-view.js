import {
    cloneFormAsDraft,
    deleteDraft,
    deleteExpiredForm,
    getDrafts,
    getExpiredForms,
    getPublishedForms,
    movePublishedToExpired,
    saveDraft,
} from "../lib/local-store.js";
import { closeFormEarly } from "../lib/supabase.js";
import { formatDateTimeLabel, formatRelativeExpiry } from "../lib/time-utils.js";
import { confirmDialog, el, showModal } from "../ui/dom.js";
import { createIcon } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

/**
 * 共有リンク用モーダルを開く。
 * @param {string} formId
 * @param {string} title
 */
export const openShareFormModal = (formId, title) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?form=${encodeURIComponent(formId)}`;
    const discordText = `[${title}](<${shareUrl}>)`;

    const copyText = async (text, label) => {
        try {
            await navigator.clipboard.writeText(text);
            showToast(`${label}をコピーしました。`);
        } catch {
            showToast("クリップボードへのコピーに失敗しました。", "error");
        }
    };

    const close = showModal({
        title: "共有リンク",
        narrow: true,
        content: el(
            "div",
            { className: "stack-md" },
            el(
                "p",
                { className: "muted-text", style: { margin: "0" } },
                "公開後のフォームは編集できません。下のリンクを Discord に貼り付けて共有してください。",
            ),
            el(
                "div",
                { className: "ina-container ina-container--compact stack-sm" },
                el("div", { className: "muted-text" }, "フォームURL"),
                el("input", {
                    type: "text",
                    className: "ina-input",
                    value: shareUrl,
                    readOnly: true,
                    onClick: (event) => event.target.select(),
                }),
            ),
            el(
                "div",
                { className: "ina-group ina-group--vertical" },
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => void copyText(discordText, "Discord記法リンク"),
                    },
                    createIcon("discord", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "Discord 記法でコピー"),
                ),
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => void copyText(shareUrl, "共有URL"),
                    },
                    createIcon("copy", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "URL のみコピー"),
                ),
            ),
        ),
        footer: [
            el(
                "button",
                { type: "button", className: "ina-btn ina-btn--primary", onClick: () => close() },
                "閉じる",
            ),
        ],
    });
};

/**
 * フォームタブ（「一時保存」「公開中のフォーム」「期限切れのフォーム」）を描画する。
 */
export const renderFormsView = ({
    currentUser,
    onEditDraft,
    onOpenAnswer,
    onOpenResults,
    onOpenExpiredResults,
    onRefresh,
}) => {
    const drafts = getDrafts(currentUser.discordId);
    const published = getPublishedForms(currentUser.discordId);
    const expired = getExpiredForms(currentUser.discordId);

    const buildDraftsSection = () => {
        if (drafts.length === 0) {
            return el(
                "div",
                { className: "ina-container", style: { textAlign: "center" } },
                el("p", { className: "muted-text", style: { margin: "6px 0" } }, "一時保存されたフォームはありません。"),
            );
        }
        return el(
            "div",
            { className: "ina-group ina-group--vertical" },
            ...drafts.map((draft) =>
                el(
                    "div",
                    {
                        className: "ina-group-item ina-group-item--interactive form-list-item",
                        style: { cursor: "pointer" },
                        onClick: () => onEditDraft(draft.localId),
                    },
                    el(
                        "div",
                        { className: "form-list-item__main" },
                        el("p", { className: "form-list-item__title" }, draft.title || "無題の下書き"),
                        el(
                            "div",
                            { className: "form-list-item__meta" },
                            el("span", {}, `要素 ${draft.fields?.length ?? 0}件`),
                            el("span", {}, `期限設定: ${draft.expiryDays ?? 7}日`),
                            el("span", {}, `更新: ${formatDateTimeLabel(draft.updatedAt)}`),
                        ),
                    ),
                    el(
                        "div",
                        { className: "row-wrap" },
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--sm",
                                "aria-label": "下書きを削除",
                                onClick: async (event) => {
                                    event.stopPropagation();
                                    const ok = await confirmDialog({
                                        title: "下書きを削除",
                                        message: `「${draft.title || "無題の下書き"}」を削除しますか？`,
                                        confirmLabel: "削除",
                                        danger: true,
                                    });
                                    if (ok) {
                                        deleteDraft(currentUser.discordId, draft.localId);
                                        showToast("下書きを削除しました。");
                                        onRefresh();
                                    }
                                },
                            },
                            createIcon("trash", 16),
                        ),
                    ),
                ),
            ),
        );
    };

    const buildPublishedSection = () => {
        if (published.length === 0) {
            return el(
                "div",
                { className: "ina-container", style: { textAlign: "center" } },
                el("p", { className: "muted-text", style: { margin: "6px 0" } }, "公開中のフォームはありません。"),
            );
        }
        return el(
            "div",
            { className: "ina-group ina-group--vertical" },
            ...published.map((form) =>
                el(
                    "div",
                    { className: "ina-group-item form-list-item" },
                    el(
                        "div",
                        {
                            className: "form-list-item__main",
                            style: { cursor: "pointer" },
                            onClick: () => onOpenResults(form.id),
                        },
                        el("p", { className: "form-list-item__title" }, form.title),
                        el(
                            "div",
                            { className: "form-list-item__meta" },
                            el("span", { className: "ina-badge ina-badge--accent" }, formatRelativeExpiry(form.expiresAt)),
                            el("span", {}, `終了: ${formatDateTimeLabel(form.expiresAt)}`),
                        ),
                    ),
                    el(
                        "div",
                        { className: "row-wrap" },
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                                title: "共有リンク",
                                "aria-label": "共有リンク",
                                onClick: () => openShareFormModal(form.id, form.title),
                            },
                            createIcon("share", 15),
                        ),
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                                title: "集計結果",
                                "aria-label": "集計結果",
                                onClick: () => onOpenResults(form.id),
                            },
                            createIcon("barChart", 15),
                        ),
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                                title: "回答画面を開く",
                                "aria-label": "回答画面を開く",
                                onClick: () => onOpenAnswer(form.id),
                            },
                            createIcon("eye", 15),
                        ),
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--sm",
                                title: "受付を終了する",
                                "aria-label": "受付を終了する",
                                style: { color: "var(--ina-error-on-surface)" },
                                onClick: async () => {
                                    const ok = await confirmDialog({
                                        title: "受付を今すぐ終了",
                                        message: `「${form.title}」の受付を終了し、データベースから削除します。\n現在の集計結果はブラウザの「期限切れのフォーム」に保存されます。`,
                                        confirmLabel: "受付終了する",
                                        danger: true,
                                    });
                                    if (!ok) {
                                        return;
                                    }
                                    try {
                                        const snapshot = await closeFormEarly(form.id);
                                        movePublishedToExpired(currentUser.discordId, form, snapshot, "closed_early");
                                        showToast("受付を終了し、集計結果を保存しました。");
                                        onRefresh();
                                    } catch (err) {
                                        showToast(
                                            err instanceof Error ? err.message : "受付終了に失敗しました。",
                                            "error",
                                        );
                                    }
                                },
                            },
                            createIcon("stop", 15),
                        ),
                    ),
                ),
            ),
        );
    };

    const buildExpiredSection = () => {
        if (expired.length === 0) {
            return el(
                "div",
                { className: "ina-container", style: { textAlign: "center" } },
                el("p", { className: "muted-text", style: { margin: "6px 0" } }, "期限切れのフォームはありません。"),
            );
        }
        return el(
            "div",
            { className: "ina-group ina-group--vertical" },
            ...expired.map((form) => {
                const count = form.snapshot?.responses?.length ?? null;
                return el(
                    "div",
                    { className: "ina-group-item form-list-item" },
                    el(
                        "div",
                        {
                            className: "form-list-item__main",
                            style: { cursor: form.snapshot ? "pointer" : "default" },
                            onClick: () => {
                                if (form.snapshot) {
                                    onOpenExpiredResults(form.id);
                                }
                            },
                        },
                        el("p", { className: "form-list-item__title" }, form.title),
                        el(
                            "div",
                            { className: "form-list-item__meta" },
                            el(
                                "span",
                                { className: "ina-badge ina-badge--error" },
                                form.closedReason === "closed_early" ? "手動終了" : "期限切れ",
                            ),
                            count !== null
                                ? el("span", {}, `保存済み回答 ${count}件`)
                                : el("span", {}, "集計スナップショットなし"),
                            el("span", {}, `終了: ${formatDateTimeLabel(form.closedAt ?? form.expiresAt)}`),
                        ),
                    ),
                    el(
                        "div",
                        { className: "row-wrap" },
                        form.snapshot
                            ? el(
                                  "button",
                                  {
                                      type: "button",
                                      className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                                      title: "保存済みの結果を見る",
                                      "aria-label": "保存済みの結果を見る",
                                      onClick: () => onOpenExpiredResults(form.id),
                                  },
                                  createIcon("barChart", 15),
                              )
                            : null,
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                                title: "コピーして新規作成",
                                "aria-label": "コピーして新規作成",
                                onClick: () => {
                                    const cloned = cloneFormAsDraft(form);
                                    saveDraft(currentUser.discordId, cloned);
                                    showToast("下書きへコピーしました。");
                                    onEditDraft(cloned.localId);
                                },
                            },
                            createIcon("duplicate", 15),
                        ),
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--sm",
                                title: "履歴から削除",
                                "aria-label": "履歴から削除",
                                onClick: async () => {
                                    const ok = await confirmDialog({
                                        title: "期限切れフォームを削除",
                                        message: `ブラウザに保存された「${form.title}」の履歴を削除しますか？`,
                                        confirmLabel: "削除",
                                        danger: true,
                                    });
                                    if (ok) {
                                        deleteExpiredForm(currentUser.discordId, form.id);
                                        showToast("削除しました。");
                                        onRefresh();
                                    }
                                },
                            },
                            createIcon("trash", 15),
                        ),
                    ),
                );
            }),
        );
    };

    return el(
        "div",
        { className: "stack-lg" },
        el(
            "section",
            {},
            el("h2", { className: "section-heading" }, `一時保存 (${drafts.length})`),
            buildDraftsSection(),
        ),
        el(
            "section",
            {},
            el("h2", { className: "section-heading" }, `公開中のフォーム (${published.length})`),
            buildPublishedSection(),
        ),
        el(
            "section",
            {},
            el("h2", { className: "section-heading" }, `期限切れのフォーム (${expired.length})`),
            buildExpiredSection(),
        ),
    );
};
