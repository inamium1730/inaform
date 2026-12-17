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
import { createDefaultField, createLocalId, deleteDraft, recordRecentForm, saveDraft } from "../lib/local-store.js";
import { publishForm } from "../lib/supabase.js";
import { validateFormDefinition } from "../lib/validation.js";
import { confirmDialog, createSwitch, el, mountContent, showModal } from "../ui/dom.js";
import { createFormRenderer } from "../ui/form-renderer.js";
import { createIcon } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

const EXPIRY_PRESETS = [1, 3, 7, 14, 30];

/**
 * フォーム作成・編集ビルダー画面を描画する。
 */
export const renderBuilderView = ({ currentUser, initialDraft, onPublished, onCancel }) => {
    let draft = JSON.parse(JSON.stringify(initialDraft));
    const root = el("div", { className: "stack-lg" });
    const fieldsListRoot = el("div", { className: "stack-md" });

    const serializeEditableState = (d) =>
        JSON.stringify({
            title: d.title ?? "",
            description: d.description ?? "",
            expiryDays: Number(d.expiryDays) || DEFAULT_EXPIRY_DAYS,
            allowEdit: d.allowEdit !== false,
            resultVisibility: d.resultVisibility,
            fields: d.fields ?? [],
        });

    const initialSnapshot = serializeEditableState(draft);
    const hasChanges = () => serializeEditableState(draft) !== initialSnapshot;
    const scheduleAutosave = () => {};

    const normalizeDraftForPublish = () => {
        const cleanedFields = (draft.fields ?? []).map((f) => {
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
            ...draft,
            title: (draft.title ?? "").trim(),
            description: (draft.description ?? "").trim(),
            expiryDays: Number(draft.expiryDays) || DEFAULT_EXPIRY_DAYS,
            fields: cleanedFields,
        };
    };

    const openPreviewModal = () => {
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
                    el("span", { className: "ina-badge" }, "1人1回答まで"),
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

        const close = showModal({
            title: "フォームプレビュー",
            content: previewContent,
            footer: [
                el(
                    "button",
                    { type: "button", className: "ina-btn ina-btn--primary", onClick: () => close() },
                    "編集に戻る",
                ),
            ],
        });
    };

    const renderFieldCards = () => {
        if (!draft.fields || draft.fields.length === 0) {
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

        const cards = draft.fields.map((field, index) => {
            const meta = FIELD_TYPE_META.find((m) => m.type === field.type);

            const moveField = (delta) => {
                const target = index + delta;
                if (target < 0 || target >= draft.fields.length) {
                    return;
                }
                const next = [...draft.fields];
                const [item] = next.splice(index, 1);
                next.splice(target, 0, item);
                draft.fields = next;
                scheduleAutosave();
                renderFieldCards();
            };

            const header = el(
                "div",
                { className: "field-card__header" },
                el(
                    "div",
                    { className: "row-wrap" },
                    el("span", { className: "ina-badge ina-badge--accent" }, `Q${index + 1}`),
                    el("span", { className: "ina-badge" }, meta?.label ?? field.type),
                ),
                el(
                    "div",
                    { className: "row-wrap" },
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                            disabled: index === 0,
                            "aria-label": "上へ移動",
                            onClick: () => moveField(-1),
                        },
                        createIcon("arrowUp", 14),
                    ),
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                            disabled: index === draft.fields.length - 1,
                            "aria-label": "下へ移動",
                            onClick: () => moveField(1),
                        },
                        createIcon("arrowDown", 14),
                    ),
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                            "aria-label": "複製",
                            onClick: () => {
                                const cloned = { ...JSON.parse(JSON.stringify(field)), id: createLocalId("fld") };
                                draft.fields.splice(index + 1, 0, cloned);
                                scheduleAutosave();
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
                                draft.fields = draft.fields.filter((f) => f.id !== field.id);
                                scheduleAutosave();
                                renderFieldCards();
                            },
                        },
                        createIcon("trash", 14),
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
                        scheduleAutosave();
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
                        scheduleAutosave();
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
                                scheduleAutosave();
                            },
                        }),
                    ),
                );

                if (field.type === FIELD_TYPES.DATE) {
                    optionsPanel.appendChild(
                        el(
                            "div",
                            { className: "setting-row", style: { padding: "4px 0" } },
                            el(
                                "div",
                                {},
                                el("div", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "無回答の許可"),
                                el("div", { className: "muted-text" }, "「該当する日がない」チェックボックスを表示"),
                            ),
                            createSwitch({
                                checked: field.allowNone !== false,
                                label: "無回答の許可",
                                onChange: (next) => {
                                    field.allowNone = next;
                                    scheduleAutosave();
                                },
                            }),
                        ),
                    );
                }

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
                                    scheduleAutosave();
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
                                    scheduleAutosave();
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
                                        scheduleAutosave();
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
                                            scheduleAutosave();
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
                                scheduleAutosave();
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
                                    scheduleAutosave();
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
                                        scheduleAutosave();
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
                                        scheduleAutosave();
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
                                    scheduleAutosave();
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
                                    scheduleAutosave();
                                },
                            }),
                        ),
                    ),
                );
            }

            const requiredRow = el(
                "div",
                { className: "setting-row", style: { padding: "4px 0 0" } },
                el("span", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "必須回答"),
                createSwitch({
                    checked: Boolean(field.required),
                    label: "必須回答",
                    onChange: (next) => {
                        field.required = next;
                        scheduleAutosave();
                    },
                }),
            );

            return el("div", { className: "ina-container stack-sm" }, header, commonSection, optionsPanel, requiredRow);
        });

        mountContent(fieldsListRoot, ...cards);
    };

    // 1. 基本情報セクション
    const expiryChips = el("div", { className: "ina-group ina-group--horizontal" });
    const expiryCustomInput = el("input", {
        type: "number",
        min: String(MIN_EXPIRY_DAYS),
        max: String(MAX_EXPIRY_DAYS),
        className: "ina-input",
        style: { width: "92px" },
        value: String(draft.expiryDays ?? DEFAULT_EXPIRY_DAYS),
        onInput: (event) => {
            const val = Number(event.target.value);
            if (Number.isFinite(val)) {
                draft.expiryDays = Math.min(MAX_EXPIRY_DAYS, Math.max(MIN_EXPIRY_DAYS, Math.trunc(val)));
                scheduleAutosave();
                renderExpiryPresets();
            }
        },
    });

    const renderExpiryPresets = () => {
        mountContent(
            expiryChips,
            ...EXPIRY_PRESETS.map((days) =>
                el(
                    "button",
                    {
                        type: "button",
                        className: `ina-group-item ina-group-item--interactive${Number(draft.expiryDays) === days ? " ina-group-item--selected" : ""}`,
                        style: { flex: "1", padding: "10px 6px", fontSize: "var(--ina-text-xs)", fontWeight: "700" },
                        onClick: () => {
                            draft.expiryDays = days;
                            expiryCustomInput.value = String(days);
                            scheduleAutosave();
                            renderExpiryPresets();
                        },
                    },
                    `${days}日`,
                ),
            ),
        );
    };
    renderExpiryPresets();

    const basicSection = el(
        "section",
        {},
        el("h2", { className: "section-heading" }, "フォーム基本情報"),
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
                    value: draft.title ?? "",
                    onInput: (event) => {
                        draft.title = event.target.value;
                        scheduleAutosave();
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
                    value: draft.description ?? "",
                    onInput: (event) => {
                        draft.description = event.target.value;
                        scheduleAutosave();
                    },
                }),
            ),
            el(
                "div",
                { className: "stack-sm" },
                el(
                    "div",
                    { className: "row-between" },
                    el("span", { style: { fontSize: "var(--ina-text-xs)", fontWeight: "700" } }, "有効期限"),
                ),
                expiryChips,
            ),
        ),
    );

    // 2. 権限・プライバシー設定
    const visibilityGroup = el("div", { className: "ina-group ina-group--vertical" });
    const renderVisibilityOptions = () => {
        mountContent(
            visibilityGroup,
            ...RESULT_VISIBILITY_OPTIONS.map((opt) => {
                const isSelected = draft.resultVisibility === opt.value;
                return el(
                    "button",
                    {
                        type: "button",
                        className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
                        onClick: () => {
                            draft.resultVisibility = opt.value;
                            scheduleAutosave();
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
                        el("div", { style: { fontSize: "11px", opacity: "0.78" } }, opt.description),
                    ),
                );
            }),
        );
    };
    renderVisibilityOptions();

    const privacySection = el(
        "section",
        {},
        el("h2", { className: "section-heading" }, "権限・プライバシー設定"),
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
                    checked: draft.allowEdit !== false,
                    label: "回答の編集を許可する",
                    onChange: (next) => {
                        draft.allowEdit = next;
                        scheduleAutosave();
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

    // 3. 要素追加パネル
    renderFieldCards();
    const addFieldButtons = el(
        "div",
        { className: "ina-container ina-container--compact stack-sm" },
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
                            draft.fields.push(createDefaultField(meta.type));
                            scheduleAutosave();
                            renderFieldCards();
                        },
                    },
                    createIcon("plus", 14),
                    el("span", {}, meta.label),
                ),
            ),
        ),
    );

    const elementsSection = el(
        "section",
        { className: "stack-sm" },
        el("h2", { className: "section-heading" }, "質問要素"),
        fieldsListRoot,
        addFieldButtons,
    );

    // 4. アクションバー（一時保存・プレビュー・公開）
    const publishBtn = el(
        "button",
        {
            type: "button",
            className: "ina-btn ina-btn--primary",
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
                    confirmLabel: "公開して共有リンクを発行",
                });
                if (!ok) {
                    return;
                }
                try {
                    publishBtn.disabled = true;
                    const published = await publishForm(normalized, currentUser);
                    deleteDraft(currentUser.discordId, draft.localId);
                    showToast("フォームを公開しました。");
                    onPublished(published);
                } catch (err) {
                    publishBtn.disabled = false;
                    showToast(err instanceof Error ? err.message : "公開に失敗しました。", "error");
                }
            },
        },
        createIcon("share", 16),
        el("span", {}, "公開する"),
    );

    const actionBar = el(
        "div",
        {
            className: "ina-container ina-container--compact row-wrap",
            style: { justifyContent: "flex-end" },
        },
        el(
            "button",
            {
                type: "button",
                className: "ina-btn ina-btn--tonal",
                onClick: openPreviewModal,
            },
            createIcon("eye", 16),
            el("span", {}, "プレビュー"),
        ),
        publishBtn,
    );

    mountContent(root, basicSection, privacySection, elementsSection, actionBar);

    const attemptClose = () => {
        if (!hasChanges()) {
            onCancel();
            return;
        }
        let closeConfirm = () => {};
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
                                const saved = saveDraft(currentUser.discordId, draft);
                                recordRecentForm(currentUser.discordId, {
                                    id: saved.localId,
                                    title: saved.title || "無題のフォーム",
                                    kind: "draft",
                                    expiresAt: null,
                                });
                                closeConfirm();
                                showToast("一時保存しました。");
                                onCancel();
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
                                onCancel();
                            },
                        },
                        "変更を破棄して閉じる",
                    )
                ),
            ),
        });
    };

    return { element: root, attemptClose };
};
