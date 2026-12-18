import { isSupabaseConfigured } from "./config.js";
import {
    createDraftFromTemplate,
    createEmptyDraft,
    getDraftById,
    getExpiredFormLocal,
    getPublishedFormLocal,
    getStoredEditorDefaultRequired,
    getStoredMood,
    getStoredMotionMode,
    getStoredTheme,
    reconcileExpiredForms,
    recordRecentForm,
    setStoredEditorDefaultRequired,
    setStoredMotionMode,
    applyAndStoreTheme,
    upsertPublishedForm,
} from "./lib/local-store.js";
import {
    COLOR_THEMES,
    MOOD_OPTIONS,
    resolveMoodTone,
} from "./lib/themes.js";
import {
    consumePendingAuthQuery,
    fetchMyActiveForms,
    purgeExpiredFormsBestEffort,
    signOut,
    subscribeAuthChanges,
    syncCurrentUserProfile,
} from "./lib/supabase.js";
import { createSwitch, el, mountContent, showModal } from "./ui/dom.js";
import { initHoverRipple } from "./ui/hover-ripple.js";
import { createIcon } from "./ui/icons.js";
import { showToast } from "./ui/toast.js";
import { renderAnswerView } from "./views/answer-view.js";
import { openFormWorkspaceScreen } from "./views/form-workspace-view.js";
import { renderFormsView } from "./views/forms-view.js";
import { renderHomeView } from "./views/home-view.js";
import { renderLoginView } from "./views/login-view.js";
import { renderResultsView } from "./views/results-view.js";

const appState = {
    mood: getStoredMood(),
    theme: getStoredTheme(),
    motionMode: getStoredMotionMode(),
    isAuthReady: false,
    currentUser: null,
    activeTab: "home", // "home" | "forms"
    route: { name: "home" }, // home | forms | answer | results | expired-results
    isPopoverOpen: false,
};

const appRoot = document.getElementById("app");
const headerSlot = el("div", { style: { flexShrink: "0" } });
const tabsSlot = el("div", { style: { flexShrink: "0" } });
const mainSlot = el("main", { className: "app-main" });
const rootScrollBody = el("div", { className: "app-scroll-body" }, mainSlot);
const rootScreenEl = el("div", { className: "ina-screen" }, el("div", { className: "app-shell" }, headerSlot, tabsSlot, rootScrollBody));
const screenStackEl = el("div", { className: "ina-screen-viewport" }, rootScreenEl);
let shellMounted = false;
let popoverCloseTimer = null;
const screenStack = []; // { element: HTMLElement, onBack?: () => void, depth: number }
let suppressPopstateCount = 0;

