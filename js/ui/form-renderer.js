import {
    FIELD_TYPES,
    MAX_FORM_DESCRIPTION_LENGTH,
    MAX_FORM_TITLE_LENGTH,
} from "../constants.js";
import { validateAnswers } from "../lib/validation.js";
import { createDatePicker } from "../ui/date-picker.js";
import { el, mountContent } from "../ui/dom.js";
import { createIcon } from "../ui/icons.js";
import { createScheduleCalendar } from "../ui/schedule-calendar.js";
import { showToast } from "../ui/toast.js";

/**
 * 質問要素リストのインタラクティブな入力フォーム DOM と検証付き回答取得関数を生成する。
 * 回答画面（AnswerView）と作成中プレビューモーダル（BuilderView）で共有する。
 * @param {{
 *   fields: Array<object>,
 *   initialAnswers?: Record<string, any>,
 *   readOnly?: boolean,
 *   submitLabel?: string,
 *   onSubmit?: (answers: Record<string, any>) => void | Promise<void>
 * }} options
 * @returns {HTMLElement}
 */
export const createFormRenderer = ({
    fields,
    initialAnswers = {},
    readOnly = false,
    submitLabel = "回答を送信",
    onSubmit,
}) => {
    const answers = JSON.parse(JSON.stringify(initialAnswers ?? {}));
    const errorSlots = new Map();

    const setFieldError = (fieldId, message) => {
        const slot = errorSlots.get(fieldId);
        if (!slot) {
            return;
        }
        slot.textContent = message ?? "";
        slot.style.display = message ? "block" : "none";
    };

    const formEl = el("form", {
        className: "stack-md",
        onSubmit: async (event) => {
            event.preventDefault();
            if (readOnly || !onSubmit) {
                return;
            }
            const { isValid, fieldErrors } = validateAnswers(fields, answers);
            for (const field of fields) {
                setFieldError(field.id, fieldErrors[field.id] ?? "");
            }
            if (!isValid) {
                showToast("入力内容を確認してください。", "warning");
                const firstErrId = Object.keys(fieldErrors)[0];
                const firstSlot = firstErrId ? errorSlots.get(firstErrId) : null;
                firstSlot?.closest(".ina-container")?.scrollIntoView({ behavior: "smooth", block: "center" });
                return;
            }
            await onSubmit(answers);
        },
    });

    for (const field of fields) {
        const errEl = el("p", {
            className: "error-text",
            style: { margin: "8px 0 0", display: "none" },
        });
        errorSlots.set(field.id, errEl);

        const header = el(
            "div",
            { style: { marginBottom: "10px" } },
            el(
                "div",
                { className: "row-wrap" },
                el(
                    "span",
                    { style: { fontWeight: "700", fontSize: "var(--ina-text-md)" } },
                    field.label,
                ),
                field.required ? el("span", { className: "ina-badge ina-badge--error" }, "必須") : null,
            ),
            field.description
                ? el(
                      "p",
                      {
                          className: "muted-text",
                          style: { margin: "4px 0 0", whiteSpace: "pre-wrap" },
                      },
                      field.description,
                  )
                : null,
        );

        let controlNode = null;

        if (field.type === FIELD_TYPES.DATE) {
            const current = answers[field.id] ?? { dates: [], none: false };
            answers[field.id] = current;
            controlNode = createDatePicker({
                field,
                value: current,
                readOnly,
                onChange: (nextVal) => {
                    answers[field.id] = nextVal;
                    setFieldError(field.id, "");
                },
            });
        } else if (field.type === FIELD_TYPES.SCHEDULE) {
            const current = answers[field.id] ?? { ranges: [] };
            answers[field.id] = current;
            controlNode = createScheduleCalendar({
                field,
                value: current,
                readOnly,
                onChange: (nextVal) => {
                    answers[field.id] = nextVal;
                    setFieldError(field.id, "");
                },
            });
        } else if (field.type === FIELD_TYPES.RADIO) {
            const current = answers[field.id] ?? { value: "", otherText: "" };
            answers[field.id] = current;
            const otherSlot = el("div");
            const optionEntries = [];

            const syncRadioState = () => {
                for (const entry of optionEntries) {
                    const isSelected = current.value === entry.value;
                    entry.btn.classList.toggle("ina-group-item--selected", isSelected);
                    entry.btn.setAttribute("aria-checked", isSelected ? "true" : "false");
                    mountContent(entry.indicator, isSelected ? createIcon("check", 13) : null);
                }
                const otherInput =
                    field.allowOther && current.value === "__other__"
                        ? el("input", {
                              type: "text",
                              className: "ina-input",
                              disabled: readOnly,
                              placeholder: "その他の内容を入力",
                              maxLength: MAX_FORM_TITLE_LENGTH,
                              value: current.otherText ?? "",
                              onInput: (event) => {
                                  current.otherText = event.target.value;
                                  setFieldError(field.id, "");
                              },
                          })
                        : null;
                mountContent(otherSlot, otherInput);
            };

            const allOptions = [
                ...(field.options ?? []).map((opt) => ({ value: opt, label: opt })),
                ...(field.allowOther ? [{ value: "__other__", label: "その他" }] : []),
            ];

            for (const opt of allOptions) {
                const indicator = el("span", { className: "choice-indicator choice-indicator--radio" });
                const btn = el(
                    "button",
                    {
                        type: "button",
                        role: "radio",
                        disabled: readOnly,
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => {
                            current.value = opt.value;
                            setFieldError(field.id, "");
                            syncRadioState();
                        },
                    },
                    indicator,
                    el("span", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600" } }, opt.label),
                );
                optionEntries.push({ value: opt.value, btn, indicator });
            }

            syncRadioState();
            controlNode = el(
                "div",
                { className: "stack-sm" },
                el("div", { className: "ina-group ina-group--vertical", role: "radiogroup" }, ...optionEntries.map((e) => e.btn)),
                otherSlot,
            );
        } else if (field.type === FIELD_TYPES.CHECKBOX) {
            const current = Array.isArray(answers[field.id]) ? [...answers[field.id]] : [];
            answers[field.id] = current;
            const limitHintParts = [];
            if (typeof field.minSelect === "number") {
                limitHintParts.push(`最小 ${field.minSelect}個`);
            }
            if (typeof field.maxSelect === "number") {
                limitHintParts.push(`最大 ${field.maxSelect}個`);
            }

            const selectedSet = new Set(answers[field.id]);
            const optionEntries = [];

            const syncCheckboxState = () => {
                for (const entry of optionEntries) {
                    const isSelected = selectedSet.has(entry.value);
                    entry.btn.classList.toggle("ina-group-item--selected", isSelected);
                    entry.btn.setAttribute("aria-checked", isSelected ? "true" : "false");
                    mountContent(entry.indicator, isSelected ? createIcon("check", 13) : null);
                }
            };

            for (const opt of field.options ?? []) {
                const indicator = el("span", { className: "choice-indicator choice-indicator--checkbox" });
                const btn = el(
                    "button",
                    {
                        type: "button",
                        role: "checkbox",
                        disabled: readOnly,
                        className: "ina-group-item ina-group-item--interactive choice-item",
                        onClick: () => {
                            if (selectedSet.has(opt)) {
                                selectedSet.delete(opt);
                            } else {
                                if (typeof field.maxSelect === "number" && selectedSet.size >= field.maxSelect) {
                                    showToast(`最大${field.maxSelect}個まで選択できます。`, "warning");
                                    return;
                                }
                                selectedSet.add(opt);
                            }
                            answers[field.id] = Array.from(selectedSet);
                            setFieldError(field.id, "");
                            syncCheckboxState();
                        },
                    },
                    indicator,
                    el("span", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600" } }, opt),
                );
                optionEntries.push({ value: opt, btn, indicator });
            }

            syncCheckboxState();
            controlNode = el(
                "div",
                { className: "stack-sm" },
                limitHintParts.length > 0
                    ? el("span", { className: "muted-text" }, limitHintParts.join(" / "))
                    : null,
                el("div", { className: "ina-group ina-group--vertical" }, ...optionEntries.map((e) => e.btn)),
            );
        } else if (field.type === FIELD_TYPES.SELECT) {
            const current = typeof answers[field.id] === "string" ? answers[field.id] : "";
            answers[field.id] = current;
            const selectEl = el(
                "select",
                {
                    className: "ina-select",
                    disabled: readOnly,
                    onChange: (event) => {
                        answers[field.id] = event.target.value;
                        setFieldError(field.id, "");
                    },
                },
                el("option", { value: "", selected: current === "" }, "選択してください..."),
                ...(field.options ?? []).map((opt) =>
                    el("option", { value: opt, selected: current === opt }, opt),
                ),
            );
            controlNode = selectEl;
        } else if (field.type === FIELD_TYPES.TEXT || field.type === FIELD_TYPES.TEXTAREA) {
            const current = typeof answers[field.id] === "string" ? answers[field.id] : "";
            answers[field.id] = current;
            const maxLen =
                typeof field.maxLength === "number" && field.maxLength > 0
                    ? field.maxLength
                    : field.type === FIELD_TYPES.TEXTAREA
                      ? MAX_FORM_DESCRIPTION_LENGTH * 2
                      : MAX_FORM_TITLE_LENGTH * 2;
            const counter = el(
                "div",
                { className: "muted-text", style: { textAlign: "right", marginTop: "4px" } },
                `${current.length} / ${maxLen}`,
            );
            const inputNode = el(field.type === FIELD_TYPES.TEXTAREA ? "textarea" : "input", {
                type: field.type === FIELD_TYPES.TEXT ? "text" : undefined,
                className: field.type === FIELD_TYPES.TEXTAREA ? "ina-textarea" : "ina-input",
                disabled: readOnly,
                placeholder: field.placeholder || "",
                maxLength: maxLen,
                value: current,
                onInput: (event) => {
                    answers[field.id] = event.target.value;
                    counter.textContent = `${event.target.value.length} / ${maxLen}`;
                    setFieldError(field.id, "");
                },
            });
            controlNode = el("div", {}, inputNode, counter);
        }

        formEl.appendChild(el("div", { className: "ina-container stack-sm" }, header, controlNode, errEl));
    }

    if (!readOnly && onSubmit) {
        formEl.appendChild(
            el(
                "button",
                {
                    type: "submit",
                    className: "ina-btn ina-btn--primary ina-btn--lg",
                    style: { width: "100%" },
                },
                createIcon("send", 18),
                el("span", {}, submitLabel),
            ),
        );
    }

    return formEl;
};
