import type { AutosaveDraft } from "./autosave";
import type { ModuleKind } from "./types";

export interface DocVersion {
  id: string;
  draftKey: string;
  sessionId: string;
  module: ModuleKind;
  title: string;
  savedAt: string;
  content: string;
  contentFormat: AutosaveDraft["contentFormat"];
  kind: "auto" | "manual";
}

const DB_NAME = "tyhco_versions_v1";
const STORE_NAME = "versions";
const MAX_VERSIONS_PER_DOC = 15;
const AUTO_MIN_GAP_MS = 2 * 60 * 1000;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB no disponible"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Error abriendo IndexedDB"));
  });
}

async function idbAll(): Promise<DocVersion[]> {
  const db = await openIdb();
  try {
    return await new Promise<DocVersion[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as DocVersion[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("Error listando versiones"));
    });
  } finally {
    db.close();
  }
}

async function idbPut(v: DocVersion): Promise<void> {
  const db = await openIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(v);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Error guardando versión"));
    });
  } finally {
    db.close();
  }
}

async function idbDelete(id: string): Promise<void> {
  const db = await openIdb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Error borrando versión"));
    });
  } finally {
    db.close();
  }
}

export async function listVersions(draftKey: string): Promise<DocVersion[]> {
  try {
    const all = await idbAll();
    return all
      .filter((v) => v.draftKey === draftKey)
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  } catch {
    return [];
  }
}

export async function getVersion(id: string): Promise<DocVersion | null> {
  try {
    const all = await idbAll();
    return all.find((v) => v.id === id) ?? null;
  } catch {
    return null;
  }
}

async function recordVersion(
  draft: AutosaveDraft,
  kind: DocVersion["kind"],
): Promise<void> {
  if (!draft.content) return;
  const existing = await listVersions(draft.key);
  const newest = existing[0];
  const now = Date.now();

  if (kind === "auto" && newest) {
    const newestTs = Date.parse(newest.savedAt);
    if (newest.content === draft.content) return;
    if (Number.isFinite(newestTs) && now - newestTs < AUTO_MIN_GAP_MS) return;
  }

  const savedAt = new Date(now).toISOString();
  await idbPut({
    id: `${draft.key}::${savedAt}`,
    draftKey: draft.key,
    sessionId: draft.sessionId,
    module: draft.module,
    title: draft.title,
    savedAt,
    content: draft.content,
    contentFormat: draft.contentFormat,
    kind,
  });

  const over = existing.length + 1 - MAX_VERSIONS_PER_DOC;
  if (over > 0) {
    await Promise.all(
      existing
        .slice(existing.length - over)
        .map((v) => idbDelete(v.id).catch(() => {})),
    );
  }
}

export function snapshotDraftVersion(draft: AutosaveDraft): void {
  void recordVersion(draft, "auto").catch(() => {});
}

export async function markVersionNow(draft: AutosaveDraft): Promise<void> {
  await recordVersion(draft, "manual");
}

export async function deleteVersion(id: string): Promise<void> {
  await idbDelete(id).catch(() => {});
}

export async function clearVersionsForDoc(draftKey: string): Promise<void> {
  const all = await listVersions(draftKey);
  await Promise.all(all.map((v) => idbDelete(v.id).catch(() => {})));
}
