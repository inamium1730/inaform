import { isSupabaseConfigured } from "./config.js";
import {
    createEmptyDraft,
    getDraftById,
    getStoredTheme,
    reconcileExpiredForms,
    recordRecentForm,
    saveDraft,
    setStoredTheme,
    upsertPublishedForm,
} from "./lib/local-store.js";
import {
    consumePendingAuthQuery,
    fetchMyActiveForms,
    purgeExpiredFormsBestEffort,
    signOut,
    subscribeAuthChanges,
    syncCurrentUserProfile,
} from "./lib/supabase.js";
import { el, mountContent } from "./ui/dom.js";
import { createIcon } from "./ui/icons.js";
import { showToast } from "./ui/toast.js";
import { renderAnswerView } from "./views/answer-view.js";
import { renderBuilderView } from "./views/builder-view.js";
import { openShareFormModal, renderFormsView } from "./views/forms-view.js";
import { renderHomeView } from "./views/home-view.js";
import { renderLoginView } from "./views/login-view.js";
import { renderResultsView } from "./views/results-view.js";

const appState = {
    theme: getStoredTheme(),
    isAuthReady: false,
    currentUser: null,
    activeTab: "home", // "home" | "forms"
    route: { name: "home" }, // home | forms | builder | answer | results | expired-results
    isPopoverOpen: false,
};

const appRoot = document.getElementById("app");
const headerSlot = el("div");
const tabsSlot = el("div");
const mainSlot = el("main", { className: "app-main" });
let shellMounted = false;
let popoverCloseTimer = null;

const ensureShellMounted = () => {
    if (!appRoot || shellMounted) {
        return;
    }
    const shell = el("div", { className: "app-shell" }, headerSlot, tabsSlot, mainSlot);
    mountContent(appRoot, shell);
    shellMounted = true;
};

const closePopoverAnimated = () => {
    if (!appState.isPopoverOpen) {
        return;
    }
    const popoverEl = headerSlot.querySelector(".user-popover");
    if (!popoverEl) {
        appState.isPopoverOpen = false;
        renderHeaderOnly();
        return;
    }
    if (popoverCloseTimer !== null) {
        return;
    }
    popoverEl.classList.add("is-closing");
    popoverCloseTimer = window.setTimeout(() => {
        popoverCloseTimer = null;
        appState.isPopoverOpen = false;
        renderHeaderOnly();
    }, 205);
};

const parseRouteFromUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const formId = params.get("form");
    const mode = params.get("mode");
    if (formId) {
        if (mode === "results") {
            return { name: "results", formId };
        }
        return { name: "answer", formId };
    }
    return { name: appState.activeTab === "forms" ? "forms" : "home" };
};

const updateUrlForRoute = (route) => {
    const base = window.location.pathname;
    if (route.name === "answer") {
        window.history.replaceState(null, "", `${base}?form=${encodeURIComponent(route.formId)}`);
    } else if (route.name === "results") {
        window.history.replaceState(null, "", `${base}?form=${encodeURIComponent(route.formId)}&mode=results`);
    } else if (window.location.search) {
        window.history.replaceState(null, "", base);
    }
};

const navigate = (route) => {
    appState.isPopoverOpen = false;
    if (popoverCloseTimer !== null) {
        window.clearTimeout(popoverCloseTimer);
        popoverCloseTimer = null;
    }
    if (route.name === "home" || route.name === "forms") {
        appState.activeTab = route.name;
    }
    appState.route = route;
    updateUrlForRoute(route);
    renderApp();
};

const syncActiveFormsFromServer = async (user) => {
    if (!user || !isSupabaseConfigured()) {
        return;
    }
    reconcileExpiredForms(user.discordId);
    try {
        const activeForms = await fetchMyActiveForms(user.discordId);
        for (const form of activeForms) {
            upsertPublishedForm(user.discordId, form);
        }
    } catch {
        // ネットワーク不良時はローカルキャッシュを継続利用
    }
    if (reconcileExpiredForms(user.discordId) > 0) {
        renderApp();
    }
};

