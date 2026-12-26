const SHELL_VER = "20261226-sw12";
const SHELL_CACHE = `tyhco-shell-${SHELL_VER}`;
const RUNTIME_CACHE = `tyhco-runtime-${SHELL_VER}`;
const PRECACHE_URLS = ["/", "/index.html", "/manifest.webmanifest", "/tyhco-512.png"];
const MANAGED_PREFIXES = ["tyhco-shell-", "tyhco-runtime-"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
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
            .filter(
              (key) =>
                MANAGED_PREFIXES.some((prefix) => key.startsWith(prefix)) &&
                key !== SHELL_CACHE &&
                key !== RUNTIME_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname.startsWith("/dictionaries/")
  );
}

function isCacheableRoot(url) {
  return (
    url.pathname === "/index.html" ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/tyhco-512.png" ||
    url.pathname === "/og-tyhco.png" ||
    url.pathname === "/downloads.json"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Los motores WASM (/apps/) gestionan su propio CacheStorage (tyhco-wasm-v1)
  // desde boot.js — el SW no los intercepta para no duplicar ~35 MB.
  if (url.pathname.startsWith("/apps/")) return;

  // Instaladores/releases tampoco se cachean (binarios grandes).
  if (url.pathname.startsWith("/releases/")) return;

  // Navegación SPA: network-first, fallback al index cacheado (offline).
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", clone));
          }
          return response;
        })
        .catch(() =>
          caches.match("/index.html", { cacheName: SHELL_CACHE }).then(
            (cached) => cached || caches.match("/index.html"),
          ),
        ),
    );
    return;
  }

  // Assets hashados/estáticos: cache-first con llenado en runtime.
  if (isStaticAsset(url) || isCacheableRoot(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const clone = response.clone();
              void caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, clone));
            }
            return response;
          }),
      ),
    );
    return;
  }
});