const ensureShellMounted = () => {
    if (!appRoot || shellMounted) {
        return;
    }
    mountContent(appRoot, screenStackEl);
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

const getTopScreenBehind = () => {
    if (screenStack.length === 0) {
        return rootScreenEl;
    }
    return screenStack[screenStack.length - 1].element;
};

const popScreenVisualOnly = (onClosed) => {
    const entry = screenStack.pop();
    if (!entry) {
        onClosed?.();
        return null;
    }
    const underlyingEl = getTopScreenBehind();
    underlyingEl.classList.remove("ina-screen--underneath");
    entry.element.classList.remove("is-active");

    let cleaned = false;
    const finish = () => {
        if (cleaned) {
            return;
        }
        cleaned = true;
        entry.element.remove();
        onClosed?.();
    };

    entry.element.addEventListener(
        "transitionend",
        (event) => {
            if (event.target === entry.element) {
                finish();
            }
        },
        { once: true },
    );
    window.setTimeout(finish, 380);
    return entry;
};

const popScreen = (onClosed) => {
    const entry = popScreenVisualOnly(onClosed);
    if (entry && window.history.state?.inaScreenDepth === entry.depth) {
        suppressPopstateCount += 1;
        window.history.back();
    }
};

const clearAllOverlayScreens = () => {
    while (screenStack.length > 0) {
        const entry = screenStack.pop();
        entry?.element.remove();
    }
    rootScreenEl.classList.remove("ina-screen--underneath");
    if (window.history.state?.inaScreenDepth) {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
};

const pushScreen = ({ title, content, onBack }) => {
    ensureShellMounted();
    const underlyingEl = getTopScreenBehind();
    const depth = screenStack.length + 1;
    const zIndex = 50 + screenStack.length;

    window.history.pushState({ inaScreenDepth: depth }, "", window.location.href);

    const titleEl = el("h1", { className: "app-header__title" }, title);

    const screenHeader = el(
        "header",
        { className: "app-header" },
        el(
            "div",
            { className: "app-header__inner" },
            el(
                "div",
                { className: "app-header__brand" },
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-icon-btn ina-btn--ghost",
                        "aria-label": "戻る",
                        onClick: () => {
                            if (onBack) {
                                onBack();
                            } else {
                                popScreen();
                            }
                        },
                    },
                    createIcon("arrowLeft", 18),
                ),
                titleEl,
            ),
        ),
    );

    const overlayEl = el(
        "div",
        { className: "ina-screen ina-screen--overlay", style: { zIndex: String(zIndex) } },
        el(
            "div",
            { className: "app-shell" },
            screenHeader,
            el("div", { className: "app-scroll-body" }, el("main", { className: "app-main" }, content)),
        ),
    );

    screenStack.push({ element: overlayEl, onBack, depth });
    screenStackEl.appendChild(overlayEl);

    void overlayEl.offsetWidth;
    window.requestAnimationFrame(() => {
        if (!overlayEl.isConnected) {
            return;
        }
        underlyingEl.classList.add("ina-screen--underneath");
        overlayEl.classList.add("is-active");
    });

    return {
        setTitle: (nextTitle) => {
            titleEl.textContent = nextTitle;
        },
    };
};

