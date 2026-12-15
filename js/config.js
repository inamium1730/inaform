/**
 * Supabase 接続設定
 * GitHub Pages などの静的ホスティングでは公開用の URL と anon key のみを設定します。
 */
export const SUPABASE_URL = "https://cwcgukftnlzocfqxtpqi.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable__8LOwhiKQUNygHjH8g_yzQ_c8DI84Py";

/**
 * Supabase 接続情報がプレースホルダーではなく設定済みかを判定する。
 * @returns {boolean}
 */
export const isSupabaseConfigured = () => {
    const url = typeof SUPABASE_URL === "string" ? SUPABASE_URL.trim() : "";
    const key = typeof SUPABASE_ANON_KEY === "string" ? SUPABASE_ANON_KEY.trim() : "";
    return (
        url.length > 0 &&
        key.length > 0 &&
        !url.includes("your-project-id") &&
        !key.includes("your-supabase-anon-key")
    );
};
