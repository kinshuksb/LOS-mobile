/* ==========================================================================
   LinguaOS service worker.

   Navigations are network-first so a new deploy is picked up immediately;
   static assets are cache-first with a background update. Anything that is
   not a same-origin GET is left to the network.
   ========================================================================== */

const VERSION = "2.1.0";
const CACHE = "linguaos-" + VERSION;

const PRECACHE = [
    "./",
    "index.html",
    "manifest.webmanifest",
    "css/tokens.css",
    "css/base.css",
    "css/desktop.css",
    "css/windows.css",
    "css/apps/paint.css",
    "css/apps/notes.css",
    "css/apps/files.css",
    "css/apps/browser.css",
    "css/apps/settings.css",
    "css/apps/deadstop.css",
    "css/mobile.css",
    "js/main.js",
    "js/core/config.js",
    "js/core/store.js",
    "js/core/i18n.js",
    "js/core/translit.js",
    "js/core/ime.js",
    "js/core/dom.js",
    "js/core/toast.js",
    "js/core/dialogs.js",
    "js/core/theme.js",
    "js/core/wallpaper.js",
    "js/core/fs.js",
    "js/core/speech.js",
    "js/core/tabbed.js",
    "js/core/windows.js",
    "js/core/taskbar.js",
    "js/core/desktop.js",
    "js/core/pwa.js",
    "js/apps/browser.js",
    "js/apps/youtube.js",
    "js/apps/paint.js",
    "js/apps/notes.js",
    "js/apps/files.js",
    "js/apps/deadstop.js",
    "js/apps/settings.js",
    "js/i18n/index.js",
    "js/i18n/en.js",
    "js/i18n/hi.js",
    "js/i18n/mr.js",
    "js/i18n/bn.js",
    "js/i18n/ta.js",
    "js/i18n/te.js",
    "assets/img/logo.png",
    "assets/img/avatar.png",
    "assets/img/youtube.png",
    "assets/img/icons/icon-192.png",
    "assets/img/icons/icon-512.png",
    "assets/img/icons/icon-maskable-512.png",
    "assets/img/icons/apple-touch-icon.png",
    "assets/img/wallpapers/wallpaper-1.jpg",
    "assets/img/wallpapers/wallpaper-2.jpg",
    "assets/img/wallpapers/wallpaper-3.jpg",
    "assets/img/wallpapers/wallpaper-4.jpg",
    "assets/fonts/inter-latin.woff2",
    "assets/fonts/outfit-latin.woff2",
    "assets/fonts/orbitron-latin.woff2",
    "games/deadstop/index.html",
    "games/deadstop/style.css",
    "games/deadstop/script.js"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE);

            /* Cache what exists; one missing file must not block install. */
            await Promise.allSettled(
                PRECACHE.map(async (url) => {
                    try {
                        const response = await fetch(url, { cache: "reload" });
                        if (response.ok) await cache.put(url, response);
                    } catch (error) {
                        /* offline during install, or a missing asset */
                    }
                })
            );

            await self.skipWaiting();
        })()
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        (async () => {
            const names = await caches.keys();
            await Promise.all(
                names
                    .filter((name) => name.startsWith("linguaos-") && name !== CACHE)
                    .map((name) => caches.delete(name))
            );

            if (self.registration.navigationPreload) {
                try {
                    await self.registration.navigationPreload.disable();
                } catch (error) {
                    /* optional API */
                }
            }

            await self.clients.claim();
        })()
    );
});

self.addEventListener("fetch", (event) => {
    const request = event.request;

    if (request.method !== "GET") return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === "navigate") {
        event.respondWith(networkFirst(request));
        return;
    }

    event.respondWith(cacheFirst(request));
});

async function networkFirst(request) {
    const cache = await caches.open(CACHE);

    try {
        const response = await fetch(request);
        if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => {});
        }
        return response;
    } catch (error) {
        return (
            (await cache.match(request)) ||
            (await cache.match("index.html")) ||
            new Response("LinguaOS is offline and this page was not cached.", {
                status: 503,
                headers: { "Content-Type": "text/plain; charset=utf-8" }
            })
        );
    }
}

async function cacheFirst(request) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);

    if (cached) {
        /* Refresh quietly for the next visit. */
        fetch(request)
            .then((response) => {
                if (response && response.ok) {
                    return cache.put(request, response);
                }
                return undefined;
            })
            .catch(() => {});
        return cached;
    }

    try {
        const response = await fetch(request);
        if (response && response.ok) {
            cache.put(request, response.clone()).catch(() => {});
        }
        return response;
    } catch (error) {
        return new Response("", { status: 504, statusText: "Offline" });
    }
}
