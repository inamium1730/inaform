import {
    DEFAULT_EXPIRY_DAYS,
    FIELD_TYPES,
    MAX_RECENT_FORMS,
    RESULT_VISIBILITY,
    STORAGE_KEYS,
} from "../constants.js";

const safeReadJson = (key, fallback) => {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) {
            return fallback;
        }
        const parsed = JSON.parse(raw);
        return parsed ?? fallback;
    } catch {
        return fallback;
    }
};

const safeWriteJson = (key, value) => {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // ストレージ容量超過時は無視
    }
};

/**
 * 一意なローカルIDを生成する。
 * @param {string} [prefix]
 * @returns {string}
 */
export const createLocalId = (prefix = "id") => {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
};

/**
 * 質問要素のデフォルト定義を生成する。
 * @param {string} type
 * @returns {object}
 */
export const createDefaultField = (type) => {
    const base = {
        id: createLocalId("fld"),
        type,
        label: "",
        description: "",
        required: false,
    };

    if (type === FIELD_TYPES.DATE) {
        return {
            ...base,
            label: "参加可能な日付を選択してください",
            allowMultiple: true,
            minDate: "",
            maxDate: "",
            allowNone: true,
        };
    }
    if (type === FIELD_TYPES.SCHEDULE) {
        return {
            ...base,
            label: "参加可能な時間帯を選択してください",
            allowMultiple: true,
            minDate: "",
            maxDate: "",
        };
    }
    if (type === FIELD_TYPES.RADIO) {
        return {
            ...base,
            label: "いずれか1つを選択してください",
            options: ["選択肢 1", "選択肢 2"],
            allowOther: false,
        };
    }
    if (type === FIELD_TYPES.CHECKBOX) {
        return {
            ...base,
            label: "当てはまるものを選択してください",
            options: ["選択肢 1", "選択肢 2"],
            minSelect: null,
            maxSelect: null,
        };
    }
    if (type === FIELD_TYPES.SELECT) {
        return {
            ...base,
            label: "項目を選択してください",
            options: ["選択肢 1", "選択肢 2", "選択肢 3"],
        };
    }
    if (type === FIELD_TYPES.TEXTAREA) {
        return {
            ...base,
            label: "ご意見・補足事項",
            placeholder: "自由に入力してください",
            maxLength: 500,
        };
    }
    return {
        ...base,
        label: "自由記述",
        placeholder: "入力してください",
        maxLength: 100,
    };
};

/**
 * 新規下書きフォームを生成する。
 * @returns {object}
 */
export const createEmptyDraft = () => {
    const now = new Date().toISOString();
    return {
        localId: createLocalId("draft"),
        title: "",
        description: "",
        expiryDays: DEFAULT_EXPIRY_DAYS,
        allowEdit: true,
        resultVisibility: RESULT_VISIBILITY.CREATOR,
        fields: [createDefaultField(FIELD_TYPES.DATE)],
        createdAt: now,
        updatedAt: now,
    };
};

/**
 * 保存されたテーマ（"dark" | "light"）を読み込む。
 * @returns {"dark" | "light"}
 */
export const getStoredTheme = () => {
    try {
        return window.localStorage.getItem(STORAGE_KEYS.THEME) === "light" ? "light" : "dark";
    } catch {
        return "dark";
    }
};

/**
 * テーマを保存し DOM に反映する。
 * @param {"dark" | "light"} theme
 */
export const setStoredTheme = (theme) => {
    const normalized = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", normalized);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        meta.setAttribute("content", normalized === "light" ? "#eaecef" : "#09090b");
    }
    try {
        window.localStorage.setItem(STORAGE_KEYS.THEME, normalized);
    } catch {
        // 無視
    }
};

/* =========================================================
 * 一時保存（下書き）
 * ========================================================= */
export const getDrafts = (discordId) => {
    const list = safeReadJson(`${STORAGE_KEYS.DRAFTS_PREFIX}${discordId}`, []);
    return Array.isArray(list) ? list : [];
};

export const getDraftById = (discordId, localId) => {
    return getDrafts(discordId).find((item) => item.localId === localId) ?? null;
};

