import { FIELD_TYPES } from "../constants.js";
import { aggregateFormResponses } from "../lib/aggregator.js";
import { getExpiredFormLocal, updatePublishedSnapshot } from "../lib/local-store.js";
import { fetchFormById, fetchFormResponses } from "../lib/supabase.js";
import {
    formatDateKeyShort,
    formatDateTimeLabel,
    formatDateTimeRange,
    formatRelativeExpiry,
} from "../lib/time-utils.js";
import { createMemberChip, el, mountContent } from "../ui/dom.js";
import { createIcon } from "../ui/icons.js";

const formatIndividualAnswerValue = (field, ans) => {
    if (ans === null || ans === undefined) {
        return "（未回答）";
    }
    if (field.type === FIELD_TYPES.DATE) {
        if (ans.none) {
            return "該当する日がない";
        }
        const dates = Array.isArray(ans.dates) ? ans.dates : [];
        return dates.length > 0 ? dates.map(formatDateKeyShort).join(", ") : "（未回答）";
    }
    if (field.type === FIELD_TYPES.SCHEDULE) {
        if (ans.none) {
            return "該当する時間帯がない";
        }
        const ranges = Array.isArray(ans.ranges) ? ans.ranges : [];
        return ranges.length > 0
            ? ranges.map((r) => formatDateTimeRange(r.startMs, r.endMs)).join(" / ")
            : "（未回答）";
    }
    if (field.type === FIELD_TYPES.RADIO) {
        if (!ans.value) {
            return "（未回答）";
        }
        return ans.value === "__other__" ? `その他: ${ans.otherText ?? ""}` : ans.value;
    }
    if (field.type === FIELD_TYPES.CHECKBOX) {
        return Array.isArray(ans) && ans.length > 0 ? ans.join(", ") : "（未回答）";
    }
    if (field.type === FIELD_TYPES.SELECT) {
        return ans || "（未回答）";
    }
    return String(ans).trim() || "（未回答）";
};

/**
 * 集計サマリー・個別回答のタブ切り替えコンテンツを生成する（再利用用）。
 * @param {{ form: object, responses: Array<object>, profiles: Record<string, any> }} options
 * @returns {HTMLElement}
 */
