import { getLocalDayEndMs, getLocalDayStartMs, snapToQuarterHour, snapToSixHours } from "./time-utils.js";

export const MAX_ZOOM_SCALE_X = 5;

const clampUnit = (t) => {
    if (t <= 0) {
        return 0;
    }
    if (t >= 1) {
        return 1;
    }
    return t;
};

/**
 * ズーム進行度（0〜1）から横幅拡大倍率（1倍〜5倍）を算出する。
 * @param {number} zoomProgress
 * @returns {number}
 */
export const computeZoomScaleX = (zoomProgress) => {
    return 1 + (MAX_ZOOM_SCALE_X - 1) * clampUnit(zoomProgress);
};

/**
 * EaseOutQuad イージング関数（0〜1の進行度を受け取り減速カーブ値を返す）。
 * @param {number} t
 * @returns {number}
 */
export const easeOutQuad = (t) => {
    const clamped = clampUnit(t);
    return 1 - (1 - clamped) * (1 - clamped);
};

/**
 * EaseInOutQuad イージング関数（0〜1の進行度を受け取り加減速カーブ値を返す）。
 * @param {number} t
 * @returns {number}
 */
export const easeInOutQuad = (t) => {
    const clamped = clampUnit(t);
    if (clamped < 0.5) {
        return 2 * clamped * clamped;
    }
    return 1 - (-2 * clamped + 2) ** 2 / 2;
};

