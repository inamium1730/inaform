import { DAY_MS, WEEKDAY_LABELS } from "../constants.js";
import { getJapaneseHolidayByMs } from "../lib/japanese-holidays.js";
import {
    applyContinuousDeltaToRanges,
    computeSnappedRanges,
    computeZoomOriginTranslateX,
    computeZoomScaleX,
    easeInOutQuad,
    easeOutQuad,
    interpolateRanges,
    mergeOverlappingSelectionRanges,
    toggleDayInSelectionRanges,
    viewportToUnscaledPoint,
} from "../lib/selection-utils.js";
import {
    formatMonthHeading,
    formatTimeHm,
    getLocalDayEndMs,
    getLocalDayStartMs,
    getMonthGridDays,
    parseDateKey,
} from "../lib/time-utils.js";
import { el, mountContent, showModal } from "./dom.js";
import { createIcon } from "./icons.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const createSnapRulerElement = (zoomProgress) => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 96 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.style.width = "100%";
    svg.style.height = "100%";
    svg.style.color = "var(--ina-on-primary-muted)";

    for (let hour = 1; hour <= 23; hour += 1) {
        const line = document.createElementNS(SVG_NS, "line");
        const isMajor = hour % 6 === 0;
        line.setAttribute("x1", String(hour * 4));
        line.setAttribute("y1", "0");
        line.setAttribute("x2", String(hour * 4));
        line.setAttribute("y2", "100");
        line.setAttribute("stroke", "currentColor");
        line.setAttribute("stroke-opacity", isMajor ? "0.42" : "0.18");
        line.setAttribute("stroke-width", isMajor ? "0.6" : "0.35");
        line.setAttribute("vector-effect", "non-scaling-stroke");
        svg.appendChild(line);
    }

    const labels = el(
        "div",
        { className: "schedule-ruler__labels" },
        ...[0, 6, 12, 18, 24].map((h) => el("span", {}, String(h))),
    );

    return el(
        "div",
        {
            className: "schedule-ruler",
            "aria-hidden": "true",
            style: { opacity: String(zoomProgress) },
        },
        svg,
        labels,
    );
};

const collectDayCells = (root) => {
    const nodes = root.querySelectorAll("[data-day-ms]");
    const list = [];
    for (const node of nodes) {
        if (!(node instanceof HTMLElement)) {
            continue;
        }
        const dayMs = Number(node.dataset.dayMs);
        if (!Number.isFinite(dayMs)) {
            continue;
        }
        const rect = node.getBoundingClientRect();
        list.push({
            dayMs,
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
            width: rect.width,
        });
    }
    return list;
};

const findTargetCell = (cells, ux, uy, scrollDeltaY) => {
    const valid = cells.filter((c) => c.width > 0);
    if (valid.length === 0) {
        return null;
    }
    for (const cell of valid) {
        const top = cell.top - scrollDeltaY;
        const bottom = cell.bottom - scrollDeltaY;
        if (ux >= cell.left && ux <= cell.right && uy >= top && uy <= bottom) {
            return cell;
        }
    }

    let closestRowY = 0;
    let minV = Number.POSITIVE_INFINITY;
    for (const cell of valid) {
        const cy = (cell.top + cell.bottom) / 2 - scrollDeltaY;
        const dist = Math.abs(uy - cy);
        if (dist < minV) {
            minV = dist;
            closestRowY = cy;
        }
    }

    const rowCells = valid
        .filter((cell) => Math.abs((cell.top + cell.bottom) / 2 - scrollDeltaY - closestRowY) <= 14)
        .sort((a, b) => a.left - b.left);

    if (rowCells.length === 0) {
        return null;
    }
    for (const cell of rowCells) {
        if (ux >= cell.left && ux <= cell.right) {
            return cell;
        }
    }

    let nearest = rowCells[0];
    let minH = Number.POSITIVE_INFINITY;
    for (const cell of rowCells) {
        const dist = ux < cell.left ? cell.left - ux : ux - cell.right;
        if (dist < minH) {
            minH = dist;
            nearest = cell;
        }
    }
    return nearest;
};

/**
 * ポップアップ内で表示するグループ構成のスケジュール範囲選択カレンダーを生成する。
 * 現在の日付時刻以前も選択可能（minDate 指定時のみその日付で制限）。
 */