export const createResultsTabContent = ({ form, responses, profiles }) => {
    const root = el("div", { className: "stack-md" });
    let activeTab = "summary";

    const render = () => {
        const summary = aggregateFormResponses(form, responses);
        const totalResponses = responses.length;

        const tabGroup = el(
            "div",
            { className: "ina-group ina-group--horizontal" },
            el(
                "button",
                {
                    type: "button",
                    className: `ina-group-item ina-group-item--interactive app-tab${activeTab === "summary" ? " app-tab--active" : ""}`,
                    style: { flex: "1" },
                    onClick: () => {
                        activeTab = "summary";
                        render();
                    },
                },
                "集計サマリー",
            ),
            el(
                "button",
                {
                    type: "button",
                    className: `ina-group-item ina-group-item--interactive app-tab${activeTab === "individual" ? " app-tab--active" : ""}`,
                    style: { flex: "1" },
                    onClick: () => {
                        activeTab = "individual";
                        render();
                    },
                },
                `個別回答 (${totalResponses})`,
            ),
        );

        const bodyEl = el("div", { className: "stack-md" });

        if (totalResponses === 0) {
            bodyEl.appendChild(
                el(
                    "div",
                    { className: "ina-container", style: { textAlign: "center" } },
                    el("p", { className: "muted-text", style: { margin: "8px 0" } }, "まだ回答はありません。"),
                ),
            );
        } else if (activeTab === "summary") {
            for (const field of form.fields) {
                const fieldSum = summary[field.id];
                const card = el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el(
                        "div",
                        { className: "row-between" },
                        el("strong", { style: { fontSize: "var(--ina-text-md)" } }, field.label),
                        el("span", { className: "ina-badge" }, `${fieldSum?.respondedCount ?? 0}件`),
                    ),
                );

                if (field.type === FIELD_TYPES.DATE) {
                    const ranked = fieldSum.rankedDates ?? [];
                    if (ranked.length === 0 && (fieldSum.noneRespondents?.length ?? 0) === 0) {
                        card.appendChild(el("p", { className: "muted-text" }, "選択された日付はありません。"));
                    } else {
                        const list = el(
                            "div",
                            { className: "ina-group ina-group--vertical" },
                            ...ranked.slice(0, 15).map((item) => {
                                const pct = totalResponses > 0 ? Math.round((item.count / totalResponses) * 100) : 0;
                                return el(
                                    "div",
                                    { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                    el(
                                        "div",
                                        { className: "row-between" },
                                        el("strong", {}, formatDateKeyShort(item.dateKey)),
                                        el("span", { className: "ina-badge ina-badge--accent" }, `${item.count}人 (${pct}%)`),
                                    ),
                                    el("div", { className: "result-bar-track" }, el("div", { className: "result-bar-fill", style: { width: `${pct}%` } })),
                                    el(
                                        "div",
                                        { className: "avatar-stack" },
                                        ...item.memberIds.map((id) => createMemberChip(profiles[id], id)),
                                    ),
                                );
                            }),
                        );
                        card.appendChild(list);

                        if (fieldSum.noneRespondents.length > 0) {
                            card.appendChild(
                                el(
                                    "div",
                                    { className: "ina-container ina-container--compact stack-sm" },
                                    el("div", { className: "muted-text" }, `「該当する日がない」 (${fieldSum.noneRespondents.length}人)`),
                                    el(
                                        "div",
                                        { className: "avatar-stack" },
                                        ...fieldSum.noneRespondents.map((id) => createMemberChip(profiles[id], id)),
                                    ),
                                ),
                            );
                        }
                    }
                } else if (field.type === FIELD_TYPES.SCHEDULE) {
                    const candidates = fieldSum.candidates ?? [];
                    const noneIds = fieldSum.noneRespondents ?? [];
                    if (candidates.length === 0 && noneIds.length === 0) {
                        card.appendChild(el("p", { className: "muted-text" }, "予定の登録はありません。"));
                    } else {
                        if (candidates.length > 0) {
                            card.appendChild(el("div", { className: "muted-text" }, "集まれる人数が多い時間帯ランキング"));
                            card.appendChild(
                                el(
                                    "div",
                                    { className: "ina-group ina-group--vertical" },
                                    ...candidates.slice(0, 12).map((cand, idx) => {
                                        const pct = totalResponses > 0 ? Math.round((cand.count / totalResponses) * 100) : 0;
                                        return el(
                                            "div",
                                            { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                            el(
                                                "div",
                                                { className: "row-between", style: { flexWrap: "wrap" } },
                                                el(
                                                    "div",
                                                    { className: "row-wrap" },
                                                    el("span", { className: "ina-badge" }, `#${idx + 1}`),
                                                    el("strong", { style: { fontVariantNumeric: "tabular-nums" } }, formatDateTimeRange(cand.startMs, cand.endMs)),
                                                ),
                                                el("span", { className: "ina-badge ina-badge--accent" }, `${cand.count}人 (${pct}%)`),
                                            ),
                                            el("div", { className: "result-bar-track" }, el("div", { className: "result-bar-fill", style: { width: `${pct}%` } })),
                                            el(
                                                "div",
                                                { className: "avatar-stack" },
                                                ...cand.memberIds.map((id) => createMemberChip(profiles[id], id)),
                                            ),
                                        );
                                    }),
                                ),
                            );
                        }
                        if (noneIds.length > 0) {
                            card.appendChild(
                                el(
                                    "div",
                                    { className: "ina-container ina-container--compact stack-sm" },
                                    el("div", { className: "muted-text" }, `「該当する時間帯がない」 (${noneIds.length}人)`),
                                    el(
                                        "div",
                                        { className: "avatar-stack" },
                                        ...noneIds.map((id) => createMemberChip(profiles[id], id)),
                                    ),
                                ),
                            );
                        }
                    }
                } else if (
                    field.type === FIELD_TYPES.RADIO ||
                    field.type === FIELD_TYPES.CHECKBOX ||
                    field.type === FIELD_TYPES.SELECT
                ) {
                    const base = Math.max(1, fieldSum.respondedCount);
                    card.appendChild(
                        el(
                            "div",
                            { className: "ina-group ina-group--vertical" },
                            ...fieldSum.options.map((opt) => {
                                const pct = Math.round((opt.count / base) * 100);
                                return el(
                                    "div",
                                    { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                    el(
                                        "div",
                                        { className: "row-between" },
                                        el("span", { style: { fontWeight: "700" } }, opt.label),
                                        el("span", { className: "ina-badge" }, `${opt.count}票 (${pct}%)`),
                                    ),
                                    el("div", { className: "result-bar-track" }, el("div", { className: "result-bar-fill", style: { width: `${pct}%` } })),
                                    opt.memberIds.length > 0
                                        ? el(
                                              "div",
                                              { className: "avatar-stack" },
                                              ...opt.memberIds.map((id) => createMemberChip(profiles[id], id)),
                                          )
                                        : null,
                                );
                            }),
                        ),
                    );
                    if (fieldSum.otherResponses?.length > 0) {
                        card.appendChild(
                            el(
                                "div",
                                { className: "ina-container ina-container--compact stack-sm" },
                                el("div", { className: "muted-text" }, `その他 (${fieldSum.otherResponses.length}件)`),
                                ...fieldSum.otherResponses.map((item) =>
                                    el(
                                        "div",
                                        { className: "row-between", style: { flexWrap: "wrap" } },
                                        createMemberChip(profiles[item.discordId], item.discordId),
                                        el("span", { style: { fontSize: "var(--ina-text-sm)" } }, item.text),
                                    ),
                                ),
                            ),
                        );
                    }
                } else {
                    const items = fieldSum.items ?? [];
                    if (items.length === 0) {
                        card.appendChild(el("p", { className: "muted-text" }, "記述回答はありません。"));
                    } else {
                        card.appendChild(
                            el(
                                "div",
                                { className: "ina-group ina-group--vertical" },
                                ...items.map((item) =>
                                    el(
                                        "div",
                                        { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                        createMemberChip(profiles[item.discordId], item.discordId),
                                        el("p", { style: { margin: "0", whiteSpace: "pre-wrap", fontSize: "var(--ina-text-sm)" } }, item.text),
                                    ),
                                ),
                            ),
                        );
                    }
                }

                bodyEl.appendChild(card);
            }
        } else {
            for (const resp of responses) {
                const profile = profiles[resp.respondentDiscordId];
                const card = el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el(
                        "div",
                        { className: "row-between", style: { flexWrap: "wrap" } },
                        createMemberChip(profile, resp.respondentDiscordId),
                        el("span", { className: "muted-text" }, formatDateTimeLabel(resp.updatedAt)),
                    ),
                    el(
                        "div",
                        { className: "ina-group ina-group--vertical" },
                        ...form.fields.map((field) =>
                            el(
                                "div",
                                { className: "ina-group-item stack-sm", style: { padding: "10px 14px" } },
                                el("div", { className: "muted-text" }, field.label),
                                el(
                                    "div",
                                    { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600", whiteSpace: "pre-wrap" } },
                                    formatIndividualAnswerValue(field, resp.answers?.[field.id]),
                                ),
                            ),
                        ),
                    ),
                );
                bodyEl.appendChild(card);
            }
        }

        mountContent(root, tabGroup, bodyEl);
    };

    render();
    return root;
};

/**
 * 集計結果画面（公開中のライブ集計・期限切れの保存済みスナップショット両対応）を描画する。
 */
export const renderResultsView = ({ formId, isExpiredSnapshot = false, currentUser, onBack }) => {
    const root = el("div", { className: "stack-md" });
    mountContent(
        root,
        el("div", { className: "ina-container", style: { textAlign: "center" } }, "集計結果を読み込み中..."),
    );

    let activeTab = "summary";

    const renderData = (form, responses, profiles, snapshotCapturedAt = null) => {
        const summary = aggregateFormResponses(form, responses);
        const totalResponses = responses.length;

        const headerCard = el(
            "div",
            { className: "ina-container stack-sm" },
            el(
                "div",
                { className: "row-between", style: { flexWrap: "wrap" } },
                isExpiredSnapshot
                    ? el("span", { className: "ina-badge ina-badge--error" }, "保存済みスナップショット")
                    : el("span", { className: "ina-badge ina-badge--accent" }, formatRelativeExpiry(form.expiresAt)),
                el(
                    "span",
                    { className: "muted-text" },
                    snapshotCapturedAt
                        ? `記録: ${formatDateTimeLabel(snapshotCapturedAt)}`
                        : `回答数: ${totalResponses}件`,
                ),
            ),
            el("h1", { className: "page-title" }, form.title),
            el(
                "div",
                { className: "row-between", style: { flexWrap: "wrap" } },
                el("span", { className: "muted-text" }, `総回答数: ${totalResponses}人`),
                el(
                    "button",
                    { type: "button", className: "ina-btn ina-btn--tonal ina-btn--sm", onClick: onBack },
                    createIcon("arrowLeft", 15),
                    el("span", {}, "戻る"),
                ),
            ),
        );

        const tabGroup = el(
            "div",
            { className: "ina-group ina-group--horizontal" },
            el(
                "button",
                {
                    type: "button",
                    className: `ina-group-item ina-group-item--interactive app-tab${activeTab === "summary" ? " app-tab--active" : ""}`,
                    style: { flex: "1" },
                    onClick: () => {
                        activeTab = "summary";
                        renderData(form, responses, profiles, snapshotCapturedAt);
                    },
                },
                "集計サマリー",
            ),
            el(
                "button",
                {
                    type: "button",
                    className: `ina-group-item ina-group-item--interactive app-tab${activeTab === "individual" ? " app-tab--active" : ""}`,
                    style: { flex: "1" },
                    onClick: () => {
                        activeTab = "individual";
                        renderData(form, responses, profiles, snapshotCapturedAt);
                    },
                },
                `個別回答 (${totalResponses})`,
            ),
        );

        const bodyEl = el("div", { className: "stack-md" });

        if (totalResponses === 0) {
            bodyEl.appendChild(
                el(
                    "div",
                    { className: "ina-container", style: { textAlign: "center" } },
                    el("p", { className: "muted-text", style: { margin: "8px 0" } }, "まだ回答はありません。"),
                ),
            );
        } else if (activeTab === "summary") {
            for (const field of form.fields) {
                const fieldSum = summary[field.id];
                const card = el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el(
                        "div",
                        { className: "row-between" },
                        el("strong", { style: { fontSize: "var(--ina-text-md)" } }, field.label),
                        el("span", { className: "ina-badge" }, `${fieldSum?.respondedCount ?? 0}件`),
                    ),
                );

                if (field.type === FIELD_TYPES.DATE) {
                    const ranked = fieldSum.rankedDates ?? [];
                    if (ranked.length === 0 && (fieldSum.noneRespondents?.length ?? 0) === 0) {
                        card.appendChild(el("p", { className: "muted-text" }, "選択された日付はありません。"));
                    } else {
                        const list = el(
                            "div",
                            { className: "ina-group ina-group--vertical" },
                            ...ranked.slice(0, 15).map((item) => {
                                const pct = totalResponses > 0 ? Math.round((item.count / totalResponses) * 100) : 0;
                                return el(
                                    "div",
                                    { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                    el(
                                        "div",
                                        { className: "row-between" },
                                        el("strong", {}, formatDateKeyShort(item.dateKey)),
                                        el("span", { className: "ina-badge ina-badge--accent" }, `${item.count}人 (${pct}%)`),
                                    ),
                                    el("div", { className: "result-bar-track" }, el("div", { className: "result-bar-fill", style: { width: `${pct}%` } })),
                                    el(
                                        "div",
                                        { className: "avatar-stack" },
                                        ...item.memberIds.map((id) => createMemberChip(profiles[id], id)),
                                    ),
                                );
                            }),
                        );
                        card.appendChild(list);

                        if (fieldSum.noneRespondents.length > 0) {
                            card.appendChild(
                                el(
                                    "div",
                                    { className: "ina-container ina-container--compact stack-sm" },
                                    el("div", { className: "muted-text" }, `「該当する日がない」 (${fieldSum.noneRespondents.length}人)`),
                                    el(
                                        "div",
                                        { className: "avatar-stack" },
                                        ...fieldSum.noneRespondents.map((id) => createMemberChip(profiles[id], id)),
                                    ),
                                ),
                            );
                        }
                    }
                } else if (field.type === FIELD_TYPES.SCHEDULE) {
                    const candidates = fieldSum.candidates ?? [];
                    const noneIds = fieldSum.noneRespondents ?? [];
                    if (candidates.length === 0 && noneIds.length === 0) {
                        card.appendChild(el("p", { className: "muted-text" }, "予定の登録はありません。"));
                    } else {
                        if (candidates.length > 0) {
                            card.appendChild(el("div", { className: "muted-text" }, "集まれる人数が多い時間帯ランキング"));
                            card.appendChild(
                                el(
                                    "div",
                                    { className: "ina-group ina-group--vertical" },
                                    ...candidates.slice(0, 12).map((cand, idx) => {
                                        const pct = totalResponses > 0 ? Math.round((cand.count / totalResponses) * 100) : 0;
                                        return el(
                                            "div",
                                            { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                            el(
                                                "div",
                                                { className: "row-between", style: { flexWrap: "wrap" } },
                                                el(
                                                    "div",
                                                    { className: "row-wrap" },
                                                    el("span", { className: "ina-badge" }, `#${idx + 1}`),
                                                    el("strong", { style: { fontVariantNumeric: "tabular-nums" } }, formatDateTimeRange(cand.startMs, cand.endMs)),
                                                ),
                                                el("span", { className: "ina-badge ina-badge--accent" }, `${cand.count}人 (${pct}%)`),
                                            ),
                                            el("div", { className: "result-bar-track" }, el("div", { className: "result-bar-fill", style: { width: `${pct}%` } })),
                                            el(
                                                "div",
                                                { className: "avatar-stack" },
                                                ...cand.memberIds.map((id) => createMemberChip(profiles[id], id)),
                                            ),
                                        );
                                    }),
                                ),
                            );
                        }
                        if (noneIds.length > 0) {
                            card.appendChild(
                                el(
                                    "div",
                                    { className: "ina-container ina-container--compact stack-sm" },
                                    el("div", { className: "muted-text" }, `「該当する時間帯がない」 (${noneIds.length}人)`),
                                    el(
                                        "div",
                                        { className: "avatar-stack" },
                                        ...noneIds.map((id) => createMemberChip(profiles[id], id)),
                                    ),
                                ),
                            );
                        }
                    }
                } else if (
                    field.type === FIELD_TYPES.RADIO ||
                    field.type === FIELD_TYPES.CHECKBOX ||
                    field.type === FIELD_TYPES.SELECT
                ) {
                    const base = Math.max(1, fieldSum.respondedCount);
                    card.appendChild(
                        el(
                            "div",
                            { className: "ina-group ina-group--vertical" },
                            ...fieldSum.options.map((opt) => {
                                const pct = Math.round((opt.count / base) * 100);
                                return el(
                                    "div",
                                    { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                    el(
                                        "div",
                                        { className: "row-between" },
                                        el("span", { style: { fontWeight: "700" } }, opt.label),
                                        el("span", { className: "ina-badge" }, `${opt.count}票 (${pct}%)`),
                                    ),
                                    el("div", { className: "result-bar-track" }, el("div", { className: "result-bar-fill", style: { width: `${pct}%` } })),
                                    opt.memberIds.length > 0
                                        ? el(
                                              "div",
                                              { className: "avatar-stack" },
                                              ...opt.memberIds.map((id) => createMemberChip(profiles[id], id)),
                                          )
                                        : null,
                                );
                            }),
                        ),
                    );
                    if (fieldSum.otherResponses?.length > 0) {
                        card.appendChild(
                            el(
                                "div",
                                { className: "ina-container ina-container--compact stack-sm" },
                                el("div", { className: "muted-text" }, `その他 (${fieldSum.otherResponses.length}件)`),
                                ...fieldSum.otherResponses.map((item) =>
                                    el(
                                        "div",
                                        { className: "row-between", style: { flexWrap: "wrap" } },
                                        createMemberChip(profiles[item.discordId], item.discordId),
                                        el("span", { style: { fontSize: "var(--ina-text-sm)" } }, item.text),
                                    ),
                                ),
                            ),
                        );
                    }
                } else {
                    const items = fieldSum.items ?? [];
                    if (items.length === 0) {
                        card.appendChild(el("p", { className: "muted-text" }, "記述回答はありません。"));
                    } else {
                        card.appendChild(
                            el(
                                "div",
                                { className: "ina-group ina-group--vertical" },
                                ...items.map((item) =>
                                    el(
                                        "div",
                                        { className: "ina-group-item stack-sm", style: { padding: "12px 14px" } },
                                        createMemberChip(profiles[item.discordId], item.discordId),
                                        el("p", { style: { margin: "0", whiteSpace: "pre-wrap", fontSize: "var(--ina-text-sm)" } }, item.text),
                                    ),
                                ),
                            ),
                        );
                    }
                }

                bodyEl.appendChild(card);
            }
        } else {
            // 個別回答タブ
            for (const resp of responses) {
                const profile = profiles[resp.respondentDiscordId];
                const card = el(
                    "div",
                    { className: "ina-container stack-sm" },
                    el(
                        "div",
                        { className: "row-between", style: { flexWrap: "wrap" } },
                        createMemberChip(profile, resp.respondentDiscordId),
                        el("span", { className: "muted-text" }, formatDateTimeLabel(resp.updatedAt)),
                    ),
                    el(
                        "div",
                        { className: "ina-group ina-group--vertical" },
                        ...form.fields.map((field) =>
                            el(
                                "div",
                                { className: "ina-group-item stack-sm", style: { padding: "10px 14px" } },
                                el("div", { className: "muted-text" }, field.label),
                                el(
                                    "div",
                                    { style: { fontSize: "var(--ina-text-sm)", fontWeight: "600", whiteSpace: "pre-wrap" } },
                                    formatIndividualAnswerValue(field, resp.answers?.[field.id]),
                                ),
                            ),
                        ),
                    ),
                );
                bodyEl.appendChild(card);
            }
        }

        mountContent(root, headerCard, tabGroup, bodyEl);
    };

    const load = async () => {
        try {
            if (isExpiredSnapshot) {
                const expired = getExpiredFormLocal(currentUser.discordId, formId);
                if (!expired || !expired.snapshot) {
                    mountContent(
                        root,
                        el("div", { className: "error-banner" }, "保存済みの集計スナップショットが見つかりません。"),
                    );
                    return;
                }
                renderData(
                    expired,
                    expired.snapshot.responses ?? [],
                    expired.snapshot.profiles ?? {},
                    expired.snapshot.capturedAt,
                );
                return;
            }

            const loaded = await fetchFormById(formId);
            if (!loaded) {
                mountContent(
                    root,
                    el(
                        "div",
                        { className: "ina-container stack-md", style: { textAlign: "center" } },
                        el("p", { className: "muted-text", style: { margin: "0" } }, "このフォームは期限切れまたは削除されたため集計結果を参照できません。"),
                        el(
                            "button",
                            { type: "button", className: "ina-btn ina-btn--primary", onClick: onBack },
                            "戻る",
                        ),
                    ),
                );
                return;
            }

            const { responses, profiles } = await fetchFormResponses(formId);
            if (loaded.form.creatorDiscordId === currentUser.discordId) {
                updatePublishedSnapshot(currentUser.discordId, formId, responses, profiles);
            }
            renderData(loaded.form, responses, profiles);
        } catch (err) {
            mountContent(
                root,
                el(
                    "div",
                    { className: "error-banner" },
                    err instanceof Error ? err.message : "集計結果の閲覧権限がないか、読み込みに失敗しました。",
                ),
            );
        }
    };

    void load();
    return root;
};
