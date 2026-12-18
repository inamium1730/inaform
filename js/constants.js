/** 1日のミリ秒 */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** 15分スロットのミリ秒 */
export const QUARTER_HOUR_MS = 15 * 60 * 1000;

/** 有効期限日数設定（Supabase無料枠 500MB を踏まえた上限30日・既定7日） */
export const MIN_EXPIRY_DAYS = 1;
export const DEFAULT_EXPIRY_DAYS = 7;
export const MAX_EXPIRY_DAYS = 30;

/** 履歴保持上限 */
export const MAX_RECENT_FORMS = 15;

/** タイトル・テキスト制限 */
export const MAX_FORM_TITLE_LENGTH = 120;
export const MAX_FORM_DESCRIPTION_LENGTH = 1000;
export const MAX_FIELD_LABEL_LENGTH = 120;
export const MAX_FIELD_DESCRIPTION_LENGTH = 400;
export const DEFAULT_TEXT_MAX_LENGTH = 200;
export const DEFAULT_TEXTAREA_MAX_LENGTH = 2000;

/** ストレージキー */
export const STORAGE_KEYS = Object.freeze({
    MOOD: "inaform:mood",
    THEME: "inaform:theme",
    MOTION: "inaform:motion",
    EDITOR_DEFAULT_REQUIRED: "inaform:editor-default-required",
    PENDING_AUTH_QUERY: "inaform:pending-auth-query",
    DRAFTS_PREFIX: "inaform:drafts:",
    PUBLISHED_PREFIX: "inaform:published:",
    EXPIRED_PREFIX: "inaform:expired:",
    RECENT_PREFIX: "inaform:recent:",
});

/** 質問要素タイプ定義 */
export const FIELD_TYPES = Object.freeze({
    DATE: "date",
    SCHEDULE: "schedule",
    RADIO: "radio",
    CHECKBOX: "checkbox",
    SELECT: "select",
    TEXT: "text",
    TEXTAREA: "textarea",
});

/** 質問要素タイプの表示メタ情報 */
export const FIELD_TYPE_META = Object.freeze([
    {
        type: FIELD_TYPES.DATE,
        label: "日付",
        hint: "終日の日付を選択（複数選択・無回答許可可）",
    },
    {
        type: FIELD_TYPES.SCHEDULE,
        label: "スケジュール",
        hint: "日時範囲をドラッグ＆ズーム定規で選択",
    },
    {
        type: FIELD_TYPES.RADIO,
        label: "単一選択",
        hint: "1つを選択（その他自由記述に対応）",
    },
    {
        type: FIELD_TYPES.CHECKBOX,
        label: "複数選択",
        hint: "複数を選択（最小・最大数制限に対応）",
    },
    {
        type: FIELD_TYPES.SELECT,
        label: "プルダウン選択",
        hint: "選択肢が多い場合に省スペースで選択",
    },
    {
        type: FIELD_TYPES.TEXT,
        label: "記述式（短文）",
        hint: "1行のテキスト入力",
    },
    {
        type: FIELD_TYPES.TEXTAREA,
        label: "記述式（長文）",
        hint: "複数行のテキスト入力",
    },
]);

/** 集計結果の公開設定 */
export const RESULT_VISIBILITY = Object.freeze({
    CREATOR: "creator",
    RESPONDENTS: "respondents",
    PUBLIC: "public",
});

export const RESULT_VISIBILITY_OPTIONS = Object.freeze([
    {
        value: RESULT_VISIBILITY.CREATOR,
        label: "作成者のみ",
        description: "フォームの作成者だけが集計結果を閲覧できます",
    },
    {
        value: RESULT_VISIBILITY.RESPONDENTS,
        label: "回答済みのメンバーに公開",
        description: "回答を送信したユーザーに限り集計結果を閲覧できます",
    },
    {
        value: RESULT_VISIBILITY.PUBLIC,
        label: "リンクを知っている全員に公開",
        description: "回答前でもフォームリンクから集計結果を閲覧できます",
    },
]);

export const WEEKDAY_LABELS = Object.freeze(["日", "月", "火", "水", "木", "金", "土"]);
