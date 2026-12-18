import { WEEKDAY_LABELS } from "../constants.js";
import { getJapaneseHolidayByMs } from "../lib/japanese-holidays.js";
import {
    SLOTS_PER_DAY,
    SLOT_MS,
    hasSelectionOnDay,
    mergeOverlappingSelectionRanges,
    rangesToDaySlots,
    replaceDayInRanges,
} from "../lib/selection-utils.js";
import {
    formatShortDate,
    formatTimeHm,
    getLocalDayStartMs,
    parseDateKey,
} from "../lib/time-utils.js";
import { createMonthCalendar } from "./date-picker.js";
import { el, mountContent, showModal } from "./dom.js";
import { createIcon } from "./icons.js";

/**
 * 30分単位スライド選択タイムラインのコンテンツとクリーンアップ関数を生成する。
 * @param {{
 *   dayStartMs: number,
 *   initialSlots: boolean[],
 *   allowMultiple: boolean
 * }} options
 * @returns {{ content: HTMLElement, getSlots: () => boolean[], cleanup: () => void }}
 */
const createDayTimelineView = ({ dayStartMs, initialSlots, allowMultiple }) => {
    const slots = [...initialSlots];
    const slotEls = new Array(SLOTS_PER_DAY);
    const checksLayer = el("div", { className: "timeline-checks", "aria-hidden": "true" });

    const syncSlotVisuals = () => {
        for (let i = 0; i < SLOTS_PER_DAY; i += 1) {
            const cell = slotEls[i];
            if (!cell) {
                continue;
            }
            const active = Boolean(slots[i]);
            cell.setAttribute("aria-checked", active ? "true" : "false");
        }

        const selectionBlocks = [];
        let runStart = null;
        for (let i = 0; i <= SLOTS_PER_DAY; i += 1) {
            const active = i < SLOTS_PER_DAY && Boolean(slots[i]);
            if (active && runStart === null) {
                runStart = i;
            } else if (!active && runStart !== null) {
                const startIdx = runStart;
                const endIdx = i;
                const topPx = startIdx * 22 + 1;
                const bottomMargin = (endIdx - 1) % 2 === 1 ? 2 : 1;
                const heightPx = (endIdx - startIdx) * 22 - (1 + bottomMargin);
                selectionBlocks.push(
                    el(
                        "div",
                        {
                            className: "timeline-selection-block",
                            style: {
                                top: `${topPx}px`,
                                height: `${heightPx}px`,
                            },
                        },
                        createIcon("check", 16),
                    ),
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-icon-btn ina-icon-btn--sm timeline-block-delete",
                            "aria-label": `${formatTimeHm(dayStartMs + startIdx * SLOT_MS, dayStartMs)}〜${formatTimeHm(dayStartMs + endIdx * SLOT_MS, dayStartMs)} を消去`,
                            style: {
                                top: `${topPx + heightPx / 2}px`,
                            },
                            onPointerdown: (event) => {
                                event.stopPropagation();
                            },
                            onClick: (event) => {
                                event.stopPropagation();
                                for (let k = startIdx; k < endIdx; k += 1) {
                                    slots[k] = false;
                                }
                                syncSlotVisuals();
                            },
                        },
                        createIcon("trash", 15),
                    ),
                );
                runStart = null;
            }
        }
        mountContent(checksLayer, ...selectionBlocks);
    };

    const d = new Date(dayStartMs);
    const weekdayLabel = WEEKDAY_LABELS[d.getDay()] ?? "";
    const holidayName = getJapaneseHolidayByMs(dayStartMs);
    const isSundayOrHoliday = d.getDay() === 0 || holidayName !== null;

    const toolbar = el(
        "div",
        {
            className: `timeline-toolbar${isSundayOrHoliday ? " timeline-toolbar--holiday" : ""}`,
        },
        el("span", { className: "timeline-toolbar__weekday" }, weekdayLabel),
        el("span", { className: "timeline-toolbar__date" }, String(d.getDate())),
        holidayName ? el("span", { className: "timeline-toolbar__holiday" }, holidayName) : null,
    );

    const labelsEl = el("div", { className: "timeline-labels", "aria-hidden": "true" });
    const trackEl = el("div", { className: "timeline-track" });

    for (let hour = 0; hour < 24; hour += 1) {
        const hourStr = String(hour).padStart(2, "0");
        labelsEl.appendChild(
            el(
                "span",
                { className: "timeline-label" },
                hourStr,
                el("span", { className: "timeline-label__min" }, ":00"),
            ),
        );

        for (let half = 0; half < 2; half += 1) {
            const slotIdx = hour * 2 + half;
            const slotStart = dayStartMs + slotIdx * SLOT_MS;
            const slotEnd = slotStart + SLOT_MS;
            const slotEl = el("div", {
                className: "timeline-slot",
                role: "checkbox",
                tabIndex: -1,
                "data-slot-index": String(slotIdx),
                "aria-checked": slots[slotIdx] ? "true" : "false",
                "aria-label": `${formatTimeHm(slotStart, dayStartMs)}〜${formatTimeHm(slotEnd, dayStartMs)}`,
            });
            slotEls[slotIdx] = slotEl;
            trackEl.appendChild(slotEl);
        }
    }

    syncSlotVisuals();

    const getSlotIndexFromPoint = (_clientX, clientY) => {
        const rect = trackEl.getBoundingClientRect();
        const rawRatio = rect.height > 0 ? (clientY - rect.top) / rect.height : 0;
        const clampedRatio = Math.max(0, Math.min(0.999999, rawRatio));
        return Math.max(0, Math.min(SLOTS_PER_DAY - 1, Math.floor(clampedRatio * SLOTS_PER_DAY)));
    };

    let isPainting = false;
    let activePointerId = null;
    let paintValue = true;
    let lastIdx = 0;
    let singleAnchor = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let autoScrollRaf = 0;
    let autoScrollDelta = 0;

    const applyMoveToIndex = (idx) => {
        if (allowMultiple) {
            const from = Math.min(lastIdx, idx);
            const to = Math.max(lastIdx, idx);
            for (let i = from; i <= to; i += 1) {
                slots[i] = paintValue;
            }
        } else {
            slots.fill(false);
            const from = Math.min(singleAnchor, idx);
            const to = Math.max(singleAnchor, idx);
            for (let i = from; i <= to; i += 1) {
                slots[i] = true;
            }
        }
        lastIdx = idx;
        syncSlotVisuals();
    };

    const stopAutoScroll = () => {
        if (autoScrollRaf) {
            window.cancelAnimationFrame(autoScrollRaf);
            autoScrollRaf = 0;
        }
        autoScrollDelta = 0;
    };

    const stepAutoScroll = () => {
        if (!isPainting || autoScrollDelta === 0) {
            autoScrollRaf = 0;
            return;
        }
        const modalBody = trackEl.closest(".ina-modal-body");
        if (modalBody) {
            const prevTop = modalBody.scrollTop;
            modalBody.scrollTop += autoScrollDelta;
            if (modalBody.scrollTop !== prevTop) {
                const idx = getSlotIndexFromPoint(lastClientX, lastClientY);
                applyMoveToIndex(idx);
            }
        }
        autoScrollRaf = window.requestAnimationFrame(stepAutoScroll);
    };

    const updateAutoScroll = (clientY) => {
        const modalBody = trackEl.closest(".ina-modal-body");
        if (!modalBody) {
            stopAutoScroll();
            return;
        }
        const bodyRect = modalBody.getBoundingClientRect();
        if (clientY < bodyRect.top + 44) {
            autoScrollDelta = -8;
            if (!autoScrollRaf) {
                autoScrollRaf = window.requestAnimationFrame(stepAutoScroll);
            }
        } else if (clientY > bodyRect.bottom - 44) {
            autoScrollDelta = 8;
            if (!autoScrollRaf) {
                autoScrollRaf = window.requestAnimationFrame(stepAutoScroll);
            }
        } else {
            stopAutoScroll();
        }
    };

    trackEl.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "mouse" && event.button !== 0) {
            return;
        }
        event.preventDefault();
        if (trackEl.setPointerCapture) {
            try {
                trackEl.setPointerCapture(event.pointerId);
            } catch {
                // ignore
            }
        }
        const anchorIdx = getSlotIndexFromPoint(event.clientX, event.clientY);
        isPainting = true;
        activePointerId = event.pointerId;
        lastIdx = anchorIdx;
        lastClientX = event.clientX;
        lastClientY = event.clientY;

        if (allowMultiple) {
            paintValue = !slots[anchorIdx];
            slots[anchorIdx] = paintValue;
        } else {
            const wasSelected = Boolean(slots[anchorIdx]);
            singleAnchor = anchorIdx;
            slots.fill(false);
            slots[anchorIdx] = !wasSelected;
        }
        syncSlotVisuals();
    });

    trackEl.addEventListener("pointermove", (event) => {
        if (!isPainting || event.pointerId !== activePointerId) {
            return;
        }
        lastClientX = event.clientX;
        lastClientY = event.clientY;
        const idx = getSlotIndexFromPoint(event.clientX, event.clientY);
        if (idx !== lastIdx) {
            applyMoveToIndex(idx);
        }
        updateAutoScroll(event.clientY);
    });

    const endPainting = (event) => {
        if (!isPainting || event.pointerId !== activePointerId) {
            return;
        }
        isPainting = false;
        activePointerId = null;
        stopAutoScroll();
    };

    trackEl.addEventListener("pointerup", endPainting);
    trackEl.addEventListener("pointercancel", endPainting);

    const trackWrap = el("div", { className: "timeline-track-wrap" }, trackEl, checksLayer);
    const board = el("div", { className: "timeline-board" }, toolbar, labelsEl, trackWrap);

    return {
        content: board,
        getSlots: () => [...slots],
        cleanup: () => {
            isPainting = false;
            stopAutoScroll();
        },
    };
};

