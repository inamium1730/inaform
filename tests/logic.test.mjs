import assert from "node:assert/strict";
import test from "node:test";
import { analyzeScheduleOverlap, aggregateFormResponses } from "../js/lib/aggregator.js";
import { getJapaneseHolidayName } from "../js/lib/japanese-holidays.js";
import {
    SLOT_MS,
    SLOTS_PER_DAY,
    applyContinuousDeltaToRanges,
    computeSnappedRanges,
    computeZoomScaleX,
    countUniqueSelectedDays,
    daySlotsToRanges,
    hasSelectionOnDay,
    mergeOverlappingSelectionRanges,
    rangesToDaySlots,
    replaceDayInRanges,
    toggleDayInSelectionRanges,
    viewportToUnscaledPoint,
} from "../js/lib/selection-utils.js";
import {
    formatDateKey,
    formatDateTimeRange,
    getLocalDayEndMs,
    getLocalDayStartMs,
    parseDateKey,
    snapToQuarterHour,
} from "../js/lib/time-utils.js";
import { validateAnswers, validateFormDefinition } from "../js/lib/validation.js";

test("time-utils: snapToQuarterHour and date key round-trip", () => {
    const dayMs = parseDateKey("2026-12-20");
    assert.ok(dayMs !== null);
    assert.equal(formatDateKey(dayMs), "2026-12-20");
    assert.equal(parseDateKey("2026-02-30"), null);

    const quarter = 15 * 60 * 1000;
    assert.equal(snapToQuarterHour(dayMs + 7 * 60 * 1000), dayMs);
    assert.equal(snapToQuarterHour(dayMs + 8 * 60 * 1000), dayMs + quarter);
    assert.equal(
        formatDateTimeRange(dayMs, getLocalDayEndMs(dayMs)),
        "12/20(日) 終日",
    );
});

test("japanese-holidays: detects national holiday and substitute holiday", () => {
    assert.equal(getJapaneseHolidayName(2026, 1, 1), "元日");
    assert.equal(getJapaneseHolidayName(2026, 5, 3), "憲法記念日");
    // 2026-05-03(日) -> 05-04(月, みどりの日) -> 05-05(火, こどもの日) -> 05-06(水, 振替休日)
    assert.equal(getJapaneseHolidayName(2026, 5, 6), "振替休日");
    assert.equal(getJapaneseHolidayName(2026, 6, 15), null);
});

test("selection-utils: merge, toggle split, 5x zoom scale, and snap clamping", () => {
    const d1 = parseDateKey("2026-12-20");
    const d1End = getLocalDayEndMs(d1);
    const d2 = parseDateKey("2026-12-21");
    const d2End = getLocalDayEndMs(d2);
    const d3 = parseDateKey("2026-12-22");
    const d3End = getLocalDayEndMs(d3);

    const merged = mergeOverlappingSelectionRanges([
        { id: "a", startMs: d1, endMs: d1End },
        { id: "b", startMs: d2, endMs: d2End },
    ]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].endMs, d2End);
    assert.equal(countUniqueSelectedDays(merged), 2);

    // 3日連続区間から中日をトグル解除すると2区間に分割される
    const threeDays = [{ id: "r1", startMs: d1, endMs: d3End }];
    let splitCounter = 0;
    const split = toggleDayInSelectionRanges(
        threeDays,
        d2,
        d2End,
        { id: "new", startMs: d2, endMs: d2End },
        () => `split-${++splitCounter}`,
    );
    assert.equal(split.length, 2);
    assert.equal(split[0].endMs, d2);
    assert.equal(split[1].startMs, d2End);

    // 5倍ズームと逆座標変換
    assert.equal(computeZoomScaleX(0), 1);
    assert.equal(computeZoomScaleX(1), 5);
    const pt = viewportToUnscaledPoint(300, 100, 100, -100, 5);
    assert.equal(pt.x, 160);

    // クランプ付きドラッグ（対象区間のみ変更され、他区間は維持される）＆15分スナップ
    const cont = applyContinuousDeltaToRanges(
        [
            { id: "x", startMs: d1, endMs: d1End },
            { id: "y", startMs: d3, endMs: d3End },
        ],
        "x",
        "start",
        -3600_000,
        d1,
        d1End,
    );
    assert.equal(cont[0].startMs, d1);
    assert.equal(cont[1].startMs, d3);

    const snapped = computeSnappedRanges(
        [
            { id: "x", startMs: d1, endMs: d1End },
            { id: "y", startMs: d3, endMs: d3End },
        ],
        "x",
        "start",
        d1 + 9 * 3600_000 + 6 * 60_000,
        true,
        d1,
        d1End,
    );
    assert.equal(snapped[0].startMs, d1 + 9 * 3600_000);
    assert.equal(snapped[1].startMs, d3);
});

