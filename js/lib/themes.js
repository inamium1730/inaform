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
    {
        id: "slate",
        light: {
            name: "スレート",
            primary: "#eef1f4",
            secondary: "#3e4c5e",
            onPrimary: "#141a21",
            onPrimaryMuted: "#5a6675",
            onSecondary: "#ffffff",
            tones: ["#eef1f4", "#ffffff", "#e3e8ee", "#d5dce5", "#c5ceda"],
            headerBg: "rgba(238, 241, 244, 0.88)",
            toastBg: "rgba(62, 76, 94, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "チャコールブルー",
            primary: "#0d1015",
            secondary: "#94a3b8",
            onPrimary: "#edf0f5",
            onPrimaryMuted: "#8792a1",
            onSecondary: "#0d1015",
            tones: ["#0d1015", "#161b23", "#202732", "#2b3442", "#374254"],
            headerBg: "rgba(13, 16, 21, 0.86)",
            toastBg: "rgba(148, 163, 184, 0.22)",
            toastFg: "#e6ecf5",
        },
    },
    {
        id: "taupe",
        light: {
            name: "リネン",
            primary: "#f4f1ec",
            secondary: "#5c5346",
            onPrimary: "#1f1c17",
            onPrimaryMuted: "#736b5e",
            onSecondary: "#ffffff",
            tones: ["#f4f1ec", "#ffffff", "#eae5dd", "#ddd6ca", "#cfc6b8"],
            headerBg: "rgba(244, 241, 236, 0.88)",
            toastBg: "rgba(92, 83, 70, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "エスプレッソ",
            primary: "#14110e",
            secondary: "#c7b8a5",
            onPrimary: "#f5f1ec",
            onPrimaryMuted: "#9c9184",
            onSecondary: "#14110e",
            tones: ["#14110e", "#1f1b17", "#2b2520", "#383029", "#463c33"],
            headerBg: "rgba(20, 17, 14, 0.86)",
            toastBg: "rgba(199, 184, 165, 0.22)",
            toastFg: "#f2ece4",
        },
    },
    {
        id: "olive",
        light: {
            name: "モス",
            primary: "#f1f3ec",
            secondary: "#4e5d3c",
            onPrimary: "#191e14",
            onPrimaryMuted: "#646f57",
            onSecondary: "#ffffff",
            tones: ["#f1f3ec", "#ffffff", "#e6e9df", "#d8ddd0", "#c9cfbf"],
            headerBg: "rgba(241, 243, 236, 0.88)",
            toastBg: "rgba(78, 93, 60, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "オリーブナイト",
            primary: "#10130c",
            secondary: "#a8b992",
            onPrimary: "#f0f3ec",
            onPrimaryMuted: "#8d997e",
            onSecondary: "#10130c",
            tones: ["#10130c", "#191e14", "#232a1d", "#2e3727", "#3b4632"],
            headerBg: "rgba(16, 19, 12, 0.86)",
            toastBg: "rgba(168, 185, 146, 0.22)",
            toastFg: "#eaf0e2",
        },
    },
    {
        id: "mauve",
        light: {
            name: "モーブ",
            primary: "#f5eff2",
            secondary: "#754c5e",
            onPrimary: "#24161c",
            onPrimaryMuted: "#785d69",
            onSecondary: "#ffffff",
            tones: ["#f5eff2", "#ffffff", "#ece2e7", "#dfd1d8", "#d1bfc8"],
            headerBg: "rgba(245, 239, 242, 0.88)",
            toastBg: "rgba(117, 76, 94, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "ダスクローズ",
            primary: "#150e12",
            secondary: "#cfa3b6",
            onPrimary: "#f6eef2",
            onPrimaryMuted: "#a38793",
            onSecondary: "#150e12",
            tones: ["#150e12", "#21171c", "#2e2027", "#3c2a33", "#4b3540"],
            headerBg: "rgba(21, 14, 18, 0.86)",
            toastBg: "rgba(207, 163, 182, 0.22)",
            toastFg: "#f5e6ed",
        },
    },
    {
        id: "dusk",
        light: {
            name: "ミスト",
            primary: "#eff2f5",
            secondary: "#475f75",
            onPrimary: "#131b24",
            onPrimaryMuted: "#5c6d7d",
            onSecondary: "#ffffff",
            tones: ["#eff2f5", "#ffffff", "#e3e8ee", "#d4dce5", "#c4cfdb"],
            headerBg: "rgba(239, 242, 245, 0.88)",
            toastBg: "rgba(71, 95, 117, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "スチール",
            primary: "#0e1217",
            secondary: "#9ab3c9",
            onPrimary: "#edf2f7",
            onPrimaryMuted: "#8696a6",
            onSecondary: "#0e1217",
            tones: ["#0e1217", "#161d25", "#202935", "#2b3746", "#374659"],
            headerBg: "rgba(14, 18, 23, 0.86)",
            toastBg: "rgba(154, 179, 201, 0.22)",
            toastFg: "#e4edf5",
        },
    },
    {
        id: "clay",
        light: {
            name: "クレイ",
            primary: "#f6efec",
            secondary: "#7d4a3a",
            onPrimary: "#261611",
            onPrimaryMuted: "#7d6057",
            onSecondary: "#ffffff",
            tones: ["#f6efec", "#ffffff", "#ede2dd", "#e0d1ca", "#d2bfb6"],
            headerBg: "rgba(246, 239, 236, 0.88)",
            toastBg: "rgba(125, 74, 58, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "テラコッタ",
            primary: "#160f0d",
            secondary: "#d4a394",
            onPrimary: "#f7efec",
            onPrimaryMuted: "#a68a82",
            onSecondary: "#160f0d",
            tones: ["#160f0d", "#221815", "#2f221d", "#3d2c26", "#4d3830"],
            headerBg: "rgba(22, 15, 13, 0.86)",
            toastBg: "rgba(212, 163, 148, 0.22)",
            toastFg: "#f7eae6",
        },
    },
    {
        id: "ash_violet",
        light: {
            name: "アッシュライラック",
            primary: "#f2f0f5",
            secondary: "#5e5273",
            onPrimary: "#1d1824",
            onPrimaryMuted: "#6c637a",
            onSecondary: "#ffffff",
            tones: ["#f2f0f5", "#ffffff", "#e7e4ed", "#dad5e3", "#cbc4d8"],
            headerBg: "rgba(242, 240, 245, 0.88)",
            toastBg: "rgba(94, 82, 115, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "スモーキーバイオレット",
            primary: "#110f16",
            secondary: "#b5a6cc",
            onPrimary: "#f2eff7",
            onPrimaryMuted: "#9289a1",
            onSecondary: "#110f16",
            tones: ["#110f16", "#1a1722", "#24202f", "#302a3e", "#3d364f"],
            headerBg: "rgba(17, 15, 22, 0.86)",
            toastBg: "rgba(181, 166, 204, 0.22)",
            toastFg: "#ece7f5",
        },
    },
    {
        id: "seaglass",
        light: {
            name: "シーグラス",
            primary: "#eef4f3",
            secondary: "#436661",
            onPrimary: "#131f1d",
            onPrimaryMuted: "#59706d",
            onSecondary: "#ffffff",
            tones: ["#eef4f3", "#ffffff", "#e2ecea", "#d3e2df", "#c2d6d2"],
            headerBg: "rgba(238, 244, 243, 0.88)",
            toastBg: "rgba(67, 102, 97, 0.86)",
            toastFg: "#ffffff",
        },
        dark: {
            name: "ディープティール",
            primary: "#0c1413",
            secondary: "#92bab4",
            onPrimary: "#edf5f4",
            onPrimaryMuted: "#829c98",
            onSecondary: "#0c1413",
            tones: ["#0c1413", "#14201e", "#1d2d2b", "#273c39", "#324d49"],
            headerBg: "rgba(12, 20, 19, 0.86)",
            toastBg: "rgba(146, 186, 180, 0.22)",
            toastFg: "#e2f0ee",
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