export const saveDraft = (discordId, draft) => {
    const list = getDrafts(discordId);
    const updated = {
        ...draft,
        updatedAt: new Date().toISOString(),
    };
    const index = list.findIndex((item) => item.localId === updated.localId);
    if (index >= 0) {
        list[index] = updated;
    } else {
        list.unshift(updated);
    }
    list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    safeWriteJson(`${STORAGE_KEYS.DRAFTS_PREFIX}${discordId}`, list);
    return updated;
};

export const deleteDraft = (discordId, localId) => {
    const next = getDrafts(discordId).filter((item) => item.localId !== localId);
    safeWriteJson(`${STORAGE_KEYS.DRAFTS_PREFIX}${discordId}`, next);
};

/* =========================================================
 * 公開中のフォーム（ブラウザ側キャッシュ＋最新スナップショット）
 * ========================================================= */
export const getPublishedForms = (discordId) => {
    const list = safeReadJson(`${STORAGE_KEYS.PUBLISHED_PREFIX}${discordId}`, []);
    return Array.isArray(list) ? list : [];
};

export const getPublishedFormLocal = (discordId, formId) => {
    return getPublishedForms(discordId).find((item) => item.id === formId) ?? null;
};

export const upsertPublishedForm = (discordId, entry) => {
    const list = getPublishedForms(discordId);
    const index = list.findIndex((item) => item.id === entry.id);
    if (index >= 0) {
        list[index] = { ...list[index], ...entry };
    } else {
        list.unshift(entry);
    }
    list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    safeWriteJson(`${STORAGE_KEYS.PUBLISHED_PREFIX}${discordId}`, list);
};

export const removePublishedForm = (discordId, formId) => {
    const next = getPublishedForms(discordId).filter((item) => item.id !== formId);
    safeWriteJson(`${STORAGE_KEYS.PUBLISHED_PREFIX}${discordId}`, next);
};

/**
 * 公開中フォームの最新集計スナップショットをブラウザ側へ保存する。
 */
export const updatePublishedSnapshot = (discordId, formId, responses, profiles) => {
    const list = getPublishedForms(discordId);
    const index = list.findIndex((item) => item.id === formId);
    if (index < 0) {
        return;
    }
    list[index] = {
        ...list[index],
        snapshot: {
            capturedAt: new Date().toISOString(),
            responses,
            profiles,
        },
    };
    safeWriteJson(`${STORAGE_KEYS.PUBLISHED_PREFIX}${discordId}`, list);
};

/* =========================================================
 * 期限切れのフォーム（ブラウザ保存・集計スナップショット付き）
 * ========================================================= */
export const getExpiredForms = (discordId) => {
    const list = safeReadJson(`${STORAGE_KEYS.EXPIRED_PREFIX}${discordId}`, []);
    return Array.isArray(list) ? list : [];
};

export const getExpiredFormLocal = (discordId, formId) => {
    return getExpiredForms(discordId).find((item) => item.id === formId) ?? null;
};

export const movePublishedToExpired = (discordId, formRecord, snapshot = null, closedReason = "expired") => {
    removePublishedForm(discordId, formRecord.id);
    const expiredList = getExpiredForms(discordId).filter((item) => item.id !== formRecord.id);
    expiredList.unshift({
        ...formRecord,
        closedAt: new Date().toISOString(),
        closedReason,
        snapshot: snapshot ?? formRecord.snapshot ?? null,
    });
    safeWriteJson(`${STORAGE_KEYS.EXPIRED_PREFIX}${discordId}`, expiredList);
};

export const deleteExpiredForm = (discordId, formId) => {
    const next = getExpiredForms(discordId).filter((item) => item.id !== formId);
    safeWriteJson(`${STORAGE_KEYS.EXPIRED_PREFIX}${discordId}`, next);
};

/**
 * 期限を過ぎた公開中フォームを自動的に期限切れタブへ移行する。
 * @param {string} discordId
 * @returns {number} 移行件数
 */