const renderHeader = () => {
    const user = appState.currentUser;
    const isSubRoute =
        appState.route.name === "builder" ||
        appState.route.name === "answer" ||
        appState.route.name === "results" ||
        appState.route.name === "expired-results";

    const backOrBrand = el(
        "div",
        { className: "app-header__brand" },
        user && isSubRoute
            ? el(
                  "button",
                  {
                      type: "button",
                      className: "ina-icon-btn ina-icon-btn--tonal",
                      "aria-label": "戻る",
                      onClick: () => navigate({ name: appState.activeTab }),
                  },
                  createIcon("arrowLeft", 18),
              )
            : null,
        el(
            "button",
            {
                type: "button",
                className: "app-header__title",
                style: { padding: "0", textAlign: "left" },
                onClick: () => {
                    if (user) {
                        navigate({ name: "home" });
                    }
                },
            },
            "Inaform",
        ),
    );

    const themeBtn = el(
        "button",
        {
            type: "button",
            className: "ina-icon-btn ina-icon-btn--tonal",
            "aria-label": appState.theme === "dark" ? "ライトテーマへ切替" : "ダークテーマへ切替",
            title: appState.theme === "dark" ? "ライトテーマ" : "ダークテーマ",
            onClick: () => {
                appState.theme = appState.theme === "dark" ? "light" : "dark";
                setStoredTheme(appState.theme);
                renderHeaderOnly();
            },
        },
        createIcon(appState.theme === "dark" ? "sun" : "moon", 18),
    );

    let userNode = null;
    if (user) {
        const avatar = user.avatarUrl
            ? el("img", { src: user.avatarUrl, alt: user.displayName, className: "user-pill__avatar" })
            : el("span", { className: "user-pill__avatar" }, user.displayName.slice(0, 1));

        const userBtn = el(
            "button",
            {
                type: "button",
                className: "user-pill",
                "aria-expanded": appState.isPopoverOpen ? "true" : "false",
                onClick: (event) => {
                    event.stopPropagation();
                    if (appState.isPopoverOpen) {
                        closePopoverAnimated();
                    } else {
                        if (popoverCloseTimer !== null) {
                            window.clearTimeout(popoverCloseTimer);
                            popoverCloseTimer = null;
                        }
                        appState.isPopoverOpen = true;
                        renderHeaderOnly();
                    }
                },
            },
            avatar,
            el("span", { className: "user-pill__name" }, user.displayName),
        );

        const popover = appState.isPopoverOpen
            ? el(
                  "div",
                  {
                      className: "user-popover stack-sm",
                      onClick: (event) => event.stopPropagation(),
                  },
                  el(
                      "div",
                      { className: "row-wrap" },
                      user.avatarUrl
                          ? el("img", {
                                src: user.avatarUrl,
                                alt: user.displayName,
                                className: "user-pill__avatar",
                                style: { width: "36px", height: "36px" },
                            })
                          : el(
                                "span",
                                { className: "user-pill__avatar", style: { width: "36px", height: "36px" } },
                                user.displayName.slice(0, 1),
                            ),
                      el(
                          "div",
                          { style: { minWidth: "0", flex: "1" } },
                          el(
                              "div",
                              { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)", overflow: "hidden", textOverflow: "ellipsis" } },
                              user.displayName,
                          ),
                          el("div", { className: "muted-text" }, "Discord アカウント"),
                      ),
                  ),
                  el(
                      "button",
                      {
                          type: "button",
                          className: "ina-btn ina-btn--tonal",
                          style: { width: "100%" },
                          onClick: async () => {
                              try {
                                  await signOut();
                                  appState.currentUser = null;
                                  appState.isPopoverOpen = false;
                                  showToast("ログアウトしました。");
                                  renderApp();
                              } catch (err) {
                                  showToast(err instanceof Error ? err.message : "ログアウトに失敗しました。", "error");
                              }
                          },
                      },
                      createIcon("logOut", 16),
                      el("span", {}, "ログアウト"),
                  ),
              )
            : null;

        userNode = [userBtn, popover];
    }

    return el(
        "header",
        { className: "app-header" },
        el(
            "div",
            { className: "app-header__inner" },
            backOrBrand,
            el("div", { className: "app-header__actions" }, themeBtn, userNode),
        ),
    );
};

const renderTopTabs = () => {
    if (!appState.currentUser) {
        return null;
    }
    if (appState.route.name !== "home" && appState.route.name !== "forms") {
        return null;
    }

    return el(
        "div",
        { className: "app-tabs-wrap" },
        el(
            "div",
            { className: "ina-group ina-group--horizontal app-tabs", role: "tablist" },
            el(
                "button",
                {
                    type: "button",
                    role: "tab",
                    "aria-selected": appState.route.name === "home" ? "true" : "false",
                    className: `ina-group-item ina-group-item--interactive app-tab${appState.route.name === "home" ? " app-tab--active" : ""}`,
                    onClick: () => navigate({ name: "home" }),
                },
                createIcon("home", 16),
                el("span", {}, "ホーム"),
            ),
            el(
                "button",
                {
                    type: "button",
                    role: "tab",
                    "aria-selected": appState.route.name === "forms" ? "true" : "false",
                    className: `ina-group-item ina-group-item--interactive app-tab${appState.route.name === "forms" ? " app-tab--active" : ""}`,
                    onClick: () => navigate({ name: "forms" }),
                },
                createIcon("list", 16),
                el("span", {}, "フォーム"),
            ),
        ),
    );
};