test("validation: enforces 1-30 day expiry and field constraints", () => {
    const baseValid = {
        title: "忘年会日程",
        description: "",
        expiryDays: 7,
        fields: [
            {
                id: "f1",
                type: "date",
                label: "参加日",
                required: true,
                allowNone: true,
                minDate: "2026-12-20",
                maxDate: "2026-12-25",
            },
        ],
    };
    assert.deepEqual(validateFormDefinition(baseValid), []);
    assert.ok(validateFormDefinition({ ...baseValid, expiryDays: 31 }).length > 0);
    assert.ok(validateFormDefinition({ ...baseValid, expiryDays: 0 }).length > 0);

    // date / schedule は required: true なら未選択で不合格、required: false なら未選択で合格
    assert.equal(
        validateAnswers(baseValid.fields, {
            f1: { dates: [], none: false },
        }).isValid,
        false,
    );
    assert.equal(
        validateAnswers(
            [{ id: "f1", type: "date", label: "参加日", required: false }],
            { f1: { dates: [], none: false } },
        ).isValid,
        true,
    );
    assert.equal(
        validateAnswers(
            [{ id: "s1", type: "schedule", label: "日時", required: true }],
            { s1: { ranges: [] } },
        ).isValid,
        false,
    );
    assert.equal(
        validateAnswers(
            [{ id: "s1", type: "schedule", label: "日時", required: false }],
            { s1: { ranges: [] } },
        ).isValid,
        true,
    );

    // 範囲外日付は拒否
    const outOfRange = validateAnswers(baseValid.fields, {
        f1: { dates: ["2026-12-30"], none: false },
    });
    assert.equal(outOfRange.isValid, false);

    // checkbox min/max 検証
    const cbFields = [
        { id: "c1", type: "checkbox", label: "ゲーム", required: true, options: ["A", "B", "C"], minSelect: 2, maxSelect: 2 },
    ];
    assert.equal(validateAnswers(cbFields, { c1: ["A"] }).isValid, false);
    assert.equal(validateAnswers(cbFields, { c1: ["A", "B"] }).isValid, true);
});

test("aggregator: computes schedule overlap ranking and date counts", () => {
    const d1 = parseDateKey("2026-12-20");
    const { candidates } = analyzeScheduleOverlap([
        {
            discordId: "u1",
            ranges: [{ startMs: d1 + 20 * 3600_000, endMs: d1 + 23 * 3600_000 }],
        },
        {
            discordId: "u2",
            ranges: [{ startMs: d1 + 21 * 3600_000, endMs: d1 + 24 * 3600_000 }],
        },
    ]);
    assert.equal(candidates[0].count, 2);
    assert.equal(candidates[0].startMs, d1 + 21 * 3600_000);
    assert.equal(candidates[0].endMs, d1 + 23 * 3600_000);

    const form = {
        fields: [
            { id: "d", type: "date", label: "日程" },
            { id: "r", type: "radio", label: "場所", options: ["A", "B"], allowOther: true },
        ],
    };
    const sum = aggregateFormResponses(form, [
        { respondentDiscordId: "u1", answers: { d: { dates: ["2026-12-20"], none: false }, r: { value: "A", otherText: "" } } },
        { respondentDiscordId: "u2", answers: { d: { dates: [], none: true }, r: { value: "__other__", otherText: "自宅" } } },
    ]);
    assert.equal(sum.d.rankedDates[0].count, 1);
    assert.equal(sum.d.noneRespondents.length, 1);
    assert.equal(sum.r.otherResponses[0].text, "自宅");
});

test("selection-utils: 30-minute timeline slot conversion and replacement", () => {
    const d1 = parseDateKey("2026-12-20");
    const d2 = parseDateKey("2026-12-21");
    assert.ok(d1 !== null && d2 !== null);

    // 09:00〜10:30 (slots 18, 19, 20) と 23:00〜24:00 (slots 46, 47)
    const sampleRanges = [
        { id: "r1", startMs: d1 + 18 * SLOT_MS, endMs: d1 + 21 * SLOT_MS },
        { id: "r2", startMs: d1 + 46 * SLOT_MS, endMs: d1 + 48 * SLOT_MS },
    ];
    const slots = rangesToDaySlots(sampleRanges, d1);
    assert.equal(slots.length, SLOTS_PER_DAY);
    assert.deepEqual(
        slots.map((val, idx) => (val ? idx : -1)).filter((idx) => idx >= 0),
        [18, 19, 20, 46, 47],
    );

    let counter = 0;
    const roundTrip = daySlotsToRanges(slots, d1, () => `rt-${++counter}`);
    assert.equal(roundTrip.length, 2);
    assert.equal(roundTrip[0].startMs, d1 + 18 * SLOT_MS);
    assert.equal(roundTrip[0].endMs, d1 + 21 * SLOT_MS);
    assert.equal(roundTrip[1].startMs, d1 + 46 * SLOT_MS);
    assert.equal(roundTrip[1].endMs, d1 + 48 * SLOT_MS);

    assert.equal(hasSelectionOnDay(sampleRanges, d1), true);
    assert.equal(hasSelectionOnDay(sampleRanges, d2), false);

    // allowMultiple: true は他日の区間を保持しつつ対象日のみ更新
    const d2Slots = new Array(SLOTS_PER_DAY).fill(false);
    d2Slots[24] = true;
    d2Slots[25] = true;
    const updatedMulti = replaceDayInRanges(sampleRanges, d2, d2Slots, true, () => `m-${++counter}`);
    assert.equal(hasSelectionOnDay(updatedMulti, d1), true);
    assert.equal(hasSelectionOnDay(updatedMulti, d2), true);
    assert.equal(updatedMulti.length, 3);

    // allowMultiple: false は単一連続区間のみ残す
    const updatedSingle = replaceDayInRanges(updatedMulti, d2, d2Slots, false, () => `s-${++counter}`);
    assert.equal(updatedSingle.length, 1);
    assert.equal(hasSelectionOnDay(updatedSingle, d1), false);
    assert.equal(hasSelectionOnDay(updatedSingle, d2), true);
});