const openWorkspace = (mode, formData, initialTab = "overview") => {
    const user = appState.currentUser;
    if (!user || !formData) {
        return;
    }
    appState.isPopoverOpen = false;
    openFormWorkspaceScreen({
        currentUser: user,
        mode,
        formData,
        initialTab,
        pushScreen,
        popScreen,
        onOpenWorkspace: (nextMode, nextData, nextTab = "overview") => {
            openWorkspace(nextMode, nextData, nextTab);
        },
        onOpenAnswer: (formId) => navigate({ name: "answer", formId }),
        onRefreshRoot: () => renderApp(),
    });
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

const openSettingsModal = (initialTab = "account") => {
    const user = appState.currentUser;
    if (!user) {
        return;
    }

    const SETTINGS_SECTIONS = [
        {
            heading: "情報",
            tabs: [{ id: "account", label: "アカウント" }],
        },
        {
            heading: "体験",
            tabs: [
                { id: "theme", label: "テーマ" },
                { id: "editor", label: "エディタ" },
                { id: "accessibility", label: "アクセシビリティ" },
            ],
        },
    ];

    const MOTION_OPTIONS = [
        {
            value: "default",
            label: "デフォルト",
            description: "システムの設定を参照します",
        },
        {
            value: "full",
            label: "フル",
            description: "すべてのアニメーションが再生されます",
        },
        {
            value: "minimal",
            label: "最小",
            description: "再生されるアニメーションが少なくなります",
        },
        {
            value: "off",
            label: "オフ",
            description: "アニメーションが完全に無効になります",
        },
    ];

    const buildSettingsPanel = (tabId, onLocalRerender) => {
        if (tabId === "account") {
            const avatar = user.avatarUrl
                ? el("img", {
                    src: user.avatarUrl,
                    alt: user.displayName,
                    className: "user-pill__avatar",
                    style: { width: "44px", height: "44px" },
                })
                : el(
                    "span",
                    { className: "user-pill__avatar", style: { width: "44px", height: "44px", fontSize: "15px" } },
                    user.displayName.slice(0, 1),
                );

            return el(
                "div",
                { className: "ina-container stack-md" },
                el(
                    "div",
                    { className: "row-wrap" },
                    avatar,
                    el(
                        "div",
                        { style: { minWidth: "0", flex: "1" } },
                        el(
                            "div",
                            { style: { fontWeight: "700", fontSize: "var(--ina-text-md)", overflow: "hidden", textOverflow: "ellipsis" } },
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
                                clearAllOverlayScreens();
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
            );
        }

        if (tabId === "theme") {
            const resolvedMood = resolveMoodTone(appState.mood);

            const createMoodCard = (moodOpt) => {
                const isSelected = appState.mood === moodOpt.id;
                return el(
                    "button",
                    {
                        type: "button",
                        "aria-pressed": isSelected ? "true" : "false",
                        className: `theme-card${isSelected ? " theme-card--selected" : ""}`,
                        onClick: () => {
                            appState.mood = moodOpt.id;
                            applyAndStoreTheme(appState.mood, appState.theme);
                            onLocalRerender();
                        },
                    },
                    el(
                        "span",
                        {
                            style: {
                                width: "44px",
                                height: "44px",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: "0",
                            },
                        },
                        createIcon(moodOpt.icon, 20),
                    ),
                    el("span", { className: "theme-card__name" }, moodOpt.name),
                );
            };

            const createColorThemeCard = (themeItem) => {
                const isSelected = appState.theme === themeItem.id;
                const variant = resolvedMood === "light" ? themeItem.light : themeItem.dark;
                return el(
                    "button",
                    {
                        type: "button",
                        "aria-pressed": isSelected ? "true" : "false",
                        className: `theme-card${isSelected ? " theme-card--selected" : ""}`,
                        onClick: () => {
                            appState.theme = themeItem.id;
                            applyAndStoreTheme(appState.mood, appState.theme);
                            onLocalRerender();
                        },
                    },
                    el(
                        "span",
                        {
                            className: "theme-swatch",
                            "aria-hidden": "true",
                            style: { backgroundColor: variant.primary },
                        },
                        el("span", {
                            className: "theme-swatch__inner",
                            style: { backgroundColor: variant.secondary },
                        }),
                    ),
                    el("span", { className: "theme-card__name" }, variant.name),
                );
            };

            return el(
                "div",
                { className: "stack-md" },
                el(
                    "section",
                    {},
                    el("h3", { className: "section-heading" }, "ムード"),
                    el(
                        "div",
                        { className: "ina-container" },
                        el("div", { className: "theme-grid" }, ...MOOD_OPTIONS.map(createMoodCard)),
                    ),
                ),
                el(
                    "section",
                    {},
                    el("h3", { className: "section-heading" }, "テーマ"),
                    el(
                        "div",
                        { className: "ina-container" },
                        el("div", { className: "theme-grid" }, ...COLOR_THEMES.map(createColorThemeCard)),
                    ),
                ),
            );
        }

        if (tabId === "editor") {
            return el(
                "div",
                { className: "ina-container" },
                el(
                    "div",
                    { className: "setting-row", style: { padding: "4px 0" } },
                    el(
                        "div",
                        {},
                        el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, "デフォルトで必須にする"),
                        el("div", { className: "muted-text" }, "質問要素を追加したときに、最初から必須回答をONにします。"),
                    ),
                    createSwitch({
                        checked: getStoredEditorDefaultRequired(),
                        label: "デフォルトで必須にする",
                        onChange: (next) => {
                            setStoredEditorDefaultRequired(next);
                        },
                    }),
                ),
            );
        }

        const currentOpt = MOTION_OPTIONS.find((o) => o.value === appState.motionMode) ?? MOTION_OPTIONS[0];
        let isDropdownOpen = false;
        let dropdownCloseTimer = null;
        const descEl = el("p", { className: "muted-text", style: { margin: "2px 0 0" } }, currentOpt.description);
        const triggerLabel = el("span", {}, currentOpt.label);
        const menuSlot = el("div");

        const closeDropdownAnimated = () => {
            if (!isDropdownOpen || dropdownCloseTimer !== null) {
                return;
            }
            const menuNode = menuSlot.querySelector(".ina-dropdown__menu");
            dropdownWrap.classList.remove("is-open");
            triggerBtn.setAttribute("aria-expanded", "false");
            if (!menuNode) {
                isDropdownOpen = false;
                mountContent(menuSlot);
                return;
            }
            menuNode.classList.add("is-closing");
            dropdownCloseTimer = window.setTimeout(() => {
                dropdownCloseTimer = null;
                isDropdownOpen = false;
                mountContent(menuSlot);
            }, 210);
        };

        const renderMenu = () => {
            dropdownWrap.classList.toggle("is-open", isDropdownOpen);
            triggerBtn.setAttribute("aria-expanded", isDropdownOpen ? "true" : "false");
            const selectedOpt = MOTION_OPTIONS.find((o) => o.value === appState.motionMode) ?? MOTION_OPTIONS[0];
            triggerLabel.textContent = selectedOpt.label;
            descEl.textContent = selectedOpt.description;

            if (!isDropdownOpen) {
                mountContent(menuSlot);
                return;
            }

            const menuEl = el(
                "div",
                {
                    className: "ina-container ina-container--compact ina-dropdown__menu",
                    onClick: (event) => event.stopPropagation(),
                },
                el(
                    "div",
                    {
                        className: "ina-group ina-group--vertical",
                        role: "listbox",
                    },
                    ...MOTION_OPTIONS.map((opt) => {
                        const isSelected = appState.motionMode === opt.value;
                        return el(
                            "button",
                            {
                                type: "button",
                                role: "option",
                                "aria-selected": isSelected ? "true" : "false",
                                className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
                                onClick: () => {
                                    appState.motionMode = opt.value;
                                    setStoredMotionMode(appState.motionMode);
                                    triggerLabel.textContent = opt.label;
                                    descEl.textContent = opt.description;
                                    const optionButtons = menuEl.querySelectorAll('[role="option"]');
                                    optionButtons.forEach((btn, idx) => {
                                        const itemOpt = MOTION_OPTIONS[idx];
                                        const active = itemOpt?.value === opt.value;
                                        btn.classList.toggle("ina-group-item--selected", active);
                                        btn.setAttribute("aria-selected", active ? "true" : "false");
                                    });
                                    closeDropdownAnimated();
                                },
                            },
                            el(
                                "div",
                                { style: { flex: "1", minWidth: "0" } },
                                el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)" } }, opt.label),
                                el(
                                    "div",
                                    {
                                        style: {
                                            fontSize: "11px",
                                            marginTop: "2px",
                                            opacity: isSelected ? "0.78" : "1",
                                            color: isSelected ? "inherit" : "var(--ina-on-primary-muted)",
                                        },
                                    },
                                    opt.description,
                                ),
                            ),
                            isSelected ? createIcon("check", 16) : null,
                        );
                    }),
                ),
            );
            mountContent(menuSlot, menuEl);
        };

        const triggerBtn = el(
            "button",
            {
                type: "button",
                className: "ina-dropdown__trigger",
                "aria-haspopup": "listbox",
                "aria-expanded": "false",
                "aria-label": "アニメーション効果",
                onClick: (event) => {
                    event.stopPropagation();
                    if (isDropdownOpen) {
                        closeDropdownAnimated();
                    } else {
                        if (dropdownCloseTimer !== null) {
                            window.clearTimeout(dropdownCloseTimer);
                            dropdownCloseTimer = null;
                        }
                        isDropdownOpen = true;
                        renderMenu();
                    }
                },
            },
            triggerLabel,
            el("span", { className: "ina-dropdown__chevron" }, createIcon("chevronDown", 16)),
        );

        const dropdownWrap = el("div", { className: "ina-dropdown" }, triggerBtn, menuSlot);

        const closeOnOutside = () => {
            if (!dropdownWrap.isConnected) {
                window.removeEventListener("click", closeOnOutside);
                return;
            }
            if (isDropdownOpen) {
                closeDropdownAnimated();
            }
        };
        window.addEventListener("click", closeOnOutside);

        return el(
            "div",
            { className: "ina-container stack-sm" },
            el("div", { style: { fontWeight: "700", fontSize: "var(--ina-text-xs)" } }, "アニメーション効果"),
            dropdownWrap,
        );
    };

    const isMobileSettings = () =>
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 768px)").matches;

    let activeSettingsTab = initialTab;
    const navSlot = el("div", { className: "settings-nav-pane" });
    const detailSlot = el("div", { className: "settings-detail-desktop" });
    const layoutEl = el("div", { className: "settings-layout" }, navSlot, detailSlot);

    const openMobileDetailScreen = (tab) => {
        const mobileDetailSlot = el("div");
        const renderMobilePanel = () => {
            mountContent(mobileDetailSlot, buildSettingsPanel(tab.id, renderMobilePanel));
        };
        renderMobilePanel();
        pushScreen({
            title: tab.label,
            content: mobileDetailSlot,
        });
    };

    const renderDesktopLayout = () => {
        const isMobile = isMobileSettings();
        const sectionNodes = SETTINGS_SECTIONS.map((section) =>
            el(
                "section",
                {},
                el("h2", { className: "section-heading" }, section.heading),
                el(
                    "div",
                    { className: "ina-group ina-group--vertical", role: "tablist" },
                    ...section.tabs.map((tab) => {
                        const isSelected = !isMobile && activeSettingsTab === tab.id;
                        return el(
                            "button",
                            {
                                type: "button",
                                role: "tab",
                                "aria-selected": isSelected ? "true" : "false",
                                className: `ina-group-item ina-group-item--interactive choice-item${isSelected ? " ina-group-item--selected" : ""}`,
                                style: { justifyContent: "space-between", fontWeight: "700", fontSize: "var(--ina-text-sm)" },
                                onClick: () => {
                                    activeSettingsTab = tab.id;
                                    if (isMobileSettings()) {
                                        openMobileDetailScreen(tab);
                                    } else {
                                        renderDesktopLayout();
                                    }
                                },
                            },
                            el("span", {}, tab.label),
                            el("span", { className: "settings-nav-chevron" }, createIcon("chevronRight", 16)),
                        );
                    }),
                ),
            ),
        );

        mountContent(navSlot, el("div", { className: "stack-md" }, ...sectionNodes));
        mountContent(detailSlot, buildSettingsPanel(activeSettingsTab, renderDesktopLayout));
    };

    renderDesktopLayout();
    pushScreen({
        title: "設定",
        content: layoutEl,
    });
};

const renderHeader = () => {
    const user = appState.currentUser;
    if (!user) {
        return null;
    }
    const isSubRoute =
        appState.route.name === "answer" ||
        appState.route.name === "results" ||
        appState.route.name === "expired-results";

    const backOrBrand = el(
        "div",
        { className: "app-header__brand" },
        isSubRoute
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
                style: {
                    padding: "0",
                    textAlign: "left",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                },
                onClick: () => navigate({ name: "home" }),
            },
            el("img", {
                src: "./assets/favicon.svg",
                alt: "",
                "aria-hidden": "true",
                style: { width: "22px", height: "22px", flexShrink: "0", display: "block" },
            }),
            el("span", {}, "Inaform"),
        ),
    );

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
                className: "user-popover",
                onClick: (event) => event.stopPropagation(),
            },
            el(
                "div",
                { className: "row-between" },
                el(
                    "div",
                    { className: "row-wrap", style: { minWidth: "0", flex: "1", flexWrap: "nowrap" } },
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
                            { style: { fontWeight: "700", fontSize: "var(--ina-text-sm)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                            user.displayName,
                        ),
                        el("div", { className: "muted-text" }, "Discord アカウント"),
                    ),
                ),
                el(
                    "button",
                    {
                        type: "button",
                        className: "ina-icon-btn ina-icon-btn--tonal",
                        "aria-label": "設定を開く",
                        title: "設定",
                        onClick: () => {
                            closePopoverAnimated();
                            openSettingsModal("account");
                        },
                    },
                    createIcon("settings", 18),
                ),
            ),
        )
        : null;

    return el(
        "header",
        { className: "app-header" },
        el(
            "div",
            { className: "app-header__inner" },
            backOrBrand,
            el("div", { className: "app-header__actions" }, userBtn, popover),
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
                el("span", {}, "作成したフォーム"),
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
            onEditDraft: (draftId) => {
                const draft = getDraftById(user.discordId, draftId);
                if (draft) {
                    openWorkspace("draft", draft, "overview");
                }
            },
            onOpenAnswer: (formId) => navigate({ name: "answer", formId }),
            onOpenResults: (formId) => {
                const pub = getPublishedFormLocal(user.discordId, formId);
                if (pub) {
                    openWorkspace("published", pub, "results");
                } else {
                    navigate({ name: "results", formId });
                }
            },
            onOpenExpiredResults: (formId) => {
                const exp = getExpiredFormLocal(user.discordId, formId);
                if (exp) {
                    openWorkspace("expired", exp, "results");
                }
            },
            onRefresh: () => renderApp(),
        });
    }

    return renderHomeView({
        currentUser: user,
        onCreateNew: (templateId = "blank") => {
            const draft = createDraftFromTemplate(templateId);
            openWorkspace("draft", draft, "overview");
        },
        onOpenRecent: (item) => {
            if (item.kind === "draft") {
                const exists = getDraftById(user.discordId, item.id);
                if (exists) {
                    openWorkspace("draft", exists, "overview");
                } else {
                    showToast("この下書きはすでに削除または公開されています。", "warning");
                }
                return;
            }
            if (item.kind === "expired" || (item.expiresAt && Date.parse(item.expiresAt) <= Date.now())) {
                const exp = getExpiredFormLocal(user.discordId, item.id);
                if (exp) {
                    openWorkspace("expired", exp, "overview");
                } else {
                    showToast("期限切れフォームの履歴が見つかりません。", "warning");
                }
                return;
            }
            const pub = getPublishedFormLocal(user.discordId, item.id);
            if (pub) {
                openWorkspace("published", pub, "overview");
            } else {
                navigate({ name: "results", formId: item.id });
            }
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
    if (suppressPopstateCount > 0) {
        suppressPopstateCount -= 1;
        return;
    }
    if (screenStack.length > 0) {
        const topEntry = screenStack[screenStack.length - 1];
        if (topEntry.onBack) {
            window.history.pushState({ inaScreenDepth: topEntry.depth }, "", window.location.href);
            topEntry.onBack();
        } else {
            popScreenVisualOnly();
        }
        return;
    }
    appState.route = parseRouteFromUrl();
    renderApp();
});

const bootstrap = async () => {
    initHoverRipple();
    applyAndStoreTheme(appState.mood, appState.theme);
    setStoredMotionMode(appState.motionMode);
    if (typeof window.matchMedia === "function") {
        window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => {
            if (appState.motionMode === "default") {
                setStoredMotionMode("default");
            }
        });
        window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
            if (appState.mood === "system") {
                applyAndStoreTheme(appState.mood, appState.theme);
            }
        });
    }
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
