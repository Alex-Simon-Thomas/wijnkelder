// Offline support. Each release has its own complete cache, filled once on install and never
// written to again, so a launch never mixes files of two versions. A new version installs in
// the background and applies the next time the app opens, never mid-use.
importScripts("files.js");

// Bump on every release: a changed sw.js is what makes an installed app fetch the new files,
// and the new cache name lets the old one be cleared once the new version takes over.
const VERSION = "0.10.1";
const CACHE_PREFIX = "wijnkelder-";
const CACHE = `${CACHE_PREFIX}${VERSION}`;

// No network read trusts the browser's HTTP cache (GitHub Pages lets it keep files for
// 10 minutes), so a pushed version is picked up on the next online launch, not minutes later.
self.addEventListener("install", (event) => {
  const fresh = self.APP_FILES.map((f) => new Request(f, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)));
});

// Other apps on this github.io origin keep their caches here too, so only clear our own.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE))
      .then((old) => Promise.all(old.map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Reads only: caches.open would re-create this release's cache after a newer release
// deleted it, and a write could put a newer release's file into it.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(request, { cacheName: CACHE, ignoreSearch: true });
    if (cached) return cached;
    const response = await fetch(request, { cache: "no-cache" }).catch(() => undefined);
    if (response) return response;
    const shell = request.mode === "navigate" && await caches.match("./", { cacheName: CACHE });
    return shell || Response.error();
  })());
});
