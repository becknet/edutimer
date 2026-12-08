const CACHE_NAME = "edutimer-cache-v13";
const ASSETS = [
    "/edutimer/",
    "/edutimer/index.html",
    "/edutimer/css/style.css",
    "/edutimer/script/script.js",
    "/edutimer/favicon.png",
    "/edutimer/manifest.json",
];
const UI_ASSETS = [
    "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css",
    "https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js",
    "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/bootstrap-icons.css",
    "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/fonts/bootstrap-icons.woff2?1fa40e8900654d2863d011707b9fb6f2",
    "https://cdn.jsdelivr.net/npm/bootstrap-icons@1.10.5/font/fonts/bootstrap-icons.woff?1fa40e8900654d2863d011707b9fb6f2",
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            await cache.addAll(ASSETS);
            await Promise.allSettled(UI_ASSETS.map((url) => cache.add(url)));
        })
    );
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET") return;

    event.respondWith(
        caches.match(request, { cacheName: CACHE_NAME }).then((cached) => {
            if (cached) return cached;
            return fetch(request)
                .then((response) => {
                    // Cache same-origin responses for reuse
                    const url = new URL(request.url);
                    const isUIAsset = UI_ASSETS.includes(url.href);
                    if ((isUIAsset && response.type === "opaque") ||
                        (response.ok && (isUIAsset || url.origin === self.location.origin))) {
                        const respClone = response.clone();
                        event.waitUntil(
                            caches.open(CACHE_NAME).then((cache) => cache.put(request, respClone))
                        );
                    }
                    return response;
                })
                .catch(() => cached) // fallback to any cached version if fetch fails
        })
    );
});
