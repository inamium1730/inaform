import {
    DEFAULT_EXPIRY_DAYS,
    FIELD_TYPES,
    FIELD_TYPE_META,
    MAX_EXPIRY_DAYS,
    MAX_FIELD_DESCRIPTION_LENGTH,
    MAX_FIELD_LABEL_LENGTH,
    MAX_FORM_DESCRIPTION_LENGTH,
    MAX_FORM_TITLE_LENGTH,
    MIN_EXPIRY_DAYS,
    RESULT_VISIBILITY_OPTIONS,
} from "../constants.js";
import {
    cloneFormAsDraft,
    createDefaultField,
    createLocalId,
    deleteDraft,
    deleteExpiredForm,
    movePublishedToExpired,
    recordRecentForm,
    removeRecentForm,
    saveDraft,
    updatePublishedSnapshot,
    upsertPublishedForm,
} from "../lib/local-store.js";
import { closeFormEarly, fetchFormResponses, publishForm } from "../lib/supabase.js";
import { formatDateTimeLabel, formatRelativeExpiry } from "../lib/time-utils.js";
import { validateFormDefinition } from "../lib/validation.js";
import { confirmDialog, createSwitch, el, mountContent, showModal } from "../ui/dom.js";
import { createFieldPreviewControl, createFormRenderer } from "../ui/form-renderer.js";
import { createIcon } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";
import { openShareFormModal } from "./forms-view.js";
import { createResultsTabContent } from "./results-view.js";

const EXPIRY_PRESETS = [1, 3, 7, 14, 30];

const WORKSPACE_SECTIONS = [
    {
        heading: "情報",
        tabs: [
            { id: "overview", label: "概要" },
            { id: "questions", label: "質問" },
            { id: "results", label: "集計結果" },
        ],
    },
    {
        heading: "管理",
        tabs: [{ id: "manage", label: "フォーム" }],
    },
];

const isMobileViewport = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 768px)").matches;

/**
 * 一時保存・公開中・期限切れを統一したフォーム管理スクリーンを開く。
 * 「情報（概要・質問・集計結果）」「管理（フォーム）」のセクションタブ構成。
 * @param {{
 *   currentUser: object,
 *   mode: "draft" | "published" | "expired",
 *   formData: object,
 *   initialTab?: "overview" | "questions" | "results" | "manage",
 *   pushScreen: (opts: object) => void,
 *   popScreen: (onClosed?: () => void) => void,
 *   onOpenWorkspace: (nextMode: "draft" | "published" | "expired", nextData: object, tab?: string) => void,
 *   onOpenAnswer: (formId: string) => void,
 *   onRefreshRoot: () => void
 * }} options
 */
