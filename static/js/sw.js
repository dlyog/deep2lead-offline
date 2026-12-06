/**
 * Deep2Lead Service Worker — Phase 2 PWA
 * Strategy:
 *   /static/*  → cache-first (versioned URLs via ?v= ensure freshness after deploy)
 *   /api/*     → network-only (game data must be real-time)
 *   everything else → network-first with cache fallback
 */

const CACHE_NAME = 'gc-static-v4';

const PRECACHE_URLS = [
    '/static/css/style.css',
    '/static/css/game_battle_3d.css',
    '/static/css/molecule_designer.css',
    '/static/js/game_battle_3d.js',
    '/static/js/offline_game_engine.js',
    '/static/js/molecule_designer.js',
    '/static/js/idb_pending.js',
    '/static/vendor/three.min.js',
    '/static/vendor/smiles-drawer.min.js',
    '/static/vendor/chart.min.js',
    '/static/images/icon-192.png',
    '/static/images/icon-512.png',
];

// ── Install: pre-cache critical assets ──────────────────────────────────────
self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache =>
            Promise.allSettled(PRECACHE_URLS.map(url => cache.add(url).catch(() => null)))
        )
    );
});

// ── Activate: remove old caches ─────────────────────────────────────────────
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

// ── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);

    // Never intercept non-GET or cross-origin
    if (request.method !== 'GET' || url.origin !== location.origin) return;

    // API routes — always network-only, never cache
    if (url.pathname.startsWith('/api/')) return;

    // Auth routes — must reach the server directly so Set-Cookie from logout
    // is applied to the real browser cookie store, not the SW fetch context
    if (url.pathname.startsWith('/auth/')) return;

    // Static assets — cache-first
    // Versioned URLs (?v=hash) make cache invalidation automatic after deploy
    if (url.pathname.startsWith('/static/')) {
        event.respondWith(
            caches.match(request).then(cached => {
                if (cached) return cached;
                return fetch(request).then(resp => {
                    if (resp.ok) {
                        const clone = resp.clone();
                        caches.open(CACHE_NAME).then(c => c.put(request, clone));
                    }
                    return resp;
                }).catch(() => cached || new Response('', { status: 503 }));
            })
        );
        return;
    }

    // HTML pages — network-first, fall back to cache
    event.respondWith(
        fetch(request).then(resp => {
            if (resp.ok) {
                const clone = resp.clone();
                caches.open(CACHE_NAME).then(c => c.put(request, clone));
            }
            return resp;
        }).catch(() => caches.match(request).then(r => r || new Response('', { status: 503 })))
    );
});
