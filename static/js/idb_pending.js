/**
 * idb_pending.js — IndexedDB store for pending async attacks.
 * Allows game_battle_3d.js to recover attack IDs after a page reload
 * so the player gets confirmation of the Commander's review.
 */

const _IDB_NAME = 'gemmacure';
const _IDB_VER  = 1;
const _STORE    = 'pending_attacks';

function _openDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(_IDB_NAME, _IDB_VER);
        req.onupgradeneeded = e => {
            e.target.result.createObjectStore(_STORE, { keyPath: 'attackId' });
        };
        req.onsuccess = e => resolve(e.target.result);
        req.onerror   = e => reject(e.target.error);
    });
}

async function idbSavePending(attackId, sessionId, molName) {
    try {
        const db = await _openDb();
        await new Promise((res, rej) => {
            const tx = db.transaction(_STORE, 'readwrite');
            const req = tx.objectStore(_STORE).put({ attackId, sessionId, molName, savedAt: Date.now() });
            req.onsuccess = res;
            req.onerror   = rej;
        });
    } catch (e) {
        console.warn('[idb_pending] save failed:', e);
    }
}

async function idbClearPending(attackId) {
    try {
        const db = await _openDb();
        await new Promise((res, rej) => {
            const tx = db.transaction(_STORE, 'readwrite');
            const req = tx.objectStore(_STORE).delete(attackId);
            req.onsuccess = res;
            req.onerror   = rej;
        });
    } catch (e) {
        console.warn('[idb_pending] clear failed:', e);
    }
}

async function idbGetAllPending() {
    try {
        const db = await _openDb();
        return await new Promise((resolve) => {
            const tx  = db.transaction(_STORE, 'readonly');
            const req = tx.objectStore(_STORE).getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror   = ()  => resolve([]);
        });
    } catch (e) {
        return [];
    }
}

async function idbClearAll() {
    try {
        const db = await _openDb();
        await new Promise((res, rej) => {
            const tx = db.transaction(_STORE, 'readwrite');
            const req = tx.objectStore(_STORE).clear();
            req.onsuccess = res;
            req.onerror   = rej;
        });
    } catch (e) {
        console.warn('[idb_pending] clearAll failed:', e);
    }
}
