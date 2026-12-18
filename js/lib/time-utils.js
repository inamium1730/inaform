import { DAY_MS, QUARTER_HOUR_MS, WEEKDAY_LABELS } from "../constants.js";

/**
 * ミリ秒タイムスタンプを最も近い15分単位境界へ丸める。
 * @param {number} ms
 * @returns {number}
 */
export const snapToQuarterHour = (ms) => {
    return Math.round(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
};

/**
 * ローカル日付の 00:00 基準で最も近い6時間単位境界（00:00 / 06:00 / 12:00 / 18:00 / 24:00）へ丸める。
 * @param {number} ms
 * @returns {number}
 */
export const snapToSixHours = (ms) => {
    const sixHoursMs = 6 * 60 * 60 * 1000;
    const dayStart = getLocalDayStartMs(ms);
    const offsetSteps = Math.round((ms - dayStart) / sixHoursMs);
    return dayStart + offsetSteps * sixHoursMs;
};

/**
 * ミリ秒タイムスタンプを15分単位境界へ切り上げる。
 * @param {number} ms
 * @returns {number}
 */
export const ceilToQuarterHour = (ms) => {
    return Math.ceil(ms / QUARTER_HOUR_MS) * QUARTER_HOUR_MS;
};

/**
 * 指定時刻が属するローカル日付の 00:00:00.000 を返す。
 * @param {number} ms
 * @returns {number}
 */
export const getLocalDayStartMs = (ms) => {
    const date = new Date(ms);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime();
};

/**
 * 指定時刻が属するローカル日付の翌日 00:00:00.000（24:00境界）を返す。
 * @param {number} ms
 * @returns {number}
 */
export const getLocalDayEndMs = (ms) => {
    const date = new Date(ms);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0).getTime();
};

/**
 * YYYY-MM-DD 形式の文字列をローカル 00:00:00.000 ミリ秒に変換する。無効な場合は null。
 * @param {string | null | undefined} dateKey
 * @returns {number | null}
 */
export const parseDateKey = (dateKey) => {
    if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        return null;
    }
    const [yearStr, monthStr, dayStr] = dateKey.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    const date = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null;
    }
    return date.getTime();
};

/**
 * ミリ秒タイムスタンプをローカル YYYY-MM-DD 形式へ整形する。
 * @param {number} ms
 * @returns {string}
 */
export const formatDateKey = (ms) => {
    const date = new Date(ms);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

/**
 * 指定年月のカレンダーグリッドに表示する日曜始まりの日付開始時刻一覧を返す。
 * @param {number} year
 * @param {number} monthIndex
 * @returns {number[]}
 */
export const getMonthGridDays = (year, monthIndex) => {
    const firstDay = new Date(year, monthIndex, 1, 0, 0, 0, 0);
    const lastDay = new Date(year, monthIndex + 1, 0, 0, 0, 0, 0);
    const startWeekday = firstDay.getDay();
    const totalDaysInMonth = lastDay.getDate();
    const totalCells = Math.ceil((startWeekday + totalDaysInMonth) / 7) * 7;

    const days = [];
    for (let index = 0; index < totalCells; index += 1) {
        const dayOffset = index - startWeekday;
        days.push(new Date(year, monthIndex, 1 + dayOffset, 0, 0, 0, 0).getTime());
    }
    return days;
};

/**
 * 月見出し表示（例: "2026年 12月"）を返す。
 * @param {number} year
 * @param {number} monthIndex
 * @returns {string}
 */
export const formatMonthHeading = (year, monthIndex) => {
    return `${year}年 ${monthIndex + 1}月`;
};

/**
 * 短い日付曜日表記（例: "12/14(月)"）を返す。
 * @param {number} ms
 * @returns {string}
 */
export const formatShortDate = (ms) => {
    const date = new Date(ms);
    const weekdayLabel = WEEKDAY_LABELS[date.getDay()] ?? "";
    return `${date.getMonth() + 1}月 ${date.getDate()}日 ${weekdayLabel}曜日`;
};

/**
 * YYYY-MM-DD 形式を短い日付曜日表記へ整形する。
 * @param {string} dateKey
 * @returns {string}
 */
export const formatDateKeyShort = (dateKey) => {
    const ms = parseDateKey(dateKey);
    return ms === null ? dateKey : formatShortDate(ms);
};

/**
 * 15分刻みの時刻文字列（翌日境界は "24:00"）を返す。
 * @param {number} ms
 * @param {number} [referenceDayStartMs]
 * @returns {string}
 */
export const formatTimeHm = (ms, referenceDayStartMs) => {
    if (referenceDayStartMs !== undefined && ms === referenceDayStartMs + DAY_MS) {
        return "24:00";
    }
    const date = new Date(ms);
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
};

/**
 * 日時範囲を人が読みやすい形式へ整形する。
 * @param {number} startMs
 * @param {number} endMs
 * @returns {string}
 */
export const formatDateTimeRange = (startMs, endMs) => {
    const startDay = getLocalDayStartMs(startMs);
    const isSingleDay = endMs <= startDay + DAY_MS;
    if (isSingleDay) {
        const startLabel = formatTimeHm(startMs, startDay);
        const endLabel = formatTimeHm(endMs, startDay);
        if (startLabel === "00:00" && endLabel === "24:00") {
            return `${formatShortDate(startMs)} 終日`;
        }
        return `${formatShortDate(startMs)} ${startLabel}〜${endLabel}`;
    }

    const endReferenceStart = getLocalDayStartMs(endMs - 1);
    const endLabel =
        endMs === endReferenceStart + DAY_MS
            ? `${formatShortDate(endReferenceStart)} 24:00`
            : `${formatShortDate(endMs)} ${formatTimeHm(endMs)}`;
    return `${formatShortDate(startMs)} ${formatTimeHm(startMs)} 〜 ${endLabel}`;
};

/**
 * ISO日時またはミリ秒を読みやすい日時表記へ整形する。
 * @param {string | number} value
 * @returns {string}
 */
export const formatDateTimeLabel = (value) => {
    const ms = typeof value === "number" ? value : Date.parse(value);
    if (!Number.isFinite(ms)) {
        return "";
    }
    const d = new Date(ms);
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${d.getFullYear()}/${m}/${day} ${hh}:${mm}`;
};

/**
 * 有効期限までの残り時間を簡潔な文字列で返す。
 * @param {string | number} expiresAt
 * @param {number} [nowMs]
 * @returns {string}
 */
export const formatRelativeExpiry = (expiresAt, nowMs = Date.now()) => {
    const expMs = typeof expiresAt === "number" ? expiresAt : Date.parse(expiresAt);
    if (!Number.isFinite(expMs)) {
        return "期限不明";
    }
    const diff = expMs - nowMs;
    if (diff <= 0) {
        return "期限切れ";
    }
    const totalMinutes = Math.floor(diff / 60_000);
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;
    if (days >= 1) {
        return `残り ${days}日${hours > 0 ? `${hours}時間` : ""}`;
    }
    if (hours >= 1) {
        return `残り ${hours}時間${minutes > 0 ? `${minutes}分` : ""}`;
    }
    return `残り ${Math.max(1, minutes)}分`;
};
