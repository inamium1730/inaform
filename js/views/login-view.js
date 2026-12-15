import { isSupabaseConfigured } from "../config.js";
import { signInWithDiscord } from "../lib/supabase.js";
import { el } from "../ui/dom.js";
import { createIcon } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

/**
 * 未ログイン時に表示する Discord ログイン案内画面。
 * @param {{ pendingFormId?: string | null }} options
 * @returns {HTMLElement}
 */
export const renderLoginView = ({ pendingFormId = null }) => {
    const configured = isSupabaseConfigured();

    const loginBtn = el(
        "button",
        {
            type: "button",
            className: "ina-btn ina-btn--primary ina-btn--lg",
            style: { width: "100%" },
            disabled: !configured,
            onClick: async () => {
                try {
                    loginBtn.disabled = true;
                    await signInWithDiscord();
                } catch (err) {
                    loginBtn.disabled = false;
                    showToast(err instanceof Error ? err.message : "ログインに失敗しました。", "error");
                }
            },
        },
        createIcon("discord", 20),
        el("span", {}, "Discord でログイン"),
    );

    const configNotice = !configured
        ? el(
              "div",
              { className: "warning-banner", style: { textAlign: "left" } },
              el("strong", {}, "Supabase が未設定です"),
              el(
                  "p",
                  { style: { margin: "6px 0 0" } },
                  "js/config.js に SUPABASE_URL と SUPABASE_ANON_KEY を設定し、README.md の手順に沿って Discord OAuth を有効化してください。",
              ),
          )
        : null;

    const pendingBanner = pendingFormId
        ? el(
              "div",
              { className: "ina-container ina-container--compact", style: { textAlign: "left" } },
              el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "共有フォームが指定されています"),
              el(
                  "p",
                  { className: "muted-text", style: { margin: "4px 0 0" } },
                  "Discord アカウントでログインすると、そのままフォームの回答・集計画面へ移動します。",
              ),
          )
        : null;

    return el(
        "div",
        { className: "login-hero stack-md" },
        el(
            "div",
            { className: "ina-container ina-container--spacious stack-md" },
            el(
                "div",
                {},
                el("div", { className: "login-hero__logo" }, createIcon("list", 28)),
                el("h1", { className: "page-title" }, "Inaform"),
                el(
                    "p",
                    { className: "muted-text", style: { marginTop: "8px", fontSize: "var(--ina-text-sm)" } },
                    "Discord アカウントでログインして、予定調整やアンケートフォームの作成・回答を行います。",
                ),
            ),
            pendingBanner,
            configNotice,
            loginBtn,
        ),
    );
};
