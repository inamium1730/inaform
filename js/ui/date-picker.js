import { WEEKDAY_LABELS } from "../constants.js";
import { getJapaneseHolidayByMs } from "../lib/japanese-holidays.js";
import {
    formatDateKey,
    formatMonthHeading,
    getLocalDayStartMs,
    getMonthGridDays,
    parseDateKey,
} from "../lib/time-utils.js";
import { el, mountContent, showModal } from "./dom.js";
import { createIcon } from "./icons.js";

/**
 * 日付質問・スケジュール質問で共通利用する月間カレンダーコンポーネントを生成する。
 * @param {{
 *   initialYear: number,
 *   initialMonth: number,
 *   minMs?: number,
 *   maxMs?: number | null,
 *   readOnly?: boolean,
 *   isDaySelected: (key: string, dayMs: number) => boolean,
 *   onSelectDay: (key: string, dayMs: number) => void
 * }} options
 * @returns {{ element: HTMLElement, render: () => void }}
 */
export const createMonthCalendar = ({
    initialYear,
    initialMonth,
    minMs = Number.NEGATIVE_INFINITY,
    maxMs = null,
    readOnly = false,
    isDaySelected,
    onSelectDay,
}) => {
    let viewYear = initialYear;
    let viewMonth = initialMonth;

    const element = el("div", { className: "stack-sm" });

    const render = () => {
        const todayMs = getLocalDayStartMs(Date.now());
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
                    (maxMs !== null && dayMs > maxMs);
                const selected = isCurrentMonth && Boolean(isDaySelected(key, dayMs));
                const isToday = isCurrentMonth && dayMs === todayMs;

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
                            selected ? "ina-group-item--selected date-cell--selected" : "",
                            isSundayOrHoliday ? "date-cell--holiday" : "",
                        ]
                            .filter(Boolean)
                            .join(" "),
                        onClick: () => {
                            if (readOnly || outOfRange) {
                                return;
                            }
                            onSelectDay(key, dayMs);
                        },
                    },
                    isToday ? el("span", { className: "date-cell__today" }, "今日") : null,
                    el("span", { className: "date-cell__day" }, String(d.getDate())),
                    holidayName ? el("span", { className: "date-cell__sub" }, holidayName) : null,
                );
            }),
        );

        mountContent(element, header, weekdayRow, grid);
    };

    render();
    return { element, render };
};

/**
 * `date` 要素用のモーダル式日付ピッカーを生成する。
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

    let selectedDates = Array.isArray(value?.dates) ? [...value.dates] : [];

    const root = el("div", { className: "stack-sm" });

    const emit = () => {
        onChange({
            dates: [...selectedDates].sort(),
            none: false,
        });
    };

    const openDateModal = () => {
        if (readOnly) {
            return;
        }
        let draftDates = [...selectedDates];

        const firstSelectedMs = draftDates.length > 0 ? parseDateKey(draftDates[0]) : null;
        const baseMs = firstSelectedMs ?? (parsedMinMs !== null ? parsedMinMs : todayMs);
        const baseDate = new Date(baseMs);

        const calendar = createMonthCalendar({
            initialYear: baseDate.getFullYear(),
            initialMonth: baseDate.getMonth(),
            minMs,
            maxMs,
            readOnly: false,
            isDaySelected: (key) => draftDates.includes(key),
            onSelectDay: (key) => {
                if (allowMultiple) {
                    if (draftDates.includes(key)) {
                        draftDates = draftDates.filter((x) => x !== key);
                    } else {
                        draftDates = [...draftDates, key].sort();
                    }
                } else {
                    draftDates = draftDates.includes(key) ? [] : [key];
                }
                calendar.render();
            },
        });

        let closeModal = () => { };
        closeModal = showModal({
            title: field.label || "日付を選択",
            subtitle: allowMultiple
                ? "日付を1つ以上選択してください"
                : "日付を1つ選択してください",
            content: calendar.element,
            footer: [
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-btn ina-btn--tonal",
                        onClick: () => closeModal(),
                    },
                    "キャンセル",
                ),
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-btn ina-btn--primary",
                        onClick: () => {
                            selectedDates = [...draftDates].sort();
                            emit();
                            renderSummary();
                            closeModal();
                        },
                    },
                    "決定",
                ),
            ],
        });
    };

    const renderSummary = () => {
        const triggerBtn = el(
            "button",
            {
                type: "button",
                className: "ina-btn ina-btn--tonal",
                disabled: readOnly,
                style: { width: "100%" },
                onClick: readOnly ? undefined : openDateModal,
            },
            createIcon("calendar", 17),
            el("span", {}, "日付を選択"),
        );

        const statusText =
            selectedDates.length > 0
                ? `${selectedDates.length}日選択されました`
                : "まだ日付が選択されていません";

        mountContent(
            root,
            triggerBtn,
            el("p", { className: "muted-text", style: { margin: "0" } }, statusText),
        );
    };

    renderSummary();
    return root;
};