export const openFormWorkspaceScreen = ({
    currentUser,
    mode,
    formData,
    initialTab = "overview",
    pushScreen,
    popScreen,
    onOpenWorkspace,
    onOpenAnswer,
    onRefreshRoot,
}) => {
    const isDraft = mode === "draft";
    const isPublished = mode === "published";
    const isExpired = mode === "expired";

    let workingData = JSON.parse(JSON.stringify(formData));
    let workspaceScreenHandle = null;
    const resolveFormTitle = () => workingData.title?.trim() || "無題のフォーム";

    const serializeDraftState = (d) =>
        JSON.stringify({
            title: d.title ?? "",
            description: d.description ?? "",
            expiryDays: Number(d.expiryDays) || DEFAULT_EXPIRY_DAYS,
            allowEdit: d.allowEdit !== false,
            resultVisibility: d.resultVisibility,
            fields: d.fields ?? [],
        });

    const initialSnapshot = isDraft ? serializeDraftState(workingData) : "";
    const hasUnsavedChanges = () => isDraft && serializeDraftState(workingData) !== initialSnapshot;

    const normalizeDraftForPublish = () => {
        const cleanedFields = (workingData.fields ?? []).map((f) => {
            const copy = { ...f };
            copy.label = (copy.label ?? "").trim();
            copy.description = (copy.description ?? "").trim();
            if (Array.isArray(copy.options)) {
                copy.options = copy.options.map((o) => String(o).trim()).filter(Boolean);
            }
            if (copy.type === FIELD_TYPES.CHECKBOX) {
                copy.minSelect =
                    copy.minSelect === "" || copy.minSelect === null || copy.minSelect === undefined
                        ? null
                        : Number(copy.minSelect);
                copy.maxSelect =
                    copy.maxSelect === "" || copy.maxSelect === null || copy.maxSelect === undefined
                        ? null
                        : Number(copy.maxSelect);
            }
            if (copy.type === FIELD_TYPES.TEXT || copy.type === FIELD_TYPES.TEXTAREA) {
                copy.maxLength =
                    copy.maxLength === "" || copy.maxLength === null || copy.maxLength === undefined
                        ? null
                        : Number(copy.maxLength);
            }
            return copy;
        });
        return {
            ...workingData,
            title: (workingData.title ?? "").trim(),
            description: (workingData.description ?? "").trim(),
            expiryDays: Number(workingData.expiryDays) || DEFAULT_EXPIRY_DAYS,
            fields: cleanedFields,
        };
    };

    const openPreviewScreen = () => {
        const normalized = normalizeDraftForPublish();
        const previewContent = el(
            "div",
            { className: "stack-md" },
            el(
                "div",
                { className: "ina-container" },
                el(
                    "h3",
                    { style: { margin: "0", fontSize: "var(--ina-text-lg)", fontWeight: "800" } },
                    normalized.title || "無題のフォーム",
                ),
                normalized.description
                    ? el(
                        "p",
                        { className: "muted-text", style: { margin: "6px 0 0", whiteSpace: "pre-wrap" } },
                        normalized.description,
                    )
                    : null,
                el(
                    "div",
                    { className: "row-wrap", style: { marginTop: "10px" } },
                    el("span", { className: "ina-badge" }, `有効期限: ${normalized.expiryDays}日間`),
                    el(
                        "span",
                        { className: "ina-badge" },
                        normalized.allowEdit ? "回答後の編集可" : "回答後の編集不可",
                    ),
                ),
            ),
            normalized.fields.length === 0
                ? el("p", { className: "muted-text" }, "質問要素がありません。")
                : createFormRenderer({
                    fields: normalized.fields,
                    submitLabel: "プレビュー送信テスト",
                    onSubmit: () => {
                        showToast("プレビューの入力チェックに合格しました。");
                    },
                }),
        );

        pushScreen({
            title: "フォームプレビュー",
            content: previewContent,
        });
    };

    // ---------------------------------------------------------
    // 各タブの描画ビルダー
    // ---------------------------------------------------------
    const buildOverviewTab = () => {
        if (!isDraft) {
            const visibilityLabel =
                RESULT_VISIBILITY_OPTIONS.find((o) => o.value === workingData.resultVisibility)?.label ??
                "作成者のみ";
            const statusBadge = isPublished
                ? el("span", { className: "ina-badge ina-badge--accent" }, formatRelativeExpiry(workingData.expiresAt))
                : el(
                    "span",
                    { className: "ina-badge ina-badge--error" },
                    workingData.closedReason === "closed_early" ? "手動終了" : "期限切れ",
                );

            return el(
                "div",
                { className: "stack-md" },
                el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el(
                        "div",
                        { className: "row-between", style: { flexWrap: "wrap" } },
                        statusBadge,
                        el(
                            "span",
                            { className: "muted-text" },
                            isPublished
                                ? `終了: ${formatDateTimeLabel(workingData.expiresAt)}`
                                : `終了: ${formatDateTimeLabel(workingData.closedAt ?? workingData.expiresAt)}`,
                        ),
                    ),
                    el("h2", { className: "page-title" }, workingData.title || "無題のフォーム"),
                    workingData.description
                        ? el("p", { className: "muted-text", style: { margin: "0", whiteSpace: "pre-wrap" } }, workingData.description)
                        : el("p", { className: "muted-text", style: { margin: "0" } }, "説明文はありません。"),
                ),
                el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-xs)" } }, "公開設定"),
                    el(
                        "div",
                        { className: "ina-group ina-group--vertical" },
                        el(
                            "div",
                            { className: "ina-group-item setting-row" },
                            el("span", { className: "muted-text" }, "回答の重複制限"),
                            el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "1人1回答まで"),
                        ),
                        el(
                            "div",
                            { className: "ina-group-item setting-row" },
                            el("span", { className: "muted-text" }, "回答の編集許可"),
                            el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, workingData.allowEdit !== false ? "許可" : "不可"),
                        ),
                        el(
                            "div",
                            { className: "ina-group-item setting-row" },
                            el("span", { className: "muted-text" }, "集計結果の公開"),
                            el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, visibilityLabel),
                        ),
                        el(
                            "div",
                            { className: "ina-group-item setting-row" },
                            el("span", { className: "muted-text" }, "作成日時"),
                            el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, formatDateTimeLabel(workingData.createdAt)),
                        ),
                    ),
                ),
            );
        }

        // 下書きモード（編集可能）
        const expiryChips = el("div", { className: "ina-group ina-group--horizontal" });

        const renderExpiryPresets = () => {
            mountContent(
                expiryChips,
                ...EXPIRY_PRESETS.map((days) =>
                    el(
                        "button",
                        {
                            type: "button",
                            className: `ina-group-item ina-group-item--interactive${Number(workingData.expiryDays) === days ? " ina-group-item--selected" : ""}`,
                            style: { flex: "1", padding: "10px 6px", fontSize: "var(--ina-text-xs)", fontWeight: "700" },
                            onClick: () => {
                                workingData.expiryDays = days;
                                renderExpiryPresets();
                            },
                        },
                        `${days}日`,
                    ),
                ),
            );
        };
        renderExpiryPresets();

        const visibilityGroup = el("div", { className: "ina-group ina-group--vertical" });
        const renderVisibilityOptions = () => {
            mountContent(
                visibilityGroup,
                ...RESULT_VISIBILITY_OPTIONS.map((opt) => {
                    const isSelected = workingData.resultVisibility === opt.value;
                    return el(
                        "button",
                        {
                            type: "button",
                            className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
                            onClick: () => {
                                workingData.resultVisibility = opt.value;
                                renderVisibilityOptions();
                            },
                        },
                        el(
                            "span",
                            { className: "choice-indicator choice-indicator--radio" },
                            isSelected ? createIcon("check", 13) : null,
                        ),
                        el(
                            "div",
                            {},
                            el("div", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "700" } }, opt.label),
                        ),
                    );
                }),
            );
        };
        renderVisibilityOptions();

        return el(
            "div",
            { className: "stack-md" },
            el(
                "div",
                { className: "ina-container stack-md" },
                el(
                    "div",
                    { className: "stack-sm" },
                    el("label", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "フォームタイトル（必須）"),
                    el("input", {
                        type: "text",
                        className: "ina-input",
                        placeholder: "このフォームのタイトル",
                        maxLength: MAX_FORM_TITLE_LENGTH,
                        value: workingData.title ?? "",
                        onInput: (event) => {
                            workingData.title = event.target.value;
                            workspaceScreenHandle?.setTitle(resolveFormTitle());
                        },
                    }),
                ),
                el(
                    "div",
                    { className: "stack-sm" },
                    el("label", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "説明文・補足"),
                    el("textarea", {
                        className: "ina-textarea",
                        placeholder: "このフォームの説明",
                        maxLength: MAX_FORM_DESCRIPTION_LENGTH,
                        value: workingData.description ?? "",
                        onInput: (event) => {
                            workingData.description = event.target.value;
                        },
                    }),
                ),
                el(
                    "div",
                    { className: "stack-sm" },
                    el("span", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "有効期限"),
                    expiryChips,
                ),
            ),
            el(
                "div",
                { className: "ina-container stack-md" },
                el(
                    "div",
                    { className: "row-between" },
                    el(
                        "div",
                        {},
                        el("div", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "700" } }, "回答の編集を許可する"),
                    ),
                    createSwitch({
                        checked: workingData.allowEdit !== false,
                        label: "回答の編集を許可する",
                        onChange: (next) => {
                            workingData.allowEdit = next;
                        },
                    }),
                ),
                el(
                    "div",
                    { className: "stack-sm" },
                    el("div", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "集計結果の公開設定"),
                    visibilityGroup,
                ),
            ),
        );
    };

    const buildQuestionsTab = () => {
        if (!isDraft) {
            const fields = workingData.fields ?? [];
            if (fields.length === 0) {
                return el(
                    "div",
                    { className: "ina-container", style: { textAlign: "center" } },
                    el("p", { className: "muted-text" }, "質問要素はありません。"),
                );
            }
            return el(
                "div",
                { className: "stack-md" },
                ...fields.map((field, idx) => {
                    const meta = FIELD_TYPE_META.find((m) => m.type === field.type);
                    return el(
                        "div",
                        { className: "ina-container stack-sm" },
                        el(
                            "div",
                            { className: "row-wrap" },
                            el("span", { className: "ina-badge ina-badge--accent" }, `Q${idx + 1}`),
                            el("span", { className: "ina-badge" }, meta?.label ?? field.type),
                            field.required ? el("span", { className: "ina-badge ina-badge--error" }, "必須") : null,
                        ),
                        el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-md)" } }, field.label),
                        field.description
                            ? el("p", { className: "muted-text", style: { margin: "0" } }, field.description)
                            : null,
                        Array.isArray(field.options) && field.options.length > 0
                            ? el(
                                "div",
                                { className: "row-wrap" },
                                ...field.options.map((opt) => el("span", { className: "ina-badge" }, opt)),
                                field.allowOther ? el("span", { className: "ina-badge" }, "その他（自由記述）") : null,
                            )
                            : null,
                    );
                }),
            );
        }

        // 下書きモード（プレビュー兼ねた編集）
        const fieldsListRoot = el("div", { className: "stack-md" });
        let editingFieldId = null;

        const createDragHandle = (cardEl, field) => {
            const handleBtn = el(
                "button",
                {
                    type: "button",
                    className: "field-card__drag-handle",
                    "aria-label": "ドラッグして上下に移動",
                    title: "ドラッグして順番を変更",
                    onClick: (event) => {
                        event.stopPropagation();
                    },
                    onKeydown: (event) => {
                        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") {
                            return;
                        }
                        event.preventDefault();
                        const currentIdx = workingData.fields.findIndex((f) => f.id === field.id);
                        const delta = event.key === "ArrowUp" ? -1 : 1;
                        const target = currentIdx + delta;
                        if (currentIdx === -1 || target < 0 || target >= workingData.fields.length) {
                            return;
                        }
                        const [moved] = workingData.fields.splice(currentIdx, 1);
                        workingData.fields.splice(target, 0, moved);
                        renderFieldCards();
                    },
                },
                createIcon("gripHorizontal", 18),
            );

            handleBtn.addEventListener("pointerdown", (event) => {
                if (event.button !== 0 && event.pointerType === "mouse") {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();

                const startRect = cardEl.getBoundingClientRect();
                const placeholder = el("div", {
                    style: {
                        height: `${startRect.height}px`,
                        flexShrink: "0",
                    },
                });
                fieldsListRoot.insertBefore(placeholder, cardEl);

                cardEl.classList.add("field-card--dragging");
                cardEl.style.position = "fixed";
                cardEl.style.top = `${startRect.top}px`;
                cardEl.style.left = `${startRect.left}px`;
                cardEl.style.width = `${startRect.width}px`;
                cardEl.style.margin = "0";
                document.body.appendChild(cardEl);

                const activePointerId = event.pointerId;
                let lastY = event.clientY;
                let offsetY = 0;
                let changed = false;
                let ended = false;

                const syncOrderBadges = () => {
                    const children = Array.from(fieldsListRoot.children);
                    children.forEach((child, idx) => {
                        const badge = child === placeholder
                            ? cardEl.querySelector("[data-field-order-badge]")
                            : child.querySelector("[data-field-order-badge]");
                        if (badge) {
                            badge.textContent = `Q${idx + 1}`;
                        }
                    });
                };

                const animateFlip = (targetEl, fromY, duration = 200) => {
                    if (
                        Math.abs(fromY) < 0.5 ||
                        typeof targetEl.animate !== "function" ||
                        document.documentElement.getAttribute("data-motion-effective") === "off"
                    ) {
                        return null;
                    }
                    return targetEl.animate(
                        [
                            { transform: `translateY(${fromY}px)` },
                            { transform: "translateY(0)" },
                        ],
                        {
                            duration,
                            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                        },
                    );
                };

                const getLayoutMidY = (elNode) => {
                    const listTop = fieldsListRoot.getBoundingClientRect().top;
                    return listTop + (elNode.offsetTop - fieldsListRoot.offsetTop) + elNode.offsetHeight / 2;
                };

                const onMove = (moveEvent) => {
                    if (ended || moveEvent.pointerId !== activePointerId) {
                        return;
                    }
                    const dy = moveEvent.clientY - lastY;
                    lastY = moveEvent.clientY;
                    offsetY += dy;
                    cardEl.style.transform = `translateY(${offsetY}px)`;

                    const pointerY = moveEvent.clientY;
                    const siblings = Array.from(fieldsListRoot.children);
                    const currentIdx = siblings.indexOf(placeholder);
                    if (currentIdx === -1) {
                        return;
                    }

                    if (currentIdx > 0) {
                        const prevEl = siblings[currentIdx - 1];
                        if (pointerY < getLayoutMidY(prevEl)) {
                            const prevBeforeTop = prevEl.offsetTop;
                            fieldsListRoot.insertBefore(prevEl, placeholder.nextSibling);
                            const prevAfterTop = prevEl.offsetTop;
                            animateFlip(prevEl, prevBeforeTop - prevAfterTop, 200);
                            const [moved] = workingData.fields.splice(currentIdx, 1);
                            workingData.fields.splice(currentIdx - 1, 0, moved);
                            changed = true;
                            syncOrderBadges();
                            return;
                        }
                    }

                    if (currentIdx < siblings.length - 1) {
                        const nextEl = siblings[currentIdx + 1];
                        if (pointerY > getLayoutMidY(nextEl)) {
                            const nextBeforeTop = nextEl.offsetTop;
                            fieldsListRoot.insertBefore(nextEl, placeholder);
                            const nextAfterTop = nextEl.offsetTop;
                            animateFlip(nextEl, nextBeforeTop - nextAfterTop, 200);
                            const [moved] = workingData.fields.splice(currentIdx, 1);
                            workingData.fields.splice(currentIdx + 1, 0, moved);
                            changed = true;
                            syncOrderBadges();
                        }
                    }
                };

                const onEnd = (endEvent) => {
                    if (ended || (endEvent && endEvent.pointerId !== activePointerId)) {
                        return;
                    }
                    ended = true;
                    window.removeEventListener("pointermove", onMove);
                    window.removeEventListener("pointerup", onEnd);
                    window.removeEventListener("pointercancel", onEnd);

                    const currentRect = cardEl.getBoundingClientRect();
                    const targetRect = placeholder.getBoundingClientRect();
                    const deltaX = targetRect.left - currentRect.left;
                    const deltaY = targetRect.top - currentRect.top;

                    const finish = () => {
                        cardEl.style.position = "";
                        cardEl.style.top = "";
                        cardEl.style.left = "";
                        cardEl.style.width = "";
                        cardEl.style.margin = "";
                        cardEl.style.transform = "";
                        if (placeholder.parentNode === fieldsListRoot) {
                            fieldsListRoot.insertBefore(cardEl, placeholder);
                            placeholder.remove();
                        }
                        cardEl.classList.remove("field-card--dragging");
                        if (changed) {
                            renderFieldCards();
                        }
                    };

                    if (
                        (Math.abs(deltaX) >= 0.5 || Math.abs(deltaY) >= 0.5) &&
                        typeof cardEl.animate === "function" &&
                        document.documentElement.getAttribute("data-motion-effective") !== "off"
                    ) {
                        const fromTransform = `translateY(${offsetY}px)`;
                        const toTransform = `translate(${deltaX}px, ${offsetY + deltaY}px)`;
                        const settleAnim = cardEl.animate(
                            [
                                { transform: fromTransform },
                                { transform: toTransform },
                            ],
                            {
                                duration: 180,
                                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                                fill: "forwards",
                            },
                        );
                        settleAnim.onfinish = () => {
                            settleAnim.cancel();
                            finish();
                        };
                        settleAnim.oncancel = finish;
                    } else {
                        finish();
                    }
                };

                window.addEventListener("pointermove", onMove);
                window.addEventListener("pointerup", onEnd);
                window.addEventListener("pointercancel", onEnd);
            });

            return handleBtn;
        };

        const renderFieldCards = () => {
            if (!workingData.fields || workingData.fields.length === 0) {
                mountContent(
                    fieldsListRoot,
                    el(
                        "div",
                        { className: "ina-container", style: { textAlign: "center" } },
                        el("p", { className: "muted-text", style: { margin: "6px 0" } }, "下のボタンから質問要素を追加してください。"),
                    ),
                );
                return;
            }

            const cards = workingData.fields.map((field, index) => {
                const meta = FIELD_TYPE_META.find((m) => m.type === field.type);
                const isEditing = editingFieldId === field.id;

                if (!isEditing) {
                    const previewCard = el(
                        "div",
                        {
                            className: "ina-container stack-sm field-card field-card--preview",
                            onClick: () => {
                                editingFieldId = field.id;
                                renderFieldCards();
                            },
                        },
                        el(
                            "div",
                            { className: "row-wrap" },
                            el("span", { className: "ina-badge ina-badge--accent", "data-field-order-badge": "true" }, `Q${index + 1}`),
                            el("span", { className: "ina-badge" }, meta?.label ?? field.type),
                            field.required ? el("span", { className: "ina-badge ina-badge--error" }, "必須") : null,
                        ),
                        el(
                            "div",
                            {
                                className: field.label ? undefined : "muted-text",
                                style: { fontWeight: "700", fontSize: "var(--ina-text-md)" },
                            },
                            field.label || "（質問タイトル未入力）",
                        ),
                        field.description
                            ? el(
                                "p",
                                { className: "muted-text", style: { margin: "0", whiteSpace: "pre-wrap" } },
                                field.description,
                            )
                            : null,
                        el("div", { className: "field-preview__control" }, createFieldPreviewControl(field)),
                    );
                    previewCard.prepend(createDragHandle(previewCard, field));
                    return previewCard;
                }

                const header = el(
                    "div",
                    { className: "field-card__header" },
                    el(
                        "div",
                        { className: "row-wrap" },
                        el("span", { className: "ina-badge ina-badge--accent", "data-field-order-badge": "true" }, `Q${index + 1}`),
                        el("span", { className: "ina-badge" }, meta?.label ?? field.type),
                    ),
                    el(
                        "div",
                        { className: "field-card__actions" },
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--sm",
                                "aria-label": "複製",
                                onClick: () => {
                                    const cloned = { ...JSON.parse(JSON.stringify(field)), id: createLocalId("fld") };
                                    workingData.fields.splice(index + 1, 0, cloned);
                                    editingFieldId = cloned.id;
                                    renderFieldCards();
                                },
                            },
                            createIcon("duplicate", 14),
                        ),
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-icon-btn ina-icon-btn--sm",
                                "aria-label": "削除",
                                style: { color: "var(--ina-error-on-surface)" },
                                onClick: () => {
                                    workingData.fields = workingData.fields.filter((f) => f.id !== field.id);
                                    if (editingFieldId === field.id) {
                                        editingFieldId = null;
                                    }
                                    renderFieldCards();
                                },
                            },
                            createIcon("trash", 14),
                        ),
                        el("span", { className: "field-card__divider", "aria-hidden": "true" }),
                        el(
                            "div",
                            { className: "field-card__required-toggle" },
                            el("span", {}, "必須"),
                            createSwitch({
                                checked: Boolean(field.required),
                                label: "必須回答",
                                onChange: (next) => {
                                    field.required = next;
                                },
                            }),
                        ),
                    ),
                );

                const commonSection = el(
                    "div",
                    { className: "stack-sm" },
                    el("input", {
                        type: "text",
                        className: "ina-input",
                        placeholder: "質問タイトル（必須）",
                        maxLength: MAX_FIELD_LABEL_LENGTH,
                        value: field.label ?? "",
                        onInput: (event) => {
                            field.label = event.target.value;
                        },
                    }),
                    el("input", {
                        type: "text",
                        className: "ina-input",
                        placeholder: "補足説明",
                        maxLength: MAX_FIELD_DESCRIPTION_LENGTH,
                        value: field.description ?? "",
                        onInput: (event) => {
                            field.description = event.target.value;
                        },
                    }),
                );

                const optionsPanel = el("div", { className: "ina-container ina-container--compact stack-sm" });

                if (field.type === FIELD_TYPES.DATE || field.type === FIELD_TYPES.SCHEDULE) {
                    optionsPanel.appendChild(
                        el(
                            "div",
                            { className: "setting-row", style: { padding: "4px 0" } },
                            el("span", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "複数選択を許可"),
                            createSwitch({
                                checked: field.allowMultiple !== false,
                                label: "複数選択を許可",
                                onChange: (next) => {
                                    field.allowMultiple = next;
                                },
                            }),
                        ),
                    );

                    optionsPanel.appendChild(
                        el(
                            "div",
                            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
                            el(
                                "div",
                                {},
                                el("div", { className: "muted-text", style: { marginBottom: "4px" } }, "期間 開始日"),
                                el("input", {
                                    type: "date",
                                    className: "ina-input",
                                    value: field.minDate ?? "",
                                    onChange: (event) => {
                                        field.minDate = event.target.value;
                                    },
                                }),
                            ),
                            el(
                                "div",
                                {},
                                el("div", { className: "muted-text", style: { marginBottom: "4px" } }, "期間 終了日"),
                                el("input", {
                                    type: "date",
                                    className: "ina-input",
                                    value: field.maxDate ?? "",
                                    onChange: (event) => {
                                        field.maxDate = event.target.value;
                                    },
                                }),
                            ),
                        ),
                    );
                } else if (
                    field.type === FIELD_TYPES.RADIO ||
                    field.type === FIELD_TYPES.CHECKBOX ||
                    field.type === FIELD_TYPES.SELECT
                ) {
                    const optionListEl = el("div", { className: "stack-sm" });
                    const rebuildOptions = () => {
                        const opts = Array.isArray(field.options) ? field.options : [];
                        mountContent(
                            optionListEl,
                            ...opts.map((opt, optIdx) =>
                                el(
                                    "div",
                                    { className: "field-option-row" },
                                    el("input", {
                                        type: "text",
                                        className: "ina-input",
                                        placeholder: `選択肢 ${optIdx + 1}`,
                                        value: opt,
                                        onInput: (event) => {
                                            field.options[optIdx] = event.target.value;
                                        },
                                    }),
                                    el(
                                        "button",
                                        {
                                            type: "button",
                                            className: "ina-icon-btn ina-icon-btn--sm",
                                            disabled: opts.length <= 1,
                                            "aria-label": "選択肢を削除",
                                            onClick: () => {
                                                field.options.splice(optIdx, 1);
                                                rebuildOptions();
                                            },
                                        },
                                        createIcon("close", 14),
                                    ),
                                ),
                            ),
                        );
                    };
                    rebuildOptions();

                    optionsPanel.appendChild(optionListEl);
                    optionsPanel.appendChild(
                        el(
                            "button",
                            {
                                type: "button",
                                className: "ina-btn ina-btn--tonal ina-btn--sm",
                                onClick: () => {
                                    field.options = field.options ?? [];
                                    field.options.push(`選択肢 ${field.options.length + 1}`);
                                    rebuildOptions();
                                },
                            },
                            createIcon("plus", 14),
                            el("span", {}, "選択肢を追加"),
                        ),
                    );

                    if (field.type === FIELD_TYPES.RADIO) {
                        optionsPanel.appendChild(
                            el(
                                "div",
                                { className: "setting-row", style: { padding: "4px 0" } },
                                el("span", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "「その他（自由記述）」を追加"),
                                createSwitch({
                                    checked: Boolean(field.allowOther),
                                    label: "その他を追加",
                                    onChange: (next) => {
                                        field.allowOther = next;
                                    },
                                }),
                            ),
                        );
                    }

                    if (field.type === FIELD_TYPES.CHECKBOX) {
                        optionsPanel.appendChild(
                            el(
                                "div",
                                { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
                                el(
                                    "div",
                                    {},
                                    el("div", { className: "muted-text", style: { marginBottom: "4px" } }, "最小選択数"),
                                    el("input", {
                                        type: "number",
                                        min: "0",
                                        className: "ina-input",
                                        placeholder: "制限なし",
                                        value: field.minSelect ?? "",
                                        onInput: (event) => {
                                            field.minSelect = event.target.value === "" ? null : Number(event.target.value);
                                        },
                                    }),
                                ),
                                el(
                                    "div",
                                    {},
                                    el("div", { className: "muted-text", style: { marginBottom: "4px" } }, "最大選択数"),
                                    el("input", {
                                        type: "number",
                                        min: "1",
                                        className: "ina-input",
                                        placeholder: "制限なし",
                                        value: field.maxSelect ?? "",
                                        onInput: (event) => {
                                            field.maxSelect = event.target.value === "" ? null : Number(event.target.value);
                                        },
                                    }),
                                ),
                            ),
                        );
                    }
                } else {
                    optionsPanel.appendChild(
                        el(
                            "div",
                            { style: { display: "grid", gridTemplateColumns: "2fr 1fr", gap: "8px" } },
                            el(
                                "div",
                                {},
                                el("div", { className: "muted-text", style: { marginBottom: "4px" } }, "プレースホルダー"),
                                el("input", {
                                    type: "text",
                                    className: "ina-input",
                                    value: field.placeholder ?? "",
                                    onInput: (event) => {
                                        field.placeholder = event.target.value;
                                    },
                                }),
                            ),
                            el(
                                "div",
                                {},
                                el("div", { className: "muted-text", style: { marginBottom: "4px" } }, "最大文字数"),
                                el("input", {
                                    type: "number",
                                    min: "1",
                                    max: "5000",
                                    className: "ina-input",
                                    value: field.maxLength ?? "",
                                    onInput: (event) => {
                                        field.maxLength = event.target.value === "" ? null : Number(event.target.value);
                                    },
                                }),
                            ),
                        ),
                    );
                }

                const editCard = el(
                    "div",
                    { className: "ina-container stack-sm field-card field-card--editing" },
                    header,
                    commonSection,
                    optionsPanel,
                );
                editCard.prepend(createDragHandle(editCard, field));
                return editCard;
            });

            mountContent(fieldsListRoot, ...cards);
        };

        const handleOutsidePointerDown = (event) => {
            if (!fieldsListRoot.isConnected) {
                document.removeEventListener("pointerdown", handleOutsidePointerDown);
                return;
            }
            if (editingFieldId === null) {
                return;
            }
            const target = event.target;
            if (
                target instanceof Element &&
                (target.closest(".field-card") ||
                    target.closest(".field-add-panel") ||
                    target.closest(".ina-modal-backdrop") ||
                    target.closest(".ina-dropdown__overlay"))
            ) {
                return;
            }
            editingFieldId = null;
            renderFieldCards();
        };
        document.addEventListener("pointerdown", handleOutsidePointerDown);

        renderFieldCards();

        const addFieldPanel = el(
            "div",
            { className: "ina-container ina-container--compact stack-sm field-add-panel" },
            el("div", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "質問要素を追加"),
            el(
                "div",
                { className: "row-wrap" },
                ...FIELD_TYPE_META.map((meta) =>
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-btn ina-btn--tonal ina-btn--sm",
                            title: meta.hint,
                            onClick: () => {
                                const created = createDefaultField(meta.type);
                                workingData.fields.push(created);
                                editingFieldId = created.id;
                                renderFieldCards();
                            },
                        },
                        createIcon("plus", 14),
                        el("span", {}, meta.label),
                    ),
                ),
            ),
        );

        return el("div", { className: "stack-md" }, fieldsListRoot, addFieldPanel);
    };

    const buildResultsTab = () => {
        if (isDraft) {
            return el(
                "div",
                { className: "ina-container stack-sm", style: { textAlign: "center" } },
                el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-md)" } }, "公開前のフォームです"),
                el(
                    "p",
                    { className: "muted-text", style: { margin: "0" } },
                    "フォームを公開すると、集まった回答と集計結果がここに表示されます。",
                ),
            );
        }

        if (isExpired) {
            if (!workingData.snapshot) {
                return el(
                    "div",
                    { className: "ina-container", style: { textAlign: "center" } },
                    el("p", { className: "muted-text", style: { margin: "6px 0" } }, "保存済みの集計スナップショットはありません。"),
                );
            }
            return el(
                "div",
                { className: "stack-md" },
                el(
                    "div",
                    { className: "ina-container ina-container--compact row-between", style: { flexWrap: "wrap" } },
                    el("span", { className: "ina-badge ina-badge--error" }, "保存済みスナップショット"),
                    el("span", { className: "muted-text" }, `記録: ${formatDateTimeLabel(workingData.snapshot.capturedAt)}`),
                ),
                createResultsTabContent({
                    form: workingData,
                    responses: workingData.snapshot.responses ?? [],
                    profiles: workingData.snapshot.profiles ?? {},
                }),
            );
        }

        // 公開中：ライブ集計を読み込む
        const resultsContainer = el(
            "div",
            { className: "stack-md" },
            el("div", { className: "ina-container", style: { textAlign: "center" } }, "集計結果を読み込み中..."),
        );

        fetchFormResponses(workingData.id)
            .then(({ responses, profiles }) => {
                if (!resultsContainer.isConnected) {
                    return;
                }
                updatePublishedSnapshot(currentUser.discordId, workingData.id, responses, profiles);
                mountContent(
                    resultsContainer,
                    createResultsTabContent({
                        form: workingData,
                        responses,
                        profiles,
                    }),
                );
            })
            .catch((err) => {
                if (!resultsContainer.isConnected) {
                    return;
                }
                mountContent(
                    resultsContainer,
                    el(
                        "div",
                        { className: "error-banner" },
                        err instanceof Error ? err.message : "集計結果の読み込みに失敗しました。",
                    ),
                );
            });

        return resultsContainer;
    };

    const buildManageTab = () => {
        const publishItems = [];
        const operationItems = [];
        const dangerItems = [];

        if (isDraft) {
            const publishBtn = el(
                "button",
                {
                    type: "button",
                    className: "ina-group-item ina-group-item--interactive choice-item",
                    onClick: async () => {
                        const normalized = normalizeDraftForPublish();
                        const errors = validateFormDefinition(normalized);
                        if (errors.length > 0) {
                            showToast(errors[0], "error");
                            return;
                        }
                        const ok = await confirmDialog({
                            title: "フォームを公開",
                            message: `「${normalized.title}」を公開します。\n公開後はフォームの内容を編集できません（有効期限: ${normalized.expiryDays}日間）。よろしいですか？`,
                            confirmLabel: "公開して共有リンクを作成",
                        });
                        if (!ok) {
                            return;
                        }
                        try {
                            publishBtn.disabled = true;
                            const published = await publishForm(normalized, currentUser);
                            deleteDraft(currentUser.discordId, workingData.localId);
                            removeRecentForm(currentUser.discordId, workingData.localId);
                            upsertPublishedForm(currentUser.discordId, published);
                            recordRecentForm(currentUser.discordId, {
                                id: published.id,
                                title: published.title,
                                kind: "published",
                                expiresAt: published.expiresAt,
                            });
                            showToast("フォームを公開しました。");
                            popScreen(() => {
                                onRefreshRoot();
                                openShareFormModal(published.id, published.title);
                            });
                        } catch (err) {
                            publishBtn.disabled = false;
                            showToast(err instanceof Error ? err.message : "公開に失敗しました。", "error");
                        }
                    },
                },
                createIcon("share", 18),
                el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "公開して共有リンクを作成"),
            );

            publishItems.push(
                publishBtn,
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: openPreviewScreen,
                    },
                    createIcon("eye", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "プレビュー"),
                ),
            );

            operationItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => {
                            const saved = saveDraft(currentUser.discordId, workingData);
                            workingData = saved;
                            recordRecentForm(currentUser.discordId, {
                                id: saved.localId,
                                title: saved.title || "無題のフォーム",
                                kind: "draft",
                                expiresAt: null,
                            });
                            onRefreshRoot();
                            showToast("一時保存しました。");
                        },
                    },
                    createIcon("edit", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "一時保存"),
                ),
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => {
                            const cloned = cloneFormAsDraft(workingData);
                            saveDraft(currentUser.discordId, cloned);
                            recordRecentForm(currentUser.discordId, {
                                id: cloned.localId,
                                title: cloned.title || "無題のフォーム",
                                kind: "draft",
                                expiresAt: null,
                            });
                            showToast("複製して新しい下書きを作成しました。");
                            popScreen(() => {
                                onRefreshRoot();
                                onOpenWorkspace("draft", cloned, "overview");
                            });
                        },
                    },
                    createIcon("duplicate", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "複製して新規作成"),
                ),
            );

            dangerItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        style: { color: "var(--ina-error-on-surface)" },
                        onClick: async () => {
                            const ok = await confirmDialog({
                                title: "フォームを削除",
                                message: `「${workingData.title || "無題の下書き"}」を削除しますか？`,
                                confirmLabel: "削除",
                                danger: true,
                            });
                            if (ok) {
                                deleteDraft(currentUser.discordId, workingData.localId);
                                removeRecentForm(currentUser.discordId, workingData.localId);
                                showToast("フォームを削除しました。");
                                popScreen(() => onRefreshRoot());
                            }
                        },
                    },
                    createIcon("trash", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "フォームを削除"),
                ),
            );
        } else if (isPublished) {
            publishItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive ina-group-item--selected choice-item",
                        onClick: () => openShareFormModal(workingData.id, workingData.title),
                    },
                    createIcon("share", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "共有リンクを表示"),
                ),
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => {
                            popScreen(() => onOpenAnswer(workingData.id));
                        },
                    },
                    createIcon("eye", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "回答画面を開く"),
                ),
            );

            operationItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => {
                            const cloned = cloneFormAsDraft(workingData);
                            saveDraft(currentUser.discordId, cloned);
                            recordRecentForm(currentUser.discordId, {
                                id: cloned.localId,
                                title: cloned.title || "無題のフォーム",
                                kind: "draft",
                                expiresAt: null,
                            });
                            showToast("下書きへ複製しました。");
                            popScreen(() => {
                                onRefreshRoot();
                                onOpenWorkspace("draft", cloned, "overview");
                            });
                        },
                    },
                    createIcon("duplicate", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "複製して新規作成"),
                ),
            );

            dangerItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        style: { color: "var(--ina-error-on-surface)" },
                        onClick: async () => {
                            const ok = await confirmDialog({
                                title: "受付を今すぐ終了",
                                message: `「${workingData.title}」の受付を終了し、データベースから削除します。\n現在の集計結果はブラウザの「期限切れのフォーム」に保存されます。`,
                                confirmLabel: "受付終了する",
                                danger: true,
                            });
                            if (!ok) {
                                return;
                            }
                            try {
                                const snapshot = await closeFormEarly(workingData.id);
                                movePublishedToExpired(currentUser.discordId, workingData, snapshot, "closed_early");
                                showToast("受付を終了し、集計結果を保存しました。");
                                popScreen(() => onRefreshRoot());
                            } catch (err) {
                                showToast(err instanceof Error ? err.message : "受付終了に失敗しました。", "error");
                            }
                        },
                    },
                    createIcon("stop", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "受付を終了する"),
                ),
            );
        } else {
            operationItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive ina-group-item--selected choice-item",
                        onClick: () => {
                            const cloned = cloneFormAsDraft(workingData);
                            saveDraft(currentUser.discordId, cloned);
                            recordRecentForm(currentUser.discordId, {
                                id: cloned.localId,
                                title: cloned.title || "無題のフォーム",
                                kind: "draft",
                                expiresAt: null,
                            });
                            showToast("下書きへ複製しました。");
                            popScreen(() => {
                                onRefreshRoot();
                                onOpenWorkspace("draft", cloned, "overview");
                            });
                        },
                    },
                    createIcon("duplicate", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "複製して新規作成"),
                ),
            );

            dangerItems.push(
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        style: { color: "var(--ina-error-on-surface)" },
                        onClick: async () => {
                            const ok = await confirmDialog({
                                title: "フォームを削除",
                                message: `ブラウザに保存された「${workingData.title}」の履歴を削除しますか？`,
                                confirmLabel: "削除",
                                danger: true,
                            });
                            if (ok) {
                                deleteExpiredForm(currentUser.discordId, workingData.id);
                                removeRecentForm(currentUser.discordId, workingData.id);
                                showToast("フォームを削除しました。");
                                popScreen(() => onRefreshRoot());
                            }
                        },
                    },
                    createIcon("trash", 18),
                    el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "フォームを削除"),
                ),
            );
        }

        const buildSection = (title, items) =>
            items.length > 0
                ? el(
                    "section",
                    {},
                    el("h3", { className: "section-heading" }, title),
                    el("div", { className: "ina-group ina-group--vertical" }, ...items),
                )
                : null;

        return el(
            "div",
            { className: "stack-md" },
            buildSection("公開", publishItems),
            buildSection("操作", operationItems),
            buildSection("高度な操作", dangerItems),
        );
    };

    const buildTabPanel = (tabId) => {
        if (tabId === "questions") {
            return buildQuestionsTab();
        }
        if (tabId === "results") {
            return buildResultsTab();
        }
        if (tabId === "manage") {
            return buildManageTab();
        }
        return buildOverviewTab();
    };

    // ---------------------------------------------------------
    // 2ペイン（PC）/ 別スクリーン遷移（スマホ）レイアウト
    // ---------------------------------------------------------
    let activeTab = initialTab;
    const navSlot = el("div", { className: "settings-nav-pane" });
    const detailSlot = el("div", { className: "settings-detail-desktop" });
    const layoutEl = el("div", { className: "settings-layout" }, navSlot, detailSlot);

    const openMobileDetailScreen = (tab) => {
        const mobileDetailSlot = el("div");
        mountContent(mobileDetailSlot, buildTabPanel(tab.id));
        pushScreen({
            title: tab.label,
            content: mobileDetailSlot,
        });
    };

    const renderLayout = () => {
        const isMobile = isMobileViewport();
        const sectionNodes = WORKSPACE_SECTIONS.map((section) =>
            el(
                "section",
                {},
                el("h2", { className: "section-heading" }, section.heading),
                el(
                    "div",
                    { className: "ina-group ina-group--vertical", role: "tablist" },
                    ...section.tabs.map((tab) => {
                        const isSelected = !isMobile && activeTab === tab.id;
                        return el(
                            "button",
                            {
                                type: "button",
                                role: "tab",
                                "aria-selected": isSelected ? "true" : "false",
                                className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
                                style: { justifyContent: "space-between", fontWeight: "700", fontSize: "var(--ina-text-sm)" },
                                onClick: () => {
                                    activeTab = tab.id;
                                    if (isMobileViewport()) {
                                        openMobileDetailScreen(tab);
                                    } else {
                                        renderLayout();
                                    }
                                },
                            },
                            el("span", {}, tab.label),
                            el("span", { className: "settings-nav-chevron" }, createIcon("chevronRight", 16)),
                        );
                    }),
                ),
            ),
        );

        mountContent(navSlot, el("div", { className: "stack-md" }, ...sectionNodes));
        mountContent(detailSlot, buildTabPanel(activeTab));
    };

    const attemptBack = () => {
        if (!hasUnsavedChanges()) {
            popScreen(() => onRefreshRoot());
            return;
        }
        let closeConfirm = () => { };
        closeConfirm = showModal({
            title: "未保存の内容があります",
            narrow: true,
            content: el(
                "div",
                { className: "stack-md" },
                el(
                    "p",
                    { style: { margin: "0", whiteSpace: "pre-wrap" } },
                    "このフォームは変更されました。一時保存しますか？",
                ),
                el(
                    "div",
                    { className: "ina-group ina-group--vertical" },
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-group-item ina-group-item--interactive choice-item",
                            style: { justifyContent: "center", fontWeight: "700", fontSize: "var(--ina-text-sm)" },
                            onClick: () => {
                                const saved = saveDraft(currentUser.discordId, workingData);
                                recordRecentForm(currentUser.discordId, {
                                    id: saved.localId,
                                    title: saved.title || "無題のフォーム",
                                    kind: "draft",
                                    expiresAt: null,
                                });
                                closeConfirm();
                                showToast("一時保存しました。");
                                popScreen(() => onRefreshRoot());
                            },
                        },
                        "一時保存する",
                    ),
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-group-item ina-group-item--interactive choice-item",
                            style: { justifyContent: "center", fontWeight: "700", fontSize: "var(--ina-text-sm)" },
                            onClick: () => {
                                closeConfirm();
                                popScreen(() => onRefreshRoot());
                            },
                        },
                        "変更を破棄して戻る",
                    ),
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-group-item ina-group-item--interactive choice-item",
                            style: { justifyContent: "center", fontWeight: "700", fontSize: "var(--ina-text-sm)" },
                            onClick: () => closeConfirm(),
                        },
                        "キャンセル",
                    ),
                ),
            ),
        });
    };

    renderLayout();
    workspaceScreenHandle = pushScreen({
        title: resolveFormTitle(),
        content: layoutEl,
        onBack: attemptBack,
    });
};
