// Jazzbug on-device storage (IndexedDB). Progress, settings and the private bundle live here.
// Lick IDs are stable source-based strings (e.g. "wjd:PatMetheny_AllTheThingsYouAre:105-107").
(function () {
  'use strict';
  const DB_NAME = 'jazzbug';
  const DB_VERSION = 1;
  const STORES = ['progress', 'settings', 'bundles', 'notes'];
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((name) => { if (!db.objectStoreNames.contains(name)) db.createObjectStore(name); });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function tx(store, mode, fn) {
    return open().then((db) => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((v) => { out = v; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }

  const req2p = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

  const Store = {
    get: (store, key) => tx(store, 'readonly', (s) => req2p(s.get(key))),
    put: (store, key, value) => tx(store, 'readwrite', (s) => req2p(s.put(value, key))),
    del: (store, key) => tx(store, 'readwrite', (s) => req2p(s.delete(key))),
    clear: (store) => tx(store, 'readwrite', (s) => req2p(s.clear())),
    entries: (store) => tx(store, 'readonly', (s) => Promise.all([req2p(s.getAllKeys()), req2p(s.getAll())]).then(([k, v]) => k.map((key, i) => [key, v[i]]))),

    // Backup = progress + settings + notes. The private bundle is NOT included (it is re-importable from iCloud Drive).
    async makeBackup() {
      const [progress, settings, notes] = await Promise.all([Store.entries('progress'), Store.entries('settings'), Store.entries('notes')]);
      return { app: 'jazzbug', kind: 'backup', format: 1, exportedAt: new Date().toISOString(), progress, settings, notes };
    },
    async restoreBackup(data) {
      if (!data || data.app !== 'jazzbug' || data.kind !== 'backup') throw new Error('This file is not a Jazzbug backup.');
      if (data.format > 1) throw new Error('This backup was made by a newer Jazzbug. Update the app first.');
      for (const name of ['progress', 'settings', 'notes']) {
        const rows = Array.isArray(data[name]) ? data[name] : [];
        await Store.clear(name);
        for (const [k, v] of rows) await Store.put(name, k, v);
      }
      return { progress: (data.progress || []).length, notes: (data.notes || []).length };
    }
  };
  window.JBStore = Store;
})();
