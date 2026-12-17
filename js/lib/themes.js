/**
 * Ina UI ムード（system / light / dark）× テーマ（デフォルト + 7色）の直交定義
 * ムードが変わると同じ色系統でもライト／ダークに応じたトーンと名称に切り替わる。
 */

export const MOOD_OPTIONS = [
    { id: "system", name: "システム", icon: "monitor" },
    { id: "light", name: "ライト", icon: "sun" },
    { id: "dark", name: "ダーク", icon: "moon" },
];

export const COLOR_THEMES = [
    {
        id: "default",
        light: {
            name: "デフォルト",
            primary: "#eaecef",
            secondary: "#111114",
        },
        dark: {
            name: "デフォルト",
            primary: "#09090b",
            secondary: "#ffffff",
        },
    },
    {
        id: "rose",
        light: {
            name: "サクラ",
            primary: "#fcf0f4",
            secondary: "#be185d",
            onPrimary: "#240c16",
            onPrimaryMuted: "#784c5e",
            onSecondary: "#ffffff",
            tones: ["#fcf0f4", "#ffffff", "#f7e3ea", "#edd2dc", "#e2bfcd"],
            headerBg: "rgba(252, 240, 244, 0.88)",
            toastBg: "rgba(190, 24, 93, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "クリムゾン",
            primary: "#180a0f",
            secondary: "#ff8da3",
            onPrimary: "#fff0f3",
            onPrimaryMuted: "#b48a94",
            onSecondary: "#180a0f",
            tones: ["#180a0f", "#251219", "#331a23", "#43242f", "#542f3d"],
            headerBg: "rgba(24, 10, 15, 0.86)",
            toastBg: "rgba(255, 141, 163, 0.22)",
            toastFg: "#ffe6eb",
        },
    },
    {
        id: "teal",
        light: {
            name: "ミント",
            primary: "#ecf8f4",
            secondary: "#0f766e",
            onPrimary: "#0a2420",
            onPrimaryMuted: "#476e67",
            onSecondary: "#ffffff",
            tones: ["#ecf8f4", "#ffffff", "#dff1eb", "#cde6de", "#badbd0"],
            headerBg: "rgba(236, 248, 244, 0.88)",
            toastBg: "rgba(15, 118, 110, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "エメラルド",
            primary: "#071310",
            secondary: "#5eead4",
            onPrimary: "#ebfbf7",
            onPrimaryMuted: "#82a8a0",
            onSecondary: "#071310",
            tones: ["#071310", "#0f201b", "#172d26", "#213c34", "#2b4d43"],
            headerBg: "rgba(7, 19, 16, 0.86)",
            toastBg: "rgba(94, 234, 212, 0.20)",
            toastFg: "#dcfff8",
        },
    },
    {
        id: "blue",
        light: {
            name: "スカイ",
            primary: "#edf4fc",
            secondary: "#1d4ed8",
            onPrimary: "#0d1a36",
            onPrimaryMuted: "#4c5f82",
            onSecondary: "#ffffff",
            tones: ["#edf4fc", "#ffffff", "#e0ecfa", "#cfe0f5", "#bcd2ef"],
            headerBg: "rgba(237, 244, 252, 0.88)",
            toastBg: "rgba(29, 78, 216, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "ミッドナイト",
            primary: "#090e1a",
            secondary: "#82aaff",
            onPrimary: "#eef3ff",
            onPrimaryMuted: "#8d9bb8",
            onSecondary: "#090e1a",
            tones: ["#090e1a", "#111829", "#1a2338", "#242f4a", "#2f3d5e"],
            headerBg: "rgba(9, 14, 26, 0.86)",
            toastBg: "rgba(130, 170, 255, 0.22)",
            toastFg: "#e6eeff",
        },
    },
    {
        id: "violet",
        light: {
            name: "ラベンダー",
            primary: "#f3f0fc",
            secondary: "#6d28d9",
            onPrimary: "#1d1033",
            onPrimaryMuted: "#60507d",
            onSecondary: "#ffffff",
            tones: ["#f3f0fc", "#ffffff", "#e8e2f8", "#dad0f2", "#cabce9"],
            headerBg: "rgba(243, 240, 252, 0.88)",
            toastBg: "rgba(109, 40, 217, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "プラム",
            primary: "#120b1a",
            secondary: "#c49bff",
            onPrimary: "#f5efff",
            onPrimaryMuted: "#9e8cb8",
            onSecondary: "#120b1a",
            tones: ["#120b1a", "#1d1329", "#281b38", "#35254a", "#43305e"],
            headerBg: "rgba(18, 11, 26, 0.86)",
            toastBg: "rgba(196, 155, 255, 0.22)",
            toastFg: "#f2e8ff",
        },
    },
    {
        id: "amber",
        light: {
            name: "ハニー",
            primary: "#fcf5e8",
            secondary: "#b45309",
            onPrimary: "#291808",
            onPrimaryMuted: "#755a40",
            onSecondary: "#ffffff",
            tones: ["#fcf5e8", "#ffffff", "#f6ead6", "#ecdcc0", "#e1cca8"],
            headerBg: "rgba(252, 245, 232, 0.88)",
            toastBg: "rgba(180, 83, 9, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "アンバー",
            primary: "#161007",
            secondary: "#fbbf24",
            onPrimary: "#fef7e8",
            onPrimaryMuted: "#b09c7d",
            onSecondary: "#161007",
            tones: ["#161007", "#231a0d", "#302514", "#40311c", "#513f25"],
            headerBg: "rgba(22, 16, 7, 0.86)",
            toastBg: "rgba(251, 191, 36, 0.22)",
            toastFg: "#fff2cc",
        },
    },
    {
        id: "cyan",
        light: {
            name: "アイス",
            primary: "#ecf7fb",
            secondary: "#0369a1",
            onPrimary: "#0a2230",
            onPrimaryMuted: "#47697a",
            onSecondary: "#ffffff",
            tones: ["#ecf7fb", "#ffffff", "#dff0f7", "#cee5ef", "#bbd8e5"],
            headerBg: "rgba(236, 247, 251, 0.88)",
            toastBg: "rgba(3, 105, 161, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "オーシャン",
            primary: "#071218",
            secondary: "#67d7f7",
            onPrimary: "#ecf9fd",
            onPrimaryMuted: "#84a4b3",
            onSecondary: "#071218",
            tones: ["#071218", "#0e1e27", "#162b37", "#1f3a4a", "#294b5e"],
            headerBg: "rgba(7, 18, 24, 0.86)",
            toastBg: "rgba(103, 215, 247, 0.20)",
            toastFg: "#e0f7fe",
        },
    },
    {
        id: "green",
        light: {
            name: "セージ",
            primary: "#eef5ef",
            secondary: "#2b6b3e",
            onPrimary: "#0e2214",
            onPrimaryMuted: "#4b6b54",
            onSecondary: "#ffffff",
            tones: ["#eef5ef", "#ffffff", "#e2ede4", "#d1e2d4", "#bfd5c3"],
            headerBg: "rgba(238, 245, 239, 0.88)",
            toastBg: "rgba(43, 107, 62, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "フォレスト",
            primary: "#09130c",
            secondary: "#86efac",
            onPrimary: "#eefcf2",
            onPrimaryMuted: "#86a690",
            onSecondary: "#09130c",
            tones: ["#09130c", "#112016", "#192d20", "#223c2c", "#2d4d39"],
            headerBg: "rgba(9, 19, 12, 0.86)",
            toastBg: "rgba(134, 239, 172, 0.20)",
            toastFg: "#e2fce9",
        },
    },
];

/**
 * テーマID（"default" | 7色ID）を検索する。
 * @param {string} id
 * @returns {object | null}
 */
export const findColorThemeById = (id) => {
    return COLOR_THEMES.find((t) => t.id === id) ?? null;
};

/**
 * デフォルトの「システム」ムードが現在どちらのトーン（"light" | "dark"）に解決されるかを返す。
 * @returns {"light" | "dark"}
 */
export const getSystemSurfaceTone = () => {
    if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
    ) {
        return "dark";
    }
    return "light";
};

/**
 * ムード（"system" | "light" | "dark"）を実際のトーン（"light" | "dark"）へ解決する。
 * @param {string} mood
 * @returns {"light" | "dark"}
 */
export const resolveMoodTone = (mood) => {
    if (mood === "light" || mood === "dark") {
        return mood;
    }
    return getSystemSurfaceTone();
};