/**
 * ドラッグ中にスナップを行わず、操作中の選択区間（anchorRangeId）のみへ連続的な時刻差分を適用し、範囲上限・下限でクランプする。
 * @param {Array<{id: string, startMs: number, endMs: number}>} initialRanges
 * @param {string} anchorRangeId
 * @param {"start" | "end"} side
 * @param {number} deltaMs
 * @param {number} minMs
 * @param {number} [maxMs]
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const applyContinuousDeltaToRanges = (
    initialRanges,
    anchorRangeId,
    side,
    deltaMs,
    minMs,
    maxMs = Number.POSITIVE_INFINITY,
) => {
    const result = [];
    for (const range of initialRanges) {
        if (range.id !== anchorRangeId) {
            result.push({ ...range });
            continue;
        }
        if (side === "start") {
            const nextStart = Math.max(range.startMs + deltaMs, minMs);
            if (nextStart < range.endMs) {
                result.push({ id: range.id, startMs: nextStart, endMs: range.endMs });
            }
        } else {
            const nextEnd = Math.min(range.endMs + deltaMs, maxMs);
            if (nextEnd > range.startMs) {
                result.push({ id: range.id, startMs: range.startMs, endMs: nextEnd });
            }
        }
    }
    return result;
};

/**
 * 指を離した時点の基準区間とズーム状態に基づき、操作中の選択区間のみをスナップ計算する。
 * @param {Array<{id: string, startMs: number, endMs: number}>} initialRanges
 * @param {string} anchorRangeId
 * @param {"start" | "end"} side
 * @param {number} rawTargetMs
 * @param {boolean} isZoomed
 * @param {number} minMs
 * @param {number} [maxMs]
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const computeSnappedRanges = (
    initialRanges,
    anchorRangeId,
    side,
    rawTargetMs,
    isZoomed,
    minMs,
    maxMs = Number.POSITIVE_INFINITY,
) => {
    const anchor = initialRanges.find((range) => range.id === anchorRangeId);
    if (!anchor) {
        return [...initialRanges];
    }

    let snappedTargetMs = isZoomed
        ? snapToQuarterHour(rawTargetMs)
        : snapToSixHours(rawTargetMs);

    if (side === "start") {
        snappedTargetMs = Math.max(minMs, snapToQuarterHour(snappedTargetMs));
        if (snappedTargetMs > anchor.endMs) {
            snappedTargetMs = anchor.endMs;
        }
    } else {
        snappedTargetMs = Math.min(maxMs, snapToQuarterHour(snappedTargetMs));
        if (snappedTargetMs < anchor.startMs) {
            snappedTargetMs = anchor.startMs;
        }
    }

    const result = [];
    for (const range of initialRanges) {
        if (range.id !== anchorRangeId) {
            result.push({ ...range });
            continue;
        }
        if (side === "start") {
            if (snappedTargetMs < range.endMs) {
                result.push({ id: range.id, startMs: snappedTargetMs, endMs: range.endMs });
            }
        } else {
            if (snappedTargetMs > range.startMs) {
                result.push({ id: range.id, startMs: range.startMs, endMs: snappedTargetMs });
            }
        }
    }
    return result;
};

/**
 * 2つの選択区間配列間を進行度（0〜1）で線形補間する。
 * @param {Array<{id: string, startMs: number, endMs: number}>} fromRanges
 * @param {Array<{id: string, startMs: number, endMs: number}>} toRanges
 * @param {number} progress
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const interpolateRanges = (fromRanges, toRanges, progress) => {
    const t = clampUnit(progress);
    const fromById = new Map();
    for (const item of fromRanges) {
        fromById.set(item.id, item);
    }

    return toRanges.map((toRange) => {
        const fromRange = fromById.get(toRange.id);
        if (!fromRange) {
            return { ...toRange };
        }
        return {
            id: toRange.id,
            startMs: fromRange.startMs + (toRange.startMs - fromRange.startMs) * t,
            endMs: fromRange.endMs + (toRange.endMs - fromRange.endMs) * t,
        };
    });
};

/**
 * 重複または連続して隣接する選択区間を1つの区間へ結合し、開始時刻順で返す。
 * @param {Array<{id: string, startMs: number, endMs: number}>} ranges
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const mergeOverlappingSelectionRanges = (ranges) => {
    const valid = ranges
        .filter((range) => range.endMs > range.startMs)
        .map((range) => ({ ...range }))
        .sort((left, right) => left.startMs - right.startMs || left.endMs - right.endMs);

    const merged = [];
    for (const item of valid) {
        const previous = merged[merged.length - 1];
        if (previous && item.startMs <= previous.endMs) {
            previous.endMs = Math.max(previous.endMs, item.endMs);
        } else {
            merged.push(item);
        }
    }
    return merged;
};

/**
 * 指定日を選択区間リストへ追加（隣接・重複は結合）または解除（区間内なら切り抜き分割）する。
 * @param {Array<{id: string, startMs: number, endMs: number}>} ranges
 * @param {number} dayStartMs
 * @param {number} dayEndMs
 * @param {{id: string, startMs: number, endMs: number}} newRange
 * @param {() => string} createSplitId
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const toggleDayInSelectionRanges = (ranges, dayStartMs, dayEndMs, newRange, createSplitId) => {
    const hasOverlap = ranges.some((range) => range.startMs < dayEndMs && range.endMs > dayStartMs);
    if (!hasOverlap) {
        return mergeOverlappingSelectionRanges([...ranges, newRange]);
    }

    const trimmed = [];
    for (const range of ranges) {
        if (range.endMs <= dayStartMs || range.startMs >= dayEndMs) {
            trimmed.push(range);
            continue;
        }
        if (range.startMs < dayStartMs) {
            trimmed.push({
                id: range.id,
                startMs: range.startMs,
                endMs: dayStartMs,
            });
        }
        if (range.endMs > dayEndMs) {
            trimmed.push({
                id: range.startMs < dayStartMs ? createSplitId() : range.id,
                startMs: dayEndMs,
                endMs: range.endMs,
            });
        }
    }
    return mergeOverlappingSelectionRanges(trimmed);
};

/**
 * 複数区間がカバーするユニークな日付数を数える。
 * @param {Array<{id?: string, startMs: number, endMs: number}>} ranges
 * @returns {number}
 */
export const countUniqueSelectedDays = (ranges) => {
    const days = new Set();
    for (const range of ranges) {
        if (range.endMs <= range.startMs) {
            continue;
        }
        let cursor = getLocalDayStartMs(range.startMs);
        const lastDayStart = getLocalDayStartMs(range.endMs - 1);
        while (cursor <= lastDayStart) {
            days.add(cursor);
            cursor = getLocalDayEndMs(cursor);
        }
    }
    return days.size;
};

/**
 * ビューポート座標を横幅拡大前のキャンバス座標系へ逆変換する。
 * @param {number} clientX
 * @param {number} clientY
 * @param {number} canvasLeft0
 * @param {number} translateX
 * @param {number} scaleX
 * @returns {{x: number, y: number}}
 */
