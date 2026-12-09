const MIGRATION_FLAG = "tyhco.migration.nido.v1";

const LEGACY_LS_PREFIX = "nido.";

const LEGACY_DBS: { old: string; next: string; store: string }[] = [
  { old: "nido_autosave_v1", next: "tyhco_autosave_v1", store: "drafts" },
  { old: "nido_versions_v1", next: "tyhco_versions_v1", store: "versions" },
];

const LEGACY_WASM_CACHE = "nido-wasm-v1";
const NEW_WASM_CACHE = "tyhco-wasm-v1";
const LEGACY_CACHE_PREFIXES = ["nido-shell-", "nido-runtime-"];

function idbOpen(name: string, version: number, store: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(store)) {
        db.createObjectStore(store);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb"));
    req.onblocked = () => reject(new Error("idb bloqueada"));
  });
}

function idbDelete(name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

function idbCopyStore(oldDb: string, newDb: string, store: string): Promise<void> {
  return new Promise((resolve) => {
    const req = indexedDB.open(oldDb);
    req.onerror = () => resolve();
    req.onsuccess = () => {
      const src = req.result;
      if (!src.objectStoreNames.contains(store)) {
        src.close();
        resolve();
        return;
      }
      const tx = src.transaction(store, "readonly");
      const all = tx.objectStore(store).getAll();
      all.onsuccess = async () => {
        const records = all.result as object[];
        src.close();
        if (!records.length) {
          resolve();
          return;
        }
        try {
          const dst = await idbOpen(newDb, 1, store);
          await new Promise<void>((res, rej) => {
            const wtx = dst.transaction(store, "readwrite");
            const os = wtx.objectStore(store);
            for (const rec of records) {
              os.put(rec);
            }
            wtx.oncomplete = () => res();
            wtx.onerror = () => rej(wtx.error);
          });
          dst.close();
        } catch {
          /* continua igual */
        }
        resolve();
      };
      all.onerror = () => {
        src.close();
        resolve();
      };
    };
  });
}

async function migrateLocalStorage() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(LEGACY_LS_PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const next = `tyhco.${k.slice(LEGACY_LS_PREFIX.length)}`;
      if (localStorage.getItem(next) === null) {
        const v = localStorage.getItem(k);
        if (v !== null) localStorage.setItem(next, v);
      }
      localStorage.removeItem(k);
    }
  } catch {
    /* best-effort */
  }
}

async function migrateCaches() {
  if (!("caches" in window)) return;
  try {
    const names = await caches.keys();
    for (const name of names) {
      if (name === LEGACY_WASM_CACHE) {
        const src = await caches.open(name);
        const dst = await caches.open(NEW_WASM_CACHE);
        const reqs = await src.keys();
        for (const r of reqs) {
          const res = await src.match(r);
          if (res) await dst.put(r, res);
        }
        await caches.delete(name);
      } else if (LEGACY_CACHE_PREFIXES.some((p) => name.startsWith(p))) {
        await caches.delete(name);
      }
    }
  } catch {
    /* best-effort */
  }
}

export async function runBrandMigration(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if (localStorage.getItem(MIGRATION_FLAG)) return;
  } catch {
    /* continúa igual: el flag es solo una optimización */
  }
  await migrateLocalStorage();
  for (const { old, next, store } of LEGACY_DBS) {
    await idbCopyStore(old, next, store).then(() => idbDelete(old));
  }
  await migrateCaches();
  try {
    localStorage.setItem(MIGRATION_FLAG, "1");
  } catch {
    /* sin persistencia */
  }
}