/**
 * 共通カレンダーと30分単位スライド選択タイムラインを組み合わせたスケジュール入力を生成する。
 * @param {{
 *   field: object,
 *   value: { ranges: Array<{id?: string, startMs: number, endMs: number}> },
 *   readOnly?: boolean,
 *   onChange: (nextValue: { ranges: Array<{id: string, startMs: number, endMs: number}> }) => void
 * }} options
 * @returns {HTMLElement}
 */
export const createScheduleCalendar = ({ field, value, readOnly = false, onChange }) => {
    const allowMultiple = field.allowMultiple !== false;
    const parsedMinMs = parseDateKey(field.minDate);
    const minMs = parsedMinMs !== null ? parsedMinMs : Number.NEGATIVE_INFINITY;
    const maxMs = parseDateKey(field.maxDate);

    let idCounter = 0;
    const nextId = () => `sel-${Date.now()}-${++idCounter}`;

    let ranges = mergeOverlappingSelectionRanges(
        (Array.isArray(value?.ranges) ? value.ranges : []).map((r) => ({
            id: typeof r?.id === "string" && r.id ? r.id : nextId(),
            startMs: Number(r.startMs),
            endMs: Number(r.endMs),
        })),
    );

    const emitChange = () => {
        onChange({ ranges: ranges.map((r) => ({ ...r })), none: false });
    };

    const root = el("div", { className: "stack-sm" });

    const openCalendarModal = () => {
        if (readOnly) {
            return;
        }
        let draftRanges = ranges.map((r) => ({ ...r }));
        let activeCleanup = null;

        const baseMs =
            draftRanges.length > 0
                ? Math.min(...draftRanges.map((r) => r.startMs))
                : parsedMinMs !== null
                    ? parsedMinMs
                    : getLocalDayStartMs(Date.now());
        const baseDate = new Date(baseMs);

        const calendarTitle = field.label || "日時を選択";
        const calendarSubtitle = allowMultiple
            ? "日付と時間帯を1つ以上選択してください"
            : "日付と時間帯を1つ選択してください";

        let closeModal = () => { };

        const buildCalendarFooter = () => [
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
                        ranges = mergeOverlappingSelectionRanges(draftRanges);
                        emitChange();
                        renderSummary();
                        closeModal();
                    },
                },
                "決定",
            ),
        ];

        const showCalendarView = () => {
            activeCleanup?.();
            activeCleanup = null;
            calendar.render();
            closeModal.update({
                title: calendarTitle,
                subtitle: calendarSubtitle,
                wide: false,
                content: calendar.element,
                footer: buildCalendarFooter(),
            });
        };

        const showTimelineView = (dayStartMs) => {
            activeCleanup?.();
            const timelineView = createDayTimelineView({
                dayStartMs,
                initialSlots: rangesToDaySlots(draftRanges, dayStartMs),
                allowMultiple,
            });
            activeCleanup = timelineView.cleanup;

            closeModal.update({
                title: calendarTitle,
                subtitle: calendarSubtitle,
                wide: false,
                content: timelineView.content,
                footer: [
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-btn ina-btn--tonal",
                            onClick: () => showCalendarView(),
                        },
                        "戻る",
                    ),
                    el(
                        "button",
                        {
                            type: "button",
                            className: "ina-btn ina-btn--primary",
                            onClick: () => {
                                draftRanges = replaceDayInRanges(
                                    draftRanges,
                                    dayStartMs,
                                    timelineView.getSlots(),
                                    allowMultiple,
                                    nextId,
                                );
                                showCalendarView();
                            },
                        },
                        "決定",
                    ),
                ],
            });
        };

        const calendar = createMonthCalendar({
            initialYear: baseDate.getFullYear(),
            initialMonth: baseDate.getMonth(),
            minMs,
            maxMs,
            readOnly: false,
            isDaySelected: (_key, dayMs) => hasSelectionOnDay(draftRanges, dayMs),
            onSelectDay: (_key, dayMs) => {
                showTimelineView(dayMs);
            },
        });

        closeModal = showModal({
            title: calendarTitle,
            subtitle: calendarSubtitle,
            content: calendar.element,
            footer: buildCalendarFooter(),
            onClose: () => {
                activeCleanup?.();
                activeCleanup = null;
            },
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
                onClick: readOnly ? undefined : openCalendarModal,
            },
            createIcon("calendar", 17),
            el("span", {}, "日付を選択"),
        );

        const statusText =
            ranges.length > 0
                ? `${ranges.length}個選択されました`
                : "まだ日時が選択されていません";

        mountContent(
            root,
            triggerBtn,
            el("p", { className: "muted-text", style: { margin: "0" } }, statusText),
        );
    };

    renderSummary();
    return root;
};
