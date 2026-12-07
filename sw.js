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
 */
const CACHE = "d2l-offline-arena-v11";
const CORE = [
  "./", "./index.html", "./manifest.webmanifest", "./offline_shim.js", "./data/pool.json",
  "./static/images/icon-192.png", "./static/images/icon-512.png",
  "./agent_modes.js", "./agent_modes.css", "./tour.js", "./pipeline_loop.js",
  "./static/vendor/three.min.js", "./static/vendor/smiles-drawer.min.js",
  "./static/js/game_battle_3d.js", "./static/css/game_battle_3d.css",
];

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
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (/\/api\//.test(new URL(req.url).pathname)) return;   // shim's job

  e.respondWith((async () => {
    // The play modes are query strings on the same document (?mode=arena), so
    // a navigation must match the cached shell regardless of its search part --
    // otherwise a mode the user never visited online is a dead link offline.
    const nav = req.mode === "navigate";
    const hit = await caches.match(req, nav ? { ignoreSearch: true } : undefined);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === "basic") {
        (await caches.open(CACHE)).put(req, res.clone());
      }
      return res;
    } catch (err) {
      return hit || Response.error();
    }
  })());
});
