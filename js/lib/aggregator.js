import { DAY_MS, FIELD_TYPES, QUARTER_HOUR_MS } from "../constants.js";
import { getLocalDayStartMs, snapToQuarterHour } from "./time-utils.js";

/**
 * スケジュール回答の重複集計を行い、参加人数が多い順の連続区間ランキングを返す。
 * @param {Array<{discordId: string, ranges: Array<{startMs: number, endMs: number}>}>} entries
 * @returns {{
 *   candidates: Array<{startMs: number, endMs: number, memberIds: string[], count: number}>,
 *   daySummary: Map<number, {count: number, memberIds: string[]}>
 * }}
 */
export const analyzeScheduleOverlap = (entries) => {
    const slotMembers = new Map();
    const dayMembers = new Map();

    for (const entry of entries) {
        const seenSlots = new Set();
        for (const range of entry.ranges) {
            const start = snapToQuarterHour(range.startMs);
            const end = snapToQuarterHour(range.endMs);
            if (end <= start) {
                continue;
            }
            for (let t = start; t < end; t += QUARTER_HOUR_MS) {
                if (!seenSlots.has(t)) {
                    seenSlots.add(t);
                    let set = slotMembers.get(t);
                    if (!set) {
                        set = new Set();
                        slotMembers.set(t, set);
                    }
                    set.add(entry.discordId);

                    const dayMs = getLocalDayStartMs(t);
                    let dSet = dayMembers.get(dayMs);
                    if (!dSet) {
                        dSet = new Set();
                        dayMembers.set(dayMs, dSet);
                    }
                    dSet.add(entry.discordId);
                }
            }
        }
    }

    const sortedTimes = Array.from(slotMembers.keys()).sort((a, b) => a - b);
    const candidates = [];
    let current = null;

    for (const t of sortedTimes) {
        const members = Array.from(slotMembers.get(t)).sort();
        const key = members.join(",");
        if (
            current &&
            current.endMs === t &&
            current.key === key
        ) {
            current.endMs = t + QUARTER_HOUR_MS;
        } else {
            if (current) {
                candidates.push({
                    startMs: current.startMs,
                    endMs: current.endMs,
                    memberIds: current.memberIds,
                    count: current.memberIds.length,
                });
            }
            current = {
                startMs: t,
                endMs: t + QUARTER_HOUR_MS,
                memberIds: members,
                key,
            };
        }
    }
    if (current) {
        candidates.push({
            startMs: current.startMs,
            endMs: current.endMs,
            memberIds: current.memberIds,
            count: current.memberIds.length,
        });
    }

    candidates.sort(
        (a, b) =>
            b.count - a.count ||
            b.endMs - b.startMs - (a.endMs - a.startMs) ||
            a.startMs - b.startMs,
    );

    const daySummary = new Map();
    for (const [dayMs, set] of dayMembers.entries()) {
        const list = Array.from(set);
        daySummary.set(dayMs, { count: list.length, memberIds: list });
    }

    return { candidates, daySummary };
};

/**
 * フォームの全回答を集計し、要素ごとの集計サマリーを返す。
 * @param {object} form
 * @param {Array<{respondentDiscordId: string, answers: Record<string, any>, updatedAt?: string}>} responses
 * @returns {Record<string, any>}
 */