export const viewportToUnscaledPoint = (clientX, clientY, canvasLeft0, translateX, scaleX) => {
    const safeScaleX = scaleX > 0 ? scaleX : 1;
    return {
        x: canvasLeft0 + (clientX - canvasLeft0 - translateX) / safeScaleX,
        y: clientY,
    };
};

/**
 * 横方向の拡大起点を固定したまま倍率と追加パン量に応じた水平移動量を算出する。
 * @param {number} originLocalX
 * @param {number} scaleX
 * @param {number} panX
 * @returns {number}
 */
export const computeZoomOriginTranslateX = (originLocalX, scaleX, panX) => {
    return originLocalX * (1 - scaleX) + panX;
};

export const SLOT_MS = 30 * 60 * 1000;
export const SLOTS_PER_DAY = 48;

/**
 * 指定日の選択区間配列を48個の30分スロット（00:00〜24:00）の真偽値配列へ変換する。
 * @param {Array<{id?: string, startMs: number, endMs: number}>} ranges
 * @param {number} dayStartMs
 * @returns {boolean[]}
 */
export const rangesToDaySlots = (ranges, dayStartMs) => {
    const safeRanges = Array.isArray(ranges) ? ranges : [];
    const slots = new Array(SLOTS_PER_DAY).fill(false);
    for (let i = 0; i < SLOTS_PER_DAY; i += 1) {
        const slotStart = dayStartMs + i * SLOT_MS;
        const slotEnd = slotStart + SLOT_MS;
        slots[i] = safeRanges.some((r) => r.startMs < slotEnd && r.endMs > slotStart);
    }
    return slots;
};

/**
 * 48個の30分スロット配列から連続区間配列を生成する。
 * @param {boolean[]} slots
 * @param {number} dayStartMs
 * @param {() => string} [createId]
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const daySlotsToRanges = (
    slots,
    dayStartMs,
    createId = () => `sel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
) => {
    const ranges = [];
    let runStart = null;
    for (let i = 0; i <= SLOTS_PER_DAY; i += 1) {
        const active = i < SLOTS_PER_DAY && Boolean(slots[i]);
        if (active && runStart === null) {
            runStart = i;
        } else if (!active && runStart !== null) {
            ranges.push({
                id: createId(),
                startMs: dayStartMs + runStart * SLOT_MS,
                endMs: dayStartMs + i * SLOT_MS,
            });
            runStart = null;
        }
    }
    return ranges;
};

/**
 * 指定日の30分スロット選択結果で既存区間配列を更新する。
 * @param {Array<{id: string, startMs: number, endMs: number}>} ranges
 * @param {number} dayStartMs
 * @param {boolean[]} slots
 * @param {boolean} allowMultiple
 * @param {() => string} [createId]
 * @returns {Array<{id: string, startMs: number, endMs: number}>}
 */
export const replaceDayInRanges = (
    ranges,
    dayStartMs,
    slots,
    allowMultiple,
    createId = () => `sel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
) => {
    const dayEndMs = dayStartMs + SLOTS_PER_DAY * SLOT_MS;
    const dayRanges = daySlotsToRanges(slots, dayStartMs, createId);

    if (!allowMultiple) {
        return dayRanges.length > 0 ? [dayRanges[0]] : [];
    }

    const preserved = [];
    for (const range of Array.isArray(ranges) ? ranges : []) {
        if (range.endMs <= dayStartMs || range.startMs >= dayEndMs) {
            preserved.push(range);
            continue;
        }
        if (range.startMs < dayStartMs) {
            preserved.push({
                id: range.id,
                startMs: range.startMs,
                endMs: dayStartMs,
            });
        }
        if (range.endMs > dayEndMs) {
            preserved.push({
                id: range.startMs < dayStartMs ? createId() : range.id,
                startMs: dayEndMs,
                endMs: range.endMs,
            });
        }
    }

    return mergeOverlappingSelectionRanges([...preserved, ...dayRanges]);
};

/**
 * 指定日に1つでも選択区間が重なっているかを返す。
 * @param {Array<{startMs: number, endMs: number}>} ranges
 * @param {number} dayStartMs
 * @returns {boolean}
 */
export const hasSelectionOnDay = (ranges, dayStartMs) => {
    const dayEndMs = dayStartMs + SLOTS_PER_DAY * SLOT_MS;
    return (Array.isArray(ranges) ? ranges : []).some(
        (range) => range.startMs < dayEndMs && range.endMs > dayStartMs,
    );
};
