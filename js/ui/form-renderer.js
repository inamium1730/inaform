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
            const groupContainer = el("div", { className: "stack-sm" });

            const renderRadio = () => {
                const items = (field.options ?? []).map((opt) => {
                    const isSelected = current.value === opt;
                    return el(
                        "button",
                        {
                            type: "button",
                            disabled: readOnly,
                            className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
                            onClick: () => {
                                current.value = opt;
                                setFieldError(field.id, "");
                                renderRadio();
                            },
                        },
                        el(
                            "span",
                            { className: "choice-indicator choice-indicator--radio" },
                            isSelected ? createIcon("check", 13) : null,
                        ),
                        el("span", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600" } }, opt),
                    );
                });

                if (field.allowOther) {
                    const isOther = current.value === "__other__";
                    items.push(
                        el(
                            "button",
                            {
                                type: "button",
                                disabled: readOnly,
                                className: `ina-group-item ina-group-item--interactive choice-item${isOther ? " ina-group-item--selected" : ""}`,
                                onClick: () => {
                                    current.value = "__other__";
                                    setFieldError(field.id, "");
                                    renderRadio();
                                },
                            },
                            el(
                                "span",
                                { className: "choice-indicator choice-indicator--radio" },
                                isOther ? createIcon("check", 13) : null,
                            ),
                            el("span", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600" } }, "その他"),
                        ),
                    );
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

                mountContent(
                    groupContainer,
                    el("div", { className: "ina-group ina-group--vertical" }, ...items),
                    otherInput,
                );
            };
            renderRadio();
            controlNode = groupContainer;
        } else if (field.type === FIELD_TYPES.CHECKBOX) {
            const current = Array.isArray(answers[field.id]) ? [...answers[field.id]] : [];
            answers[field.id] = current;
            const boxContainer = el("div", { className: "stack-sm" });

            const limitHintParts = [];
            if (typeof field.minSelect === "number") {
                limitHintParts.push(`最小 ${field.minSelect}個`);
            }
            if (typeof field.maxSelect === "number") {
                limitHintParts.push(`最大 ${field.maxSelect}個`);
            }

            const renderCheckboxes = () => {
                const selectedSet = new Set(answers[field.id]);
                const items = (field.options ?? []).map((opt) => {
                    const isSelected = selectedSet.has(opt);
                    return el(
                        "button",
                        {
                            type: "button",
                            disabled: readOnly,
                            className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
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
                                renderCheckboxes();
                            },
                        },
                        el(
                            "span",
                            { className: "choice-indicator choice-indicator--checkbox" },
                            isSelected ? createIcon("check", 13) : null,
                        ),
                        el("span", { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600" } }, opt),
                    );
                });

                mountContent(
                    boxContainer,
                    limitHintParts.length > 0
                        ? el("span", { className: "muted-text" }, limitHintParts.join(" / "))
                        : null,
                    el("div", { className: "ina-group ina-group--vertical" }, ...items),
                );
            };
            renderCheckboxes();
            controlNode = boxContainer;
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