export const aggregateFormResponses = (form, responses) => {
    const fields = Array.isArray(form?.fields) ? form.fields : [];
    const safeResponses = Array.isArray(responses) ? responses : [];
    const summaryByField = {};

    for (const field of fields) {
        if (field.type === FIELD_TYPES.DATE) {
            const dateCounts = new Map();
            const noneRespondents = [];
            let respondedCount = 0;

            for (const resp of safeResponses) {
                const ans = resp.answers?.[field.id];
                if (!ans) {
                    continue;
                }
                if (ans.none) {
                    respondedCount += 1;
                    noneRespondents.push(resp.respondentDiscordId);
                    continue;
                }
                const dates = Array.isArray(ans.dates) ? Array.from(new Set(ans.dates)) : [];
                if (dates.length > 0) {
                    respondedCount += 1;
                }
                for (const d of dates) {
                    let list = dateCounts.get(d);
                    if (!list) {
                        list = [];
                        dateCounts.set(d, list);
                    }
                    list.push(resp.respondentDiscordId);
                }
            }

            const rankedDates = Array.from(dateCounts.entries())
                .map(([dateKey, memberIds]) => ({
                    dateKey,
                    memberIds,
                    count: memberIds.length,
                }))
                .sort((a, b) => b.count - a.count || a.dateKey.localeCompare(b.dateKey));

            summaryByField[field.id] = {
                type: field.type,
                respondedCount,
                noneRespondents,
                rankedDates,
                dateMap: Object.fromEntries(dateCounts.entries()),
            };
            continue;
        }

        if (field.type === FIELD_TYPES.SCHEDULE) {
            const entries = [];
            const noneRespondents = [];
            let respondedCount = 0;

            for (const resp of safeResponses) {
                const ans = resp.answers?.[field.id];
                if (!ans) {
                    continue;
                }
                if (ans.none) {
                    respondedCount += 1;
                    noneRespondents.push(resp.respondentDiscordId);
                    continue;
                }
                const ranges = Array.isArray(ans.ranges)
                    ? ans.ranges.filter(
                          (r) =>
                              typeof r?.startMs === "number" &&
                              typeof r?.endMs === "number" &&
                              r.endMs > r.startMs &&
                              r.endMs - r.startMs <= 31 * DAY_MS,
                      )
                    : [];
                if (ranges.length > 0) {
                    respondedCount += 1;
                    entries.push({
                        discordId: resp.respondentDiscordId,
                        ranges,
                    });
                }
            }

            const { candidates, daySummary } = analyzeScheduleOverlap(entries);
            summaryByField[field.id] = {
                type: field.type,
                respondedCount,
                noneRespondents,
                candidates,
                daySummary: Array.from(daySummary.entries()).map(([dayMs, info]) => ({
                    dayMs,
                    ...info,
                })),
            };
            continue;
        }

        if (
            field.type === FIELD_TYPES.RADIO ||
            field.type === FIELD_TYPES.CHECKBOX ||
            field.type === FIELD_TYPES.SELECT
        ) {
            const options = Array.isArray(field.options) ? field.options : [];
            const counts = new Map();
            for (const opt of options) {
                counts.set(opt, []);
            }
            const otherResponses = [];
            let respondedCount = 0;

            for (const resp of safeResponses) {
                const ans = resp.answers?.[field.id];
                if (field.type === FIELD_TYPES.RADIO) {
                    const value = typeof ans?.value === "string" ? ans.value : "";
                    if (!value) {
                        continue;
                    }
                    respondedCount += 1;
                    if (value === "__other__") {
                        otherResponses.push({
                            discordId: resp.respondentDiscordId,
                            text: typeof ans?.otherText === "string" ? ans.otherText : "",
                        });
                    } else {
                        const list = counts.get(value) ?? [];
                        list.push(resp.respondentDiscordId);
                        counts.set(value, list);
                    }
                } else if (field.type === FIELD_TYPES.CHECKBOX) {
                    const listVal = Array.isArray(ans) ? Array.from(new Set(ans)) : [];
                    if (listVal.length === 0) {
                        continue;
                    }
                    respondedCount += 1;
                    for (const opt of listVal) {
                        const list = counts.get(opt) ?? [];
                        list.push(resp.respondentDiscordId);
                        counts.set(opt, list);
                    }
                } else {
                    const value = typeof ans === "string" ? ans : "";
                    if (!value) {
                        continue;
                    }
                    respondedCount += 1;
                    const list = counts.get(value) ?? [];
                    list.push(resp.respondentDiscordId);
                    counts.set(value, list);
                }
            }

            summaryByField[field.id] = {
                type: field.type,
                respondedCount,
                options: Array.from(counts.entries()).map(([label, memberIds]) => ({
                    label,
                    memberIds,
                    count: memberIds.length,
                })),
                otherResponses,
            };
            continue;
        }

        if (field.type === FIELD_TYPES.TEXT || field.type === FIELD_TYPES.TEXTAREA) {
            const items = [];
            for (const resp of safeResponses) {
                const ans = resp.answers?.[field.id];
                if (typeof ans === "string" && ans.trim().length > 0) {
                    items.push({
                        discordId: resp.respondentDiscordId,
                        text: ans,
                    });
                }
            }
            summaryByField[field.id] = {
                type: field.type,
                respondedCount: items.length,
                items,
            };
        }
    }

    return summaryByField;
};
