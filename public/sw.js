/* Aoire service worker: a small app shell, nothing clever.
 *
 * - /api/ is network-first. A reply is kept for offline use only when it is a
 *   plain 200 that was not redirected.
 * - Cloudflare Access routes (/cdn-cgi/) are never touched, so a sign-in
 *   redirect can never be cached or replayed.
 * - Pages are network-first and fall back to the cached shell when offline.
 * - Everything else on this origin (scripts, styles, art) is served from the
 *   cache and refreshed in the background.
 *
 * Bump SHELL to drop old caches after a change to this file.
 */
const SHELL = "aoire-shell-v1";
const PRECACHE = ["/", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

/** Only a plain, final, successful reply is worth keeping. */
function keepable(response) {
  return response.status === 200 && response.type === "basic" && !response.redirected;
}

async function remember(request, response) {
  if (!keepable(response)) return;
  const cache = await caches.open(SHELL);
  await cache.put(request, response.clone());
}

async function networkFirst(request, fallbackKey) {
  try {
    const response = await fetch(request);
    // Navigations are kept under one key, so any route can open offline.
    await remember(fallbackKey ?? request, response);
    return response;
  } catch (error) {
    const cached = await caches.match(fallbackKey ?? request);
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cached = await caches.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      await remember(request, response);
      return response;
    })
    .catch(() => undefined);
  if (cached) return cached;
  const response = await refresh;
  return response ?? Response.error();
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/cdn-cgi/")) return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(request));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "/"));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});