export const reconcileExpiredForms = (discordId) => {
    const nowMs = Date.now();
    const published = getPublishedForms(discordId);
    const stillActive = [];
    const newlyExpired = [];

    for (const item of published) {
        if (Date.parse(item.expiresAt) <= nowMs) {
            newlyExpired.push(item);
        } else {
            stillActive.push(item);
        }
    }

    if (newlyExpired.length === 0) {
        return 0;
    }

    safeWriteJson(`${STORAGE_KEYS.PUBLISHED_PREFIX}${discordId}`, stillActive);
    const existingExpired = getExpiredForms(discordId);
    const existingIds = new Set(existingExpired.map((e) => e.id));
    const merged = [
        ...newlyExpired
            .filter((item) => !existingIds.has(item.id))
            .map((item) => ({
                ...item,
                closedAt: item.expiresAt,
                closedReason: "expired",
            })),
        ...existingExpired,
    ];
    safeWriteJson(`${STORAGE_KEYS.EXPIRED_PREFIX}${discordId}`, merged);
    return newlyExpired.length;
};

/* =========================================================
 * 最近使用したフォーム
 * ========================================================= */
export const getRecentForms = (discordId) => {
    const list = safeReadJson(`${STORAGE_KEYS.RECENT_PREFIX}${discordId}`, []);
    return Array.isArray(list) ? list : [];
};

export const recordRecentForm = (discordId, item) => {
    const list = getRecentForms(discordId).filter(
        (existing) => !(existing.id === item.id && existing.kind === item.kind),
    );
    list.unshift({
        id: item.id,
        title: item.title || "無題のフォーム",
        kind: item.kind,
        expiresAt: item.expiresAt ?? null,
        lastUsedAt: new Date().toISOString(),
    });
    safeWriteJson(`${STORAGE_KEYS.RECENT_PREFIX}${discordId}`, list.slice(0, MAX_RECENT_FORMS));
};

export const removeRecentForm = (discordId, id) => {
    const list = getRecentForms(discordId).filter((item) => item.id !== id);
    safeWriteJson(`${STORAGE_KEYS.RECENT_PREFIX}${discordId}`, list);
};

/**
 * ローカル情報のみで無効と判定できる「最近使用したフォーム」を整理して返す。
 * - 削除/公開済みの下書きを除外
 * - 期限切れでローカルスナップショットにも存在しない履歴を除外
 * @param {string} discordId
 * @returns {Array<object>}
 */
export const pruneLocalRecentForms = (discordId) => {
    const nowMs = Date.now();
    const list = getRecentForms(discordId);
    const kept = [];

    for (const item of list) {
        if (item.kind === "draft") {
            if (getDraftById(discordId, item.id)) {
                kept.push(item);
            }
            continue;
        }
        const isExpiredByTime = Boolean(item.expiresAt && Date.parse(item.expiresAt) <= nowMs);
        if (item.kind === "expired" || isExpiredByTime) {
            if (getExpiredFormLocal(discordId, item.id)) {
                kept.push({ ...item, kind: "expired" });
            }
            continue;
        }
        kept.push(item);
    }

    if (kept.length !== list.length) {
        safeWriteJson(`${STORAGE_KEYS.RECENT_PREFIX}${discordId}`, kept);
    }
    return kept;
};

/**
 * 既存フォーム定義を複製して新しい下書きオブジェクトを作成する。
 * @param {object} sourceForm
 * @returns {object}
 */
export const cloneFormAsDraft = (sourceForm) => {
    const now = new Date().toISOString();
    return {
        localId: createLocalId("draft"),
        title: sourceForm.title ? `${sourceForm.title} (コピー)` : "",
        description: sourceForm.description ?? "",
        expiryDays: sourceForm.expiryDays ?? DEFAULT_EXPIRY_DAYS,
        allowEdit: sourceForm.allowEdit !== false,
        resultVisibility: sourceForm.resultVisibility ?? RESULT_VISIBILITY.CREATOR,
        fields: Array.isArray(sourceForm.fields)
            ? sourceForm.fields.map((f) => ({ ...JSON.parse(JSON.stringify(f)), id: createLocalId("fld") }))
            : [],
        createdAt: now,
        updatedAt: now,
    };
};
