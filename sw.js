const CACHE_VERSION = "inaform-shell-v4";

const SHELL_ASSETS = [
    "./",
    "./index.html",
    "./manifest.webmanifest",
    "./css/ina-ui.css",
    "./css/app.css",
    "./assets/icon-512.svg",
    "./assets/icon-background.svg",
    "./assets/icon-foreground.svg",
    "./assets/favicon.svg",
    "./js/config.js",
    "./js/constants.js",
    "./js/main.js",
    "./js/lib/time-utils.js",
    "./js/lib/japanese-holidays.js",
    "./js/lib/selection-utils.js",
    "./js/lib/validation.js",
    "./js/lib/aggregator.js",
    "./js/lib/local-store.js",
    "./js/lib/themes.js",
    "./js/lib/supabase.js",
    "./js/ui/icons.js",
    "./js/ui/dom.js",
    "./js/ui/hover-ripple.js",
    "./js/ui/toast.js",
    "./js/ui/date-picker.js",
    "./js/ui/schedule-calendar.js",
    "./js/ui/form-renderer.js",
    "./js/views/login-view.js",
    "./js/views/home-view.js",
    "./js/views/forms-view.js",
    "./js/views/form-workspace-view.js",
    "./js/views/builder-view.js",
    "./js/views/answer-view.js",
    "./js/views/results-view.js",
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(CACHE_VERSION)
            .then((cache) => cache.addAll(SHELL_ASSETS))
            .then(() => self.skipWaiting()),
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) => key !== CACHE_VERSION)
                        .map((key) => caches.delete(key)),
                ),
            )
            .then(() => self.clients.claim()),
    );
});

self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET") {
        return;
    }

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
        return;
    }

    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_VERSION).then((cache) => cache.put("./index.html", copy));
                    }
                    return response;
                })
                .catch(() => caches.match("./index.html")),
        );
        return;
    }

    event.respondWith(
        fetch(request)
            .then((response) => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
                }
                return response;
            })
            .catch(() => caches.match(request)),
    );
});
