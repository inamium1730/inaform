import {
    DEFAULT_EXPIRY_DAYS,
    FIELD_TYPES,
    MAX_RECENT_FORMS,
    RESULT_VISIBILITY,
    STORAGE_KEYS,
} from "../constants.js";
import { findColorThemeById, resolveMoodTone } from "./themes.js";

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
        required: getStoredEditorDefaultRequired(),
    };

    if (type === FIELD_TYPES.DATE) {
        return {
            ...base,
            label: "参加可能な日付を選択してください",
            allowMultiple: true,
            minDate: "",
            maxDate: "",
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
 * テンプレートIDから新規下書きフォームを生成する。
 * @param {"blank" | "attendance" | "schedule" | "date_poll"} [templateId]
 * @returns {object}
 */
export const createDraftFromTemplate = (templateId = "blank") => {
    const now = new Date().toISOString();
    const base = {
        localId: createLocalId("draft"),
        title: "",
        description: "",
        expiryDays: DEFAULT_EXPIRY_DAYS,
        allowEdit: true,
        resultVisibility: RESULT_VISIBILITY.CREATOR,
        fields: [],
        createdAt: now,
        updatedAt: now,
    };

    if (templateId === "attendance") {
        return {
            ...base,
            title: "出欠確認",
            description: "イベントへの参加可否をお知らせください。",
            fields: [
                {
                    id: createLocalId("fld"),
                    type: FIELD_TYPES.RADIO,
                    label: "参加可否",
                    description: "",
                    required: true,
                    options: ["参加", "遅れて参加・途中退出", "不参加"],
                    allowOther: false,
                },
                {
                    id: createLocalId("fld"),
                    type: FIELD_TYPES.TEXT,
                    label: "連絡事項・メモ",
                    description: "",
                    required: false,
                    placeholder: "遅れる時間や連絡事項があれば記入してください",
                    maxLength: 200,
                },
            ],
        };
    }

    if (templateId === "schedule") {
        return {
            ...base,
            title: "スケジュール確認",
            description: "参加可能な時間帯をカレンダーから選択してください。",
            fields: [
                {
                    id: createLocalId("fld"),
                    type: FIELD_TYPES.SCHEDULE,
                    label: "参加可能な日時",
                    description: "日付をタップし、時間帯をスライドして選択してください",
                    required: true,
                    allowMultiple: true,
                    minDate: "",
                    maxDate: "",
                },
                {
                    id: createLocalId("fld"),
                    type: FIELD_TYPES.TEXT,
                    label: "補足コメント",
                    description: "",
                    required: false,
                    placeholder: "調整にあたっての希望があれば記入してください",
                    maxLength: 200,
                },
            ],
        };
    }

    if (templateId === "date_poll") {
        return {
            ...base,
            title: "日程アンケート",
            description: "都合の良い日付をすべて選択してください。",
            fields: [
                {
                    id: createLocalId("fld"),
                    type: FIELD_TYPES.DATE,
                    label: "参加可能な日付",
                    description: "",
                    required: true,
                    allowMultiple: true,
                    minDate: "",
                    maxDate: "",
                },
                {
                    id: createLocalId("fld"),
                    type: FIELD_TYPES.TEXT,
                    label: "コメント",
                    description: "",
                    required: false,
                    placeholder: "希望や補足があれば記入してください",
                    maxLength: 200,
                },
            ],
        };
    }

    return base;
};

/**
 * 保存されたムード（"system" | "light" | "dark"、既定 "system"）を読み込む。
 * @returns {"system" | "light" | "dark"}
 */
export const getStoredMood = () => {
    try {
        const val = window.localStorage.getItem(STORAGE_KEYS.MOOD);
        if (val === "light" || val === "dark" || val === "system") {
            return val;
        }
        return "system";
    } catch {
        return "system";
    }
};

/**
 * 保存されたカラーテーマID（既定 "default"）を読み込む。
 * @returns {string}
 */
export const getStoredTheme = () => {
    try {
        const val = window.localStorage.getItem(STORAGE_KEYS.THEME);
        if (val && findColorThemeById(val)) {
            return val;
        }
        return "default";
    } catch {
        return "default";
    }
};

const CUSTOM_THEME_CSS_PROPS = [
    "--ina-primary",
    "--ina-secondary",
    "--ina-on-primary",
    "--ina-on-primary-muted",
    "--ina-on-secondary",
    "--ina-tone-0",
    "--ina-tone-1",
    "--ina-tone-2",
    "--ina-tone-3",
    "--ina-tone-4",
    "--ina-header-bg",
    "--ina-toast-bg",
    "--ina-toast-fg",
];

/**
 * ムードとテーマを組み合わせて保存し DOM に反映する。
 * @param {"system" | "light" | "dark"} mood
 * @param {string} themeId
 */
export const applyAndStoreTheme = (mood, themeId) => {
    const safeMood = mood === "light" || mood === "dark" ? mood : "system";
    const theme = findColorThemeById(themeId) ?? findColorThemeById("default");
    const resolvedTone = resolveMoodTone(safeMood);
    const variant = resolvedTone === "light" ? theme.light : theme.dark;

    const rootStyle = document.documentElement.style;
    for (const prop of CUSTOM_THEME_CSS_PROPS) {
        rootStyle.removeProperty(prop);
    }

    if (theme.id !== "default") {
        rootStyle.setProperty("--ina-primary", variant.primary);
        rootStyle.setProperty("--ina-secondary", variant.secondary);
        rootStyle.setProperty("--ina-on-primary", variant.onPrimary);
        rootStyle.setProperty("--ina-on-primary-muted", variant.onPrimaryMuted);
        rootStyle.setProperty("--ina-on-secondary", variant.onSecondary);
        rootStyle.setProperty("--ina-tone-0", variant.tones[0]);
        rootStyle.setProperty("--ina-tone-1", variant.tones[1]);
        rootStyle.setProperty("--ina-tone-2", variant.tones[2]);
        rootStyle.setProperty("--ina-tone-3", variant.tones[3]);
        rootStyle.setProperty("--ina-tone-4", variant.tones[4]);
        rootStyle.setProperty("--ina-header-bg", variant.headerBg);
        rootStyle.setProperty("--ina-toast-bg", variant.toastBg);
        rootStyle.setProperty("--ina-toast-fg", variant.toastFg);
    }

    document.documentElement.setAttribute("data-theme", resolvedTone);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        meta.setAttribute("content", variant.primary);
    }
    try {
        window.localStorage.setItem(STORAGE_KEYS.MOOD, safeMood);
        window.localStorage.setItem(STORAGE_KEYS.THEME, theme.id);
    } catch {
        // 無視
    }
};

/**
 * 保存されたアニメーション効果設定（"default" | "full" | "minimal" | "off"）を読み込む。
 * @returns {"default" | "full" | "minimal" | "off"}
 */
export const getStoredMotionMode = () => {
    try {
        const val = window.localStorage.getItem(STORAGE_KEYS.MOTION);
        if (val === "full" || val === "minimal" || val === "off") {
            return val;
        }
        return "default";
    } catch {
        return "default";
    }
};

/**
 * アニメーション効果設定を保存し、システム設定を考慮して DOM に反映する。
 * @param {"default" | "full" | "minimal" | "off"} mode
 */
export const setStoredMotionMode = (mode) => {
    const normalized = mode === "full" || mode === "minimal" || mode === "off" ? mode : "default";
    const prefersReduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const effective =
        normalized === "default" ? (prefersReduced ? "minimal" : "full") : normalized;

    document.documentElement.setAttribute("data-motion", normalized);
    document.documentElement.setAttribute("data-motion-effective", effective);
    try {
        window.localStorage.setItem(STORAGE_KEYS.MOTION, normalized);
    } catch {
        // 無視
    }
};

/**
 * エディタで質問追加時にデフォルトで必須にする設定を取得する。
 * @returns {boolean}
 */
export const getStoredEditorDefaultRequired = () => {
    try {
        if (typeof window === "undefined") {
            return false;
        }
        return window.localStorage.getItem(STORAGE_KEYS.EDITOR_DEFAULT_REQUIRED) === "true";
    } catch {
        return false;
    }
};

/**
 * エディタで質問追加時にデフォルトで必須にする設定を保存する。
 * @param {boolean} enabled
 */
export const setStoredEditorDefaultRequired = (enabled) => {
    try {
        window.localStorage.setItem(
            STORAGE_KEYS.EDITOR_DEFAULT_REQUIRED,
            enabled ? "true" : "false",
        );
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
        if (item.kind === "answered") {
            continue;
        }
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