const createScheduleCalendarBody = ({ field, initialRanges, readOnly = false, onUpdate }) => {
    const nowMs = Date.now();
    const todayStartMs = getLocalDayStartMs(nowMs);
    const parsedMinDate = parseDateKey(field.minDate);
    const parsedMaxDate = parseDateKey(field.maxDate);
    const minDayStartMs = parsedMinDate !== null ? parsedMinDate : Number.NEGATIVE_INFINITY;
    const minSelectableMs = parsedMinDate !== null ? parsedMinDate : Number.NEGATIVE_INFINITY;
    const maxSelectableMs =
        parsedMaxDate !== null ? getLocalDayEndMs(parsedMaxDate) : Number.POSITIVE_INFINITY;
    const allowMultiple = field.allowMultiple !== false;

    let nextIdCounter = 0;
    const createRangeId = () => {
        nextIdCounter += 1;
        return `rng-${nextIdCounter}`;
    };

    let ranges = Array.isArray(initialRanges)
        ? mergeOverlappingSelectionRanges(
              initialRanges
                  .filter((r) => typeof r?.startMs === "number" && typeof r?.endMs === "number" && r.endMs > r.startMs)
                  .map((r) => ({ id: createRangeId(), startMs: r.startMs, endMs: r.endMs })),
          )
        : [];

    // 基準月（既存の先頭選択月、または期間開始日、または今月）
    const anchorMs =
        ranges[0]?.startMs ?? (parsedMinDate !== null ? parsedMinDate : todayStartMs);
    const baseDate = new Date(anchorMs);
    const baseYear = baseDate.getFullYear();
    const baseMonth = baseDate.getMonth();

    let startOffset = 0;
    let endOffset = 2;
    if (parsedMaxDate !== null) {
        const endDate = new Date(parsedMaxDate);
        const diffMonths =
            (endDate.getFullYear() - baseYear) * 12 + (endDate.getMonth() - baseMonth);
        endOffset = Math.max(0, Math.min(11, diffMonths));
    }

    let zoomState = {
        isDragging: false,
        zoomProgress: 0,
        translateX: 0,
        focusDayMs: null,
        snappedRanges: [],
    };

    let dragSession = null;
    let holdZoomTimer = null;
    let zoomInRaf = null;
    let panRaf = null;
    let releaseRaf = null;
    let dragMoveRaf = null;
    let longPressTimer = null;
    let longPressOrigin = null;
    let suppressedClickUntil = 0;

    const root = el("div", { className: "stack-sm" });
    const canvasWrap = el("div", { className: "schedule-canvas-wrap" });
    const canvasEl = el("div", { className: "schedule-canvas" });

    const emitChange = () => {
        onUpdate(ranges.map((r) => ({ startMs: r.startMs, endMs: r.endMs })));
    };

    const cancelAllRafs = () => {
        if (zoomInRaf !== null) {
            window.cancelAnimationFrame(zoomInRaf);
            zoomInRaf = null;
        }
        if (panRaf !== null) {
            window.cancelAnimationFrame(panRaf);
            panRaf = null;
        }
        if (releaseRaf !== null) {
            window.cancelAnimationFrame(releaseRaf);
            releaseRaf = null;
        }
        if (dragMoveRaf !== null) {
            window.cancelAnimationFrame(dragMoveRaf);
            dragMoveRaf = null;
        }
    };

    const clearHoldZoomTimer = () => {
        if (holdZoomTimer !== null) {
            window.clearTimeout(holdZoomTimer);
            holdZoomTimer = null;
        }
    };

    const clearLongPress = () => {
        if (longPressTimer !== null) {
            window.clearTimeout(longPressTimer);
            longPressTimer = null;
        }
        longPressOrigin = null;
    };

    const buildDayRange = (dayStartMs) => {
        const dayEnd = Math.min(getLocalDayEndMs(dayStartMs), maxSelectableMs);
        const startMs = Math.max(dayStartMs, minSelectableMs);
        return { id: createRangeId(), startMs: startMs < dayEnd ? startMs : dayStartMs, endMs: dayEnd };
    };

    const selectSingleDay = (dayStartMs) => {
        if (readOnly) {
            return;
        }
        ranges = [buildDayRange(dayStartMs)];
        emitChange();
        renderCalendar();
    };

    const toggleDay = (dayStartMs) => {
        if (readOnly) {
            return;
        }
        if (!allowMultiple) {
            const dayEnd = getLocalDayEndMs(dayStartMs);
            const already = ranges.some((r) => r.startMs < dayEnd && r.endMs > dayStartMs);
            ranges = already ? [] : [buildDayRange(dayStartMs)];
        } else {
            const dayEnd = getLocalDayEndMs(dayStartMs);
            ranges = toggleDayInSelectionRanges(
                ranges,
                dayStartMs,
                dayEnd,
                buildDayRange(dayStartMs),
                createRangeId,
            );
        }
        emitChange();
        renderCalendar();
    };

    const applyCanvasTransform = () => {
        const scaleX = computeZoomScaleX(zoomState.zoomProgress);
        if (zoomState.zoomProgress > 0 || zoomState.translateX !== 0) {
            canvasEl.style.width = `${scaleX * 100}%`;
            canvasEl.style.transform = `translate3d(${zoomState.translateX}px, 0, 0)`;
            canvasEl.style.willChange = zoomState.isDragging ? "transform" : "";
        } else {
            canvasEl.style.width = "";
            canvasEl.style.transform = "";
            canvasEl.style.willChange = "";
        }
    };

    const syncDragView = (drag) => {
        const scrollContainer = root.closest(".ina-modal-body");
        const scrollTop = scrollContainer ? scrollContainer.scrollTop : window.scrollY;
        const scrollDeltaY = scrollTop - drag.initialScrollY;
        const scaleX = computeZoomScaleX(drag.zoomProgress);
        const unscaled = viewportToUnscaledPoint(
            drag.clientX + drag.grabOffsetPx,
            drag.clientY,
            drag.canvasLeft0,
            drag.translateX,
            scaleX,
        );

        const cell =
            drag.isZoomed && drag.zoomLockedDayMs !== null
                ? drag.dayCells.find((item) => item.dayMs === drag.zoomLockedDayMs) ?? null
                : findTargetCell(drag.dayCells, unscaled.x, unscaled.y, scrollDeltaY);

        if (cell) {
            const maxRatio = drag.isZoomed ? 1 : 0.9999;
            const ratio = Math.min(maxRatio, Math.max(0, (unscaled.x - cell.left) / cell.width));
            const dayEnd = getLocalDayEndMs(cell.dayMs);
            let rawTargetMs = cell.dayMs + ratio * (dayEnd - cell.dayMs);
            if (drag.side === "start") {
                rawTargetMs = Math.max(rawTargetMs, minSelectableMs);
            } else {
                rawTargetMs = Math.min(rawTargetMs, maxSelectableMs);
            }
            drag.lastRawTargetMs = rawTargetMs;
            drag.lastFocusDayMs = cell.dayMs;
        }

        const deltaMs = drag.lastRawTargetMs - drag.anchorInitialMs;
        ranges = mergeOverlappingSelectionRanges(
            applyContinuousDeltaToRanges(
                drag.initialRanges,
                drag.anchorRangeId,
                drag.side,
                deltaMs,
                minSelectableMs,
                maxSelectableMs,
            ),
        );

        const snappedRanges = computeSnappedRanges(
            drag.initialRanges,
            drag.anchorRangeId,
            drag.side,
            drag.lastRawTargetMs,
            drag.isZoomed,
            minSelectableMs,
            maxSelectableMs,
        );

        zoomState = {
            isDragging: true,
            zoomProgress: drag.zoomProgress,
            translateX: drag.translateX,
            focusDayMs: drag.lastFocusDayMs,
            snappedRanges,
        };
        renderCalendar();
    };

    const startPanLoop = () => {
        if (panRaf !== null) {
            return;
        }
        let prevTime = performance.now();

        const step = (now) => {
            const drag = dragSession;
            if (!drag || !drag.isZoomed) {
                panRaf = null;
                return;
            }
            const dtSec = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
            prevTime = now;

            const viewportCenterX = window.innerWidth / 2;
            const isNearEdge = drag.clientX < 40 || drag.clientX > window.innerWidth - 40;
            if (drag.hasMovedAfterZoom || isNearEdge) {
                const dxFromCenter = drag.clientX - viewportCenterX;
                const deadzone = window.innerWidth * 0.12;
                if (Math.abs(dxFromCenter) > deadzone) {
                    const excess = Math.abs(dxFromCenter) - deadzone;
                    const maxExcess = Math.max(1, viewportCenterX - deadzone);
                    const speed = 1400 * Math.min(1.5, excess / maxExcess);
                    const scaleX = computeZoomScaleX(drag.zoomProgress);
                    const nextPanX = drag.panX - Math.sign(dxFromCenter) * speed * dtSec;
                    const rawTx = drag.originLocalX * (1 - scaleX) + nextPanX;
                    const lockedCell =
                        drag.zoomLockedDayMs !== null
                            ? drag.dayCells.find((item) => item.dayMs === drag.zoomLockedDayMs)
                            : undefined;
                    const minTx = lockedCell
                        ? viewportCenterX -
                          drag.canvasLeft0 -
                          (lockedCell.right - drag.canvasLeft0) * scaleX
                        : viewportCenterX - drag.canvasLeft0 - drag.canvasWidth0 * scaleX;
                    const maxTx = lockedCell
                        ? viewportCenterX -
                          drag.canvasLeft0 -
                          (lockedCell.left - drag.canvasLeft0) * scaleX
                        : viewportCenterX - drag.canvasLeft0;
                    const clampedTx = Math.min(maxTx, Math.max(minTx, rawTx));
                    drag.panX = clampedTx - drag.originLocalX * (1 - scaleX);
                    drag.translateX = computeZoomOriginTranslateX(drag.originLocalX, scaleX, drag.panX);
                    syncDragView(drag);
                }
            }
            panRaf = window.requestAnimationFrame(step);
        };

        panRaf = window.requestAnimationFrame(step);
    };

    const triggerZoomIn = () => {
        const drag = dragSession;
        if (!drag || drag.isZoomed) {
            return;
        }
        const scaleX = computeZoomScaleX(drag.zoomProgress);
        const unscaled = viewportToUnscaledPoint(
            drag.clientX + drag.grabOffsetPx,
            drag.clientY,
            drag.canvasLeft0,
            drag.translateX,
            scaleX,
        );
        drag.originLocalX = unscaled.x - drag.canvasLeft0;
        drag.isZoomed = true;
        drag.zoomLockedDayMs = drag.lastFocusDayMs;
        drag.hasMovedAfterZoom = false;
        drag.zoomTriggerClientX = drag.clientX;
        drag.zoomTriggerClientY = drag.clientY;

        const startTime = performance.now();
        const durationMs = 260;

        const animateZoom = (now) => {
            const active = dragSession;
            if (!active) {
                zoomInRaf = null;
                return;
            }
            const t = Math.min(1, (now - startTime) / durationMs);
            active.zoomProgress = easeOutQuad(t);
            const curScale = computeZoomScaleX(active.zoomProgress);
            active.translateX = computeZoomOriginTranslateX(active.originLocalX, curScale, active.panX);
            syncDragView(active);
            if (t < 1) {
                zoomInRaf = window.requestAnimationFrame(animateZoom);
            } else {
                zoomInRaf = null;
            }
        };

        zoomInRaf = window.requestAnimationFrame(animateZoom);
        startPanLoop();
    };

    const scheduleHoldZoom = () => {
        clearHoldZoomTimer();
        holdZoomTimer = window.setTimeout(() => {
            holdZoomTimer = null;
            triggerZoomIn();
        }, 450);
    };

    const startHandleDrag = (rangeId, side, clientX, clientY) => {
        if (readOnly) {
            return;
        }
        const anchor = ranges.find((r) => r.id === rangeId);
        if (!anchor) {
            return;
        }

        cancelAllRafs();
        clearHoldZoomTimer();

        const dayCells = collectDayCells(canvasEl);
        const rect = canvasEl.getBoundingClientRect();
        const canvasLeft0 = rect.left;
        const canvasWidth0 = rect.width > 0 ? rect.width : window.innerWidth;
        const scrollContainer = root.closest(".ina-modal-body");
        const initialScrollY = scrollContainer ? scrollContainer.scrollTop : window.scrollY;

        const anchorInitialMs = side === "start" ? anchor.startMs : anchor.endMs;
        const handleDayMs =
            side === "start"
                ? getLocalDayStartMs(anchorInitialMs)
                : getLocalDayStartMs(Math.max(anchor.startMs, anchorInitialMs - 1));

        let grabOffsetPx = 0;
        const handleCell = dayCells.find((c) => c.dayMs === handleDayMs);
        if (handleCell && handleCell.width > 0) {
            const ratio = (anchorInitialMs - handleDayMs) / DAY_MS;
            const handleScreenX = handleCell.left + ratio * handleCell.width;
            grabOffsetPx = Math.max(-14, Math.min(14, handleScreenX - clientX));
        }

        dragSession = {
            initialRanges: ranges.map((r) => ({ ...r })),
            anchorRangeId: rangeId,
            side,
            anchorInitialMs,
            dayCells,
            canvasLeft0,
            canvasWidth0,
            initialScrollY,
            grabOffsetPx,
            clientX,
            clientY,
            holdAnchorX: clientX,
            holdAnchorY: clientY,
            isZoomed: false,
            zoomProgress: 0,
            translateX: 0,
            originLocalX: 0,
            panX: 0,
            hasMovedAfterZoom: false,
            zoomTriggerClientX: clientX,
            zoomTriggerClientY: clientY,
            lastRawTargetMs: anchorInitialMs,
            lastFocusDayMs: handleDayMs,
            zoomLockedDayMs: null,
        };

        zoomState = {
            isDragging: true,
            zoomProgress: 0,
            translateX: 0,
            focusDayMs: handleDayMs,
            snappedRanges: ranges.map((r) => ({ ...r })),
        };
        scheduleHoldZoom();
        renderCalendar();
    };

    const handleGlobalPointerMove = (event) => {
        const drag = dragSession;
        if (!drag) {
            return;
        }
        event.preventDefault();
        drag.clientX = event.clientX;
        drag.clientY = event.clientY;

        if (!drag.isZoomed) {
            if (Math.hypot(event.clientX - drag.holdAnchorX, event.clientY - drag.holdAnchorY) > 6) {
                drag.holdAnchorX = event.clientX;
                drag.holdAnchorY = event.clientY;
                scheduleHoldZoom();
            }
        } else if (!drag.hasMovedAfterZoom) {
            if (Math.hypot(event.clientX - drag.zoomTriggerClientX, event.clientY - drag.zoomTriggerClientY) > 3) {
                drag.hasMovedAfterZoom = true;
            }
        }

        if (dragMoveRaf === null) {
            dragMoveRaf = window.requestAnimationFrame(() => {
                dragMoveRaf = null;
                if (dragSession) {
                    syncDragView(dragSession);
                }
            });
        }
    };

    const handleGlobalPointerUp = () => {
        const drag = dragSession;
        if (!drag) {
            return;
        }
        dragSession = null;
        clearHoldZoomTimer();
        cancelAllRafs();
        suppressedClickUntil = Date.now() + 250;

        const fromRanges = ranges.map((r) => ({ ...r }));
        const toRanges = computeSnappedRanges(
            drag.initialRanges,
            drag.anchorRangeId,
            drag.side,
            drag.lastRawTargetMs,
            drag.isZoomed,
            minSelectableMs,
            maxSelectableMs,
        );
        const mergedTo = mergeOverlappingSelectionRanges(toRanges);
        const fromZoom = drag.zoomProgress;
        const fromTx = drag.translateX;
        const startTime = performance.now();
        const durationMs = 220;

        const animateRelease = (now) => {
            const t = Math.min(1, (now - startTime) / durationMs);
            ranges = mergeOverlappingSelectionRanges(
                interpolateRanges(fromRanges, toRanges, easeInOutQuad(t)),
            );

            if (fromZoom > 0) {
                const zoomRemaining = 1 - easeOutQuad(t);
                zoomState = {
                    isDragging: false,
                    zoomProgress: fromZoom * zoomRemaining,
                    translateX: fromTx * zoomRemaining,
                    focusDayMs: null,
                    snappedRanges: mergedTo,
                };
            } else {
                zoomState = {
                    isDragging: false,
                    zoomProgress: 0,
                    translateX: 0,
                    focusDayMs: null,
                    snappedRanges: mergedTo,
                };
            }
            renderCalendar();

            if (t < 1) {
                releaseRaf = window.requestAnimationFrame(animateRelease);
            } else {
                releaseRaf = null;
                ranges = mergedTo;
                zoomState = {
                    isDragging: false,
                    zoomProgress: 0,
                    translateX: 0,
                    focusDayMs: null,
                    snappedRanges: [],
                };
                emitChange();
                renderCalendar();
            }
        };

        releaseRaf = window.requestAnimationFrame(animateRelease);
    };

    window.addEventListener("pointermove", handleGlobalPointerMove, { passive: false });
    window.addEventListener("pointerup", handleGlobalPointerUp);
    window.addEventListener("pointercancel", handleGlobalPointerUp);

    const renderCalendar = () => {
        applyCanvasTransform();

        const snappedById = new Map();
        for (const r of zoomState.snappedRanges) {
            snappedById.set(r.id, r);
        }

        const monthNodes = [];
        for (let offset = startOffset; offset <= endOffset; offset += 1) {
            const target = new Date(baseYear, baseMonth + offset, 1, 0, 0, 0, 0);
            const year = target.getFullYear();
            const monthIndex = target.getMonth();
            const days = getMonthGridDays(year, monthIndex);

            const dayNodes = days.map((dayStartMs, cellIndex) => {
                const dateObj = new Date(dayStartMs);
                const isCurrentMonth = dateObj.getMonth() === monthIndex;
                const cornerClass = [
                    cellIndex === 0 ? "ina-corner-tl" : "",
                    cellIndex === 6 ? "ina-corner-tr" : "",
                    cellIndex === days.length - 7 ? "ina-corner-bl" : "",
                    cellIndex === days.length - 1 ? "ina-corner-br" : "",
                ]
                    .filter(Boolean)
                    .join(" ");

                if (!isCurrentMonth) {
                    return el("div", {
                        className: `ina-group-item schedule-day-cell schedule-day-cell--disabled ${cornerClass}`,
                        "aria-hidden": "true",
                    });
                }

                const dayEndMs = dayStartMs + DAY_MS;
                const isDisabled =
                    dayStartMs < minDayStartMs ||
                    (parsedMaxDate !== null && dayStartMs > parsedMaxDate);
                const isToday = dayStartMs === todayStartMs;
                const holidayName = getJapaneseHolidayByMs(dayStartMs);
                const isHolidayOrSunday = dateObj.getDay() === 0 || holidayName !== null;

                const coveringRanges = ranges.filter(
                    (r) => r.startMs < dayEndMs && r.endMs > dayStartMs,
                );
                const startHandles = !readOnly
                    ? ranges.filter((r) => getLocalDayStartMs(r.startMs) === dayStartMs)
                    : [];
                const endHandles = !readOnly
                    ? ranges.filter(
                          (r) => getLocalDayStartMs(Math.max(r.startMs, r.endMs - 1)) === dayStartMs,
                      )
                    : [];

                const showRuler =
                    zoomState.zoomProgress > 0.01 && zoomState.focusDayMs === dayStartMs;

                const cellEl = el("div", {
                    className: [
                        "ina-group-item schedule-day-cell",
                        cornerClass,
                        isDisabled ? "schedule-day-cell--disabled" : "",
                    ]
                        .filter(Boolean)
                        .join(" "),
                    dataset: { dayMs: dayStartMs },
                });

                if (!isDisabled && !readOnly) {
                    let pointerType = "mouse";
                    cellEl.addEventListener("pointerdown", (event) => {
                        pointerType = event.pointerType;
                        if (event.ctrlKey || event.metaKey) {
                            event.preventDefault();
                            toggleDay(dayStartMs);
                            return;
                        }
                        if (ranges.length === 0 || allowMultiple) {
                            clearLongPress();
                            longPressOrigin = { x: event.clientX, y: event.clientY };
                            longPressTimer = window.setTimeout(() => {
                                longPressTimer = null;
                                longPressOrigin = null;
                                suppressedClickUntil = Date.now() + 450;
                                toggleDay(dayStartMs);
                            }, 350);
                        }
                    });
                    cellEl.addEventListener("pointermove", (event) => {
                        if (
                            longPressOrigin &&
                            Math.hypot(event.clientX - longPressOrigin.x, event.clientY - longPressOrigin.y) > 8
                        ) {
                            clearLongPress();
                        }
                    });
                    cellEl.addEventListener("pointerup", clearLongPress);
                    cellEl.addEventListener("pointercancel", clearLongPress);
                    cellEl.addEventListener("click", (event) => {
                        if (Date.now() < suppressedClickUntil) {
                            suppressedClickUntil = 0;
                            return;
                        }
                        if (event.ctrlKey || event.metaKey) {
                            return;
                        }
                        if (ranges.length > 0 && allowMultiple) {
                            toggleDay(dayStartMs);
                            return;
                        }
                        if (pointerType !== "touch" || ranges.length === 0 || !allowMultiple) {
                            if (allowMultiple) {
                                toggleDay(dayStartMs);
                            } else {
                                selectSingleDay(dayStartMs);
                            }
                        }
                    });
                }

                for (const range of coveringRanges) {
                    const cStart = Math.max(dayStartMs, range.startMs);
                    const cEnd = Math.min(dayEndMs, range.endMs);
                    const startPct = ((cStart - dayStartMs) / DAY_MS) * 100;
                    const widthPct = Math.max(0, ((cEnd - dayStartMs) / DAY_MS) * 100 - startPct);
                    const hasLeftCap = range.startMs >= dayStartMs;
                    const hasRightCap = range.endMs <= dayEndMs;
                    const isNextSameMonth =
                        dateObj.getDay() !== 6 && new Date(dayEndMs).getMonth() === monthIndex;
                    const bridgesRight = range.endMs > dayEndMs && isNextSameMonth;

                    cellEl.appendChild(
                        el("div", {
                            className: [
                                "schedule-range-bar",
                                hasLeftCap ? "schedule-range-bar--cap-left" : "",
                                hasRightCap ? "schedule-range-bar--cap-right" : "",
                            ]
                                .filter(Boolean)
                                .join(" "),
                            "aria-hidden": "true",
                            style: {
                                left: `${startPct}%`,
                                width: bridgesRight ? `calc(${widthPct}% + 3px)` : `${widthPct}%`,
                            },
                        }),
                    );
                }

                if (showRuler) {
                    cellEl.appendChild(createSnapRulerElement(zoomState.zoomProgress));
                }

                const dayLabel = el(
                    "span",
                    {
                        className: isToday ? "schedule-day-cell--today-num" : "",
                        style: {
                            fontSize: "12px",
                            fontWeight: "800",
                            fontVariantNumeric: "tabular-nums",
                            color: isToday
                                ? "var(--ina-on-secondary)"
                                : isHolidayOrSunday
                                  ? "var(--ina-error)"
                                  : "var(--ina-on-primary)",
                        },
                    },
                    String(dateObj.getDate()),
                );

                cellEl.appendChild(
                    el(
                        "div",
                        {
                            style: { position: "relative", zIndex: "6", display: "flex", alignItems: "center", gap: "4px" },
                        },
                        dayLabel,
                        holidayName
                            ? el(
                                  "span",
                                  {
                                      style: {
                                          fontSize: "9px",
                                          color: "var(--ina-error)",
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                          whiteSpace: "nowrap",
                                      },
                                  },
                                  holidayName,
                              )
                            : null,
                    ),
                );

                for (const range of startHandles) {
                    const leftPct = Math.min(100, Math.max(0, ((range.startMs - dayStartMs) / DAY_MS) * 100));
                    const snapped = snappedById.get(range.id);
                    const pillAlignStyle =
                        !zoomState.isZoomed && dateObj.getDay() === 0 && leftPct < 20
                            ? { left: "0", transform: "translateX(0)" }
                            : !zoomState.isZoomed && dateObj.getDay() === 6 && leftPct > 80
                              ? { left: "auto", right: "0", transform: "translateX(0)" }
                              : undefined;
                    const handleBtn = el(
                        "button",
                        {
                            type: "button",
                            className: "schedule-handle",
                            "aria-label": "開始時刻ハンドルをドラッグ",
                            style: { left: `${leftPct}%` },
                            onPointerDown: (event) => {
                                event.stopPropagation();
                                event.preventDefault();
                                startHandleDrag(range.id, "start", event.clientX, event.clientY);
                            },
                            onClick: (event) => event.stopPropagation(),
                        },
                        el("span", { className: "schedule-handle__bar schedule-handle__bar--start" }, el("span", { className: "schedule-handle__grip" })),
                        zoomState.isDragging && snapped
                            ? el(
                                  "span",
                                  { className: "schedule-handle__pill", style: pillAlignStyle },
                                  formatTimeHm(snapped.startMs, getLocalDayStartMs(snapped.startMs)),
                              )
                            : null,
                    );
                    cellEl.appendChild(handleBtn);
                }

                for (const range of endHandles) {
                    const leftPct = Math.min(100, Math.max(0, ((range.endMs - dayStartMs) / DAY_MS) * 100));
                    const snapped = snappedById.get(range.id);
                    const pillAlignStyle =
                        !zoomState.isZoomed && dateObj.getDay() === 0 && leftPct < 20
                            ? { left: "0", transform: "translateX(0)" }
                            : !zoomState.isZoomed && dateObj.getDay() === 6 && leftPct > 80
                              ? { left: "auto", right: "0", transform: "translateX(0)" }
                              : undefined;
                    const handleBtn = el(
                        "button",
                        {
                            type: "button",
                            className: "schedule-handle",
                            "aria-label": "終了時刻ハンドルをドラッグ",
                            style: { left: `${leftPct}%` },
                            onPointerDown: (event) => {
                                event.stopPropagation();
                                event.preventDefault();
                                startHandleDrag(range.id, "end", event.clientX, event.clientY);
                            },
                            onClick: (event) => event.stopPropagation(),
                        },
                        el("span", { className: "schedule-handle__bar schedule-handle__bar--end" }, el("span", { className: "schedule-handle__grip" })),
                        zoomState.isDragging && snapped
                            ? el(
                                  "span",
                                  { className: "schedule-handle__pill", style: pillAlignStyle },
                                  formatTimeHm(snapped.endMs, getLocalDayStartMs(snapped.endMs - 1)),
                              )
                            : null,
                    );
                    cellEl.appendChild(handleBtn);
                }

                return cellEl;
            });

            const weekdayHeader = el(
                "div",
                { className: "date-grid-header" },
                ...WEEKDAY_LABELS.map((w, idx) =>
                    el("div", { style: idx === 0 ? { color: "var(--ina-error)" } : undefined }, w),
                ),
            );

            monthNodes.push(
                el(
                    "div",
                    {},
                    el(
                        "div",
                        { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)", marginBottom: "6px" } },
                        formatMonthHeading(year, monthIndex),
                    ),
                    weekdayHeader,
                    el("div", { className: "ina-group ina-group--grid" }, ...dayNodes),
                ),
            );
        }

        mountContent(canvasEl, ...monthNodes);
    };

    canvasWrap.appendChild(canvasEl);

    const prevMonthsBtn =
        parsedMinDate === null
            ? el(
                  "button",
                  {
                      type: "button",
                      className: "ina-btn ina-btn--tonal ina-btn--sm",
                      style: { alignSelf: "center" },
                      onClick: () => {
                          startOffset -= 2;
                          renderCalendar();
                      },
                  },
                  "前の月を表示",
              )
            : null;

    const nextMonthsBtn =
        parsedMaxDate === null
            ? el(
                  "button",
                  {
                      type: "button",
                      className: "ina-btn ina-btn--tonal ina-btn--sm",
                      style: { alignSelf: "center" },
                      onClick: () => {
                          endOffset += 2;
                          renderCalendar();
                      },
                  },
                  "次の月を表示",
              )
            : null;

    mountContent(root, prevMonthsBtn, canvasWrap, nextMonthsBtn);
    renderCalendar();

    const observer = new MutationObserver(() => {
        if (!root.isConnected) {
            window.removeEventListener("pointermove", handleGlobalPointerMove);
            window.removeEventListener("pointerup", handleGlobalPointerUp);
            window.removeEventListener("pointercancel", handleGlobalPointerUp);
            cancelAllRafs();
            clearHoldZoomTimer();
            clearLongPress();
            observer.disconnect();
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return root;
};

/**
 * フォーム画面上に配置するスケジュール選択コントロール。
 * 「日付を選択」ボタンから別窓モーダルを開き、選択個数のステータスのみを表示する。
 * @param {{
 *   field: object,
 *   value: { ranges: Array<{startMs: number, endMs: number}> },
 *   readOnly?: boolean,
 *   onChange: (nextValue: { ranges: Array<{startMs: number, endMs: number}> }) => void
 * }} options
 * @returns {HTMLElement}
 */
export const createScheduleCalendar = ({ field, value, readOnly = false, onChange }) => {
    let ranges = Array.isArray(value?.ranges)
        ? mergeOverlappingSelectionRanges(
              value.ranges
                  .filter((r) => typeof r?.startMs === "number" && typeof r?.endMs === "number" && r.endMs > r.startMs)
                  .map((r, idx) => ({ id: `init-${idx}`, startMs: r.startMs, endMs: r.endMs })),
          )
        : [];

    const root = el("div", { className: "stack-sm" });

    const emitChange = () => {
        onChange({
            ranges: ranges.map((r) => ({ startMs: r.startMs, endMs: r.endMs })),
        });
    };

    const openCalendarModal = () => {
        if (readOnly) {
            return;
        }
        let draftRanges = ranges.map((r) => ({ startMs: r.startMs, endMs: r.endMs }));
        const calendarBody = createScheduleCalendarBody({
            field,
            initialRanges: draftRanges,
            readOnly,
            onUpdate: (nextRanges) => {
                draftRanges = nextRanges;
            },
        });

        const close = showModal({
            title: field.label || "スケジュールを選択",
            subtitle: "日付をタップして選択し、 左右のつまみを動かして時間を調整します。",
            content: calendarBody,
            footer: [
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-btn ina-btn--tonal",
                        onClick: () => close(),
                    },
                    "キャンセル",
                ),
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-btn ina-btn--primary",
                        onClick: () => {
                            ranges = draftRanges.map((r, idx) => ({
                                id: `sel-${idx}`,
                                startMs: r.startMs,
                                endMs: r.endMs,
                            }));
                            emitChange();
                            renderSummary();
                            close();
                        },
                    },
                    "決定",
                ),
            ],
        });
    };

    const renderSummary = () => {
        const triggerBtn = !readOnly
            ? el(
                  "button",
                  {
                      type: "button",
                      className: "ina-btn ina-btn--tonal",
                      style: { width: "100%" },
                      onClick: openCalendarModal,
                  },
                  createIcon("calendar", 17),
                  el("span", {}, "日付を選択"),
              )
            : null;

        const statusText =
            ranges.length > 0
                ? `${ranges.length}個選択されました`
                : "まだ日時が選択されていません";

        mountContent(
            root,
            triggerBtn,
            el("p", { className: "muted-text", style: { margin: "4px 0 0" } }, statusText),
        );
    };

    renderSummary();
    return root;
};