const renderMainContent = () => {
    if (!appState.isAuthReady) {
        return el(
            "div",
            { className: "ina-container", style: { textAlign: "center", marginTop: "var(--ina-s-4p)" } },
            "認証状態を確認しています...",
        );
    }

    const user = appState.currentUser;
    if (!user) {
        const pendingFormId = new URLSearchParams(window.location.search).get("form");
        return renderLoginView({ pendingFormId });
    }

    reconcileExpiredForms(user.discordId);
    const route = appState.route;

    if (route.name === "builder") {
        const draft =
            (route.draftId && getDraftById(user.discordId, route.draftId)) ||
            saveDraft(user.discordId, createEmptyDraft());
        return renderBuilderView({
            currentUser: user,
            initialDraft: draft,
            onPublished: (publishedForm) => {
                upsertPublishedForm(user.discordId, publishedForm);
                recordRecentForm(user.discordId, {
                    id: publishedForm.id,
                    title: publishedForm.title,
                    kind: "published",
                    expiresAt: publishedForm.expiresAt,
                });
                navigate({ name: "forms" });
                openShareFormModal(publishedForm.id, publishedForm.title);
            },
            onCancel: () => navigate({ name: appState.activeTab }),
        });
    }

    if (route.name === "answer") {
        return renderAnswerView({
            formId: route.formId,
            currentUser: user,
            onOpenResults: (formId) => navigate({ name: "results", formId }),
            onGoHome: () => navigate({ name: "home" }),
        });
    }

    if (route.name === "results") {
        return renderResultsView({
            formId: route.formId,
            isExpiredSnapshot: false,
            currentUser: user,
            onBack: () => navigate({ name: "forms" }),
        });
    }

    if (route.name === "expired-results") {
        return renderResultsView({
            formId: route.formId,
            isExpiredSnapshot: true,
            currentUser: user,
            onBack: () => navigate({ name: "forms" }),
        });
    }

    if (route.name === "forms") {
        return renderFormsView({
            currentUser: user,
            onEditDraft: (draftId) => navigate({ name: "builder", draftId }),
            onOpenAnswer: (formId) => navigate({ name: "answer", formId }),
            onOpenResults: (formId) => navigate({ name: "results", formId }),
            onOpenExpiredResults: (formId) => navigate({ name: "expired-results", formId }),
            onRefresh: () => renderApp(),
        });
    }

    return renderHomeView({
        currentUser: user,
        onCreateNew: () => {
            const draft = saveDraft(user.discordId, createEmptyDraft());
            recordRecentForm(user.discordId, {
                id: draft.localId,
                title: "無題のフォーム",
                kind: "draft",
                expiresAt: null,
            });
            navigate({ name: "builder", draftId: draft.localId });
        },
        onOpenRecent: (item) => {
            if (item.kind === "draft") {
                const exists = getDraftById(user.discordId, item.id);
                if (exists) {
                    navigate({ name: "builder", draftId: item.id });
                } else {
                    showToast("この下書きはすでに削除または公開されています。", "warning");
                }
                return;
            }
            if (item.kind === "expired" || (item.expiresAt && Date.parse(item.expiresAt) <= Date.now())) {
                navigate({ name: "expired-results", formId: item.id });
                return;
            }
            navigate({ name: "answer", formId: item.id });
        },
        onRefresh: () => renderApp(),
    });
};

const renderHeaderOnly = () => {
    ensureShellMounted();
    mountContent(headerSlot, renderHeader());
};

const renderApp = () => {
    ensureShellMounted();
    mountContent(headerSlot, renderHeader());
    mountContent(tabsSlot, renderTopTabs());
    mountContent(mainSlot, renderMainContent());
};

window.addEventListener("click", () => {
    if (appState.isPopoverOpen) {
        closePopoverAnimated();
    }
});

window.addEventListener("popstate", () => {
    appState.route = parseRouteFromUrl();
    renderApp();
});

const bootstrap = async () => {
    setStoredTheme(appState.theme);
    renderApp();

    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {
            // 開発環境などで失敗しても動作継続
        });
    }

    const syncSession = async () => {
        try {
            const profile = await syncCurrentUserProfile();
            appState.currentUser = profile;
            if (profile) {
                const pendingSearch = consumePendingAuthQuery();
                if (pendingSearch && !window.location.search) {
                    window.history.replaceState(null, "", `${window.location.pathname}${pendingSearch}`);
                }
                appState.route = parseRouteFromUrl();
                void syncActiveFormsFromServer(profile);
            }
        } catch (err) {
            showToast(err instanceof Error ? err.message : "認証情報の同期に失敗しました。", "error");
        } finally {
            appState.isAuthReady = true;
            renderApp();
        }
    };

    if (isSupabaseConfigured()) {
        void purgeExpiredFormsBestEffort();
        subscribeAuthChanges(() => {
            void syncSession();
        });
    }
    await syncSession();
};

void bootstrap();
