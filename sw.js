/**
 * Service worker for the offline 3D build.
 *
 * Precaches only what a first paint needs, then runtime-caches the rest of
 * the bundle (4 MB of JS, CSS, textures and audio) as the game asks for it.
 * A single addAll over every asset would fail the whole install if one file
 * were missing, which is a bad trade for a bundle this size.
 *
 * API calls are never cached: the shim answers those in the page, and a
 * cached game response would replay the same molecule forever.
 *
 * Staleness
 * ---------
 * An offline-first app's worst failure is not being offline, it is being
 * permanently stuck on an old build. Three rules keep that from happening:
 *
 *   1. Navigations are NETWORK-FIRST. Online, you always get the current
 *      shell; offline, you fall back to the cached one. Cache-first here is
 *      what makes a rebuilt app keep serving last month's code.
 *   2. sw.js is never cached by us. If the worker could answer for its own
 *      script the browser would keep seeing identical bytes and would never
 *      update -- a lock-in with no way out from inside the page.
 *   3. activate deletes every cache that is not the current one, and the page
 *      can force a full purge by posting D2L_PURGE.
 */
const CACHE = "d2l-offline-arena-v12";
const CORE = [
  "./", "./index.html", "./manifest.webmanifest", "./offline_shim.js", "./data/pool.json",
  "./static/images/icon-192.png", "./static/images/icon-512.png",
  "./agent_modes.js", "./agent_modes.css", "./tour.js", "./pipeline_loop.js",
  "./app_update.js",
  "./static/vendor/three.min.js", "./static/vendor/smiles-drawer.min.js",
  "./static/js/game_battle_3d.js", "./static/css/game_battle_3d.css",
];

async function dropOtherCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Individually, so one missing file cannot fail the install.
    await Promise.all(CORE.map((u) => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    await dropOtherCaches();
    await self.clients.claim();
  })());
});

// The page's "Update app" control talks to us here. Deleting every cache from
// inside the worker is the only way to clear what the worker itself put there;
// the page then reloads and the next install repopulates from the network.
self.addEventListener("message", (e) => {
  const data = e.data || {};
  if (data.type !== "D2L_PURGE") return;
  e.waitUntil((async () => {
    for (const k of await caches.keys()) await caches.delete(k);
    const port = e.ports && e.ports[0];
    if (port) port.postMessage({ ok: true });
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (/\/api\//.test(url.pathname)) return;          // shim's job
  if (url.pathname.endsWith("/sw.js")) return;       // never ours to answer

  const isNav = req.mode === "navigate";

  e.respondWith((async () => {
    if (isNav) {
      // Network first. The play modes are query strings on the same document
      // (?mode=arena), so the cache fallback has to ignore the search part or
      // a mode the user never visited online is a dead link offline.
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          (await caches.open(CACHE)).put("./index.html", res.clone());
        }
        return res;
      } catch (err) {
        return (await caches.match(req, { ignoreSearch: true }))
            || (await caches.match("./index.html"))
            || Response.error();
      }
    }

    // Assets stay cache-first: they are hashed or versioned, and going to the
    // network for every texture would make the app feel broken on a slow link.
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === "basic") {
        (await caches.open(CACHE)).put(req, res.clone());
      }
      return res;
    } catch (err) {
      return Response.error();
    }
  })());
});
