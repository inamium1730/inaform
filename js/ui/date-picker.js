import { WEEKDAY_LABELS } from "../constants.js";
import { getJapaneseHolidayByMs } from "../lib/japanese-holidays.js";
import {
    formatDateKey,
    formatDateKeyShort,
    formatMonthHeading,
    getLocalDayStartMs,
    getMonthGridDays,
    parseDateKey,
} from "../lib/time-utils.js";
import { el, mountContent } from "./dom.js";
import { createIcon } from "./icons.js";

/**
 * `date` 要素用の月間カレンダー日付ピッカーを生成する。
 * @param {{
 *   field: object,
 *   value: { dates: string[], none: boolean },
 *   readOnly?: boolean,
 *   onChange: (nextValue: { dates: string[], none: boolean }) => void
 * }} options
 * @returns {HTMLElement}
 */
export const createDatePicker = ({ field, value, readOnly = false, onChange }) => {
    const todayMs = getLocalDayStartMs(Date.now());
    const parsedMinMs = parseDateKey(field.minDate);
    const minMs = parsedMinMs !== null ? parsedMinMs : Number.NEGATIVE_INFINITY;
    const maxMs = parseDateKey(field.maxDate);
    const allowMultiple = Boolean(field.allowMultiple);
    const allowNone = field.allowNone !== false;

    let selectedDates = Array.isArray(value?.dates) ? [...value.dates] : [];
    let noneChecked = Boolean(value?.none) && allowNone;

    const initialBase = new Date(parsedMinMs !== null ? parsedMinMs : todayMs);
    let viewYear = initialBase.getFullYear();
    let viewMonth = initialBase.getMonth();

    const root = el("div", { className: "stack-sm" });

    const emit = () => {
        onChange({
            dates: [...selectedDates].sort(),
            none: noneChecked,
        });
    };

    const render = () => {
        const monthHeading = formatMonthHeading(viewYear, viewMonth);
        const days = getMonthGridDays(viewYear, viewMonth);

        const prevBtn = el(
            "button",
            {
                type: "button",
                className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                "aria-label": "前の月",
                onClick: () => {
                    const prev = new Date(viewYear, viewMonth - 1, 1);
                    viewYear = prev.getFullYear();
                    viewMonth = prev.getMonth();
                    render();
                },
            },
            createIcon("chevronLeft", 16),
        );

        const nextBtn = el(
            "button",
            {
                type: "button",
                className: "ina-icon-btn ina-icon-btn--tonal ina-icon-btn--sm",
                "aria-label": "次の月",
                onClick: () => {
                    const next = new Date(viewYear, viewMonth + 1, 1);
                    viewYear = next.getFullYear();
                    viewMonth = next.getMonth();
                    render();
                },
            },
            createIcon("chevronRight", 16),
        );

        const header = el(
            "div",
            { className: "row-between", style: { marginBottom: "6px" } },
            el("span", { style: { fontWeight: "700", fontSize: "var(--ina-text-md)" } }, monthHeading),
            el("div", { className: "row-wrap" }, prevBtn, nextBtn),
        );

        const weekdayRow = el(
            "div",
            { className: "date-grid-header" },
            ...WEEKDAY_LABELS.map((label, idx) =>
                el(
                    "div",
                    {
                        style: idx === 0 ? { color: "var(--ina-error)" } : undefined,
                    },
                    label,
                ),
            ),
        );

        const grid = el(
            "div",
            { className: "ina-group ina-group--grid" },
            ...days.map((dayMs, index) => {
                const d = new Date(dayMs);
                const isCurrentMonth = d.getMonth() === viewMonth;
                const key = formatDateKey(dayMs);
                const holidayName = isCurrentMonth ? getJapaneseHolidayByMs(dayMs) : null;
                const isSundayOrHoliday = d.getDay() === 0 || holidayName !== null;
                const outOfRange =
                    !isCurrentMonth ||
                    dayMs < minMs ||
                    (maxMs !== null && dayMs > maxMs) ||
                    noneChecked;
                const isSelected = selectedDates.includes(key) && !noneChecked;

                const cornerClass = [
                    index === 0 ? "ina-corner-tl" : "",
                    index === 6 ? "ina-corner-tr" : "",
                    index === days.length - 7 ? "ina-corner-bl" : "",
                    index === days.length - 1 ? "ina-corner-br" : "",
                ]
                    .filter(Boolean)
                    .join(" ");

                if (!isCurrentMonth) {
                    return el("div", {
                        className: `ina-group-item date-cell date-cell--disabled ${cornerClass}`,
                        "aria-hidden": "true",
                    });
                }

                return el(
                    "button",
                    {
                        type: "button",
                        disabled: readOnly || outOfRange,
                        title: holidayName ?? undefined,
                        className: [
                            "ina-group-item ina-group-item--interactive date-cell",
                            cornerClass,
                            outOfRange ? "date-cell--disabled" : "",
                            isSelected ? "ina-group-item--selected date-cell--selected" : "",
                            isSundayOrHoliday ? "date-cell--holiday" : "",
                        ]
                            .filter(Boolean)
                            .join(" "),
                        onClick: () => {
                            if (readOnly || outOfRange) {
                                return;
                            }
                            if (allowMultiple) {
                                if (selectedDates.includes(key)) {
                                    selectedDates = selectedDates.filter((x) => x !== key);
                                } else {
                                    selectedDates = [...selectedDates, key].sort();
                                }
                            } else {
                                selectedDates = selectedDates.includes(key) ? [] : [key];
                            }
                            emit();
                            render();
                        },
                    },
                    el("span", {}, String(d.getDate())),
                    holidayName ? el("span", { className: "date-cell__sub" }, holidayName) : null,
                );
            }),
        );

        const chips =
            !noneChecked && selectedDates.length > 0
                ? el(
                      "div",
                      { className: "row-wrap", style: { marginTop: "8px" } },
                      ...selectedDates.map((key) =>
                          el(
                              "span",
                              { className: "ina-badge ina-badge--accent" },
                              formatDateKeyShort(key),
                              !readOnly
                                  ? el(
                                        "button",
                                        {
                                            type: "button",
                                            "aria-label": `${key} を解除`,
                                            style: { display: "inline-flex", padding: "0" },
                                            onClick: () => {
                                                selectedDates = selectedDates.filter((x) => x !== key);
                                                emit();
                                                render();
                                            },
                                        },
                                        createIcon("close", 12),
                                    )
                                  : null,
                          ),
                      ),
                  )
                : el(
                      "p",
                      { className: "muted-text", style: { margin: "6px 0 0" } },
                      noneChecked
                          ? "「該当する日がない」が選択されています。"
                          : allowMultiple
                            ? "カレンダーから日付を複数選択できます。"
                            : "カレンダーから日付を1つ選択してください。",
                  );

        const noneToggle = allowNone
            ? el(
                  "button",
                  {
                      type: "button",
                      disabled: readOnly,
                      className: `ina-group-item ina-group-item--interactive choice-item${noneChecked ? " ina-group-item--selected" : ""}`,
                      style: { borderRadius: "var(--ina-radius-lg)", marginTop: "6px" },
                      onClick: () => {
                          if (readOnly) {
                              return;
                          }
                          noneChecked = !noneChecked;
                          if (noneChecked) {
                              selectedDates = [];
                          }
                          emit();
                          render();
                      },
                  },
                  el(
                      "span",
                      { className: "choice-indicator choice-indicator--checkbox" },
                      noneChecked ? createIcon("check", 14) : null,
                  ),
                  el("span", { style: { fontWeight: "600", fontSize: "var(--ina-text-sm)" } }, "該当する日がない"),
              )
            : null;

        mountContent(
            root,
            el("div", { className: "stack-sm" }, header, weekdayRow, grid),
            chips,
            noneToggle,
        );
    };

    render();
    return root;
};
