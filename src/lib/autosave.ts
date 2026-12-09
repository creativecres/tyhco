import {
  autosaveDeleteDraft,
  autosaveListDrafts,
  autosaveReadDraft,
  autosaveWriteDraft,
  isTauriRuntime,
} from "./ipc";
import type { ModuleKind } from "./types";

export const AUTOSAVE_ENABLED_KEY = "tyhco.autosave.enabled.v1";
export const DRAFT_NOTICE_KEY = "tyhco.autosave.notice.v1";
export const MAX_BINARY_DRAFT_BYTES = 12 * 1024 * 1024;
const DB_NAME = "tyhco_autosave_v1";
const STORE_NAME = "drafts";
const LOCAL_PREFIX = "tyhco.autosave.draft.";

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface PaperAutosaveSnapshot {
  presetId: string;
  textureIntensity: number;
  sheetFormat: "a4" | "letter" | "compact";
  borderStyle: "none" | "editorial-hairline" | "double-frame";
  exportPaperColor: boolean;
  autoInkContrast: boolean;
}

export interface AutosaveDraft {
  key: string;
  sessionId: string;
  module: ModuleKind;
  title: string;
  path?: string | null;
  fileName?: string;
  updatedAt: string;
  content: string;
  contentFormat: "markdown" | "board-json" | "text" | "binary-base64";
  wordCount?: number;
  paperState?: PaperAutosaveSnapshot;
}

export interface AutosaveDraftSummary {
  key: string;
  sessionId: string;
  module: string;
  title: string;
  updatedAt: string;
  contentFormat: string;
}

export function getAutosaveEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const raw = window.localStorage.getItem(AUTOSAVE_ENABLED_KEY);
  return raw === null ? true : raw === "1";
}

export function setAutosaveEnabledStorage(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTOSAVE_ENABLED_KEY, enabled ? "1" : "0");
}

export function getDraftNoticeEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const raw = window.localStorage.getItem(DRAFT_NOTICE_KEY);
  return raw === null ? true : raw === "1";
}

export function setDraftNoticeEnabledStorage(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DRAFT_NOTICE_KEY, enabled ? "1" : "0");
}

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
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Error abriendo IndexedDB"));
  });
}

async function idbPut(draft: AutosaveDraft): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Error guardando en IndexedDB"));
    });
    db.close();
  } catch {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`${LOCAL_PREFIX}${draft.key}`, JSON.stringify(draft));
    }
  }
}

async function idbGet(key: string): Promise<AutosaveDraft | null> {
  try {
    const db = await openIdb();
    const res = await new Promise<AutosaveDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as AutosaveDraft | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("Error leyendo IndexedDB"));
    });
    db.close();
    if (res) return res;
  } catch {
    // Fallback below
  }
  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${key}`);
    if (raw) {
      try {
        return JSON.parse(raw) as AutosaveDraft;
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function idbList(): Promise<AutosaveDraft[]> {
  const out = new Map<string, AutosaveDraft>();
  try {
    const db = await openIdb();
    const items = await new Promise<AutosaveDraft[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as AutosaveDraft[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("Error listando IndexedDB"));
    });
    db.close();
    for (const item of items) {
      if (item?.key) out.set(item.key, item);
    }
  } catch {
    // Fallback below
  }
  if (typeof window !== "undefined") {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LOCAL_PREFIX)) {
        try {
          const parsed = JSON.parse(window.localStorage.getItem(k) ?? "") as AutosaveDraft;
          if (parsed?.key && !out.has(parsed.key)) out.set(parsed.key, parsed);
        } catch {
          // Ignore malformed entry
        }
      }
    }
  }
  return Array.from(out.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Error borrando IndexedDB"));
    });
    db.close();
  } catch {
    // Ignore
  }
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(`${LOCAL_PREFIX}${key}`);
  }
}

export function buildDraftKey(module: ModuleKind, sessionId: string, path?: string | null): string {
  if (path && path.trim().length > 0) {
    const safePath = path.replace(/[^a-zA-Z0-9_-]/g, "_").slice(-64);
    return `${module}_path_${safePath}`;
  }
  return `${module}_session_${sessionId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

export async function saveDraft(draft: AutosaveDraft): Promise<void> {
  await idbPut(draft);
  if (isTauriRuntime()) {
    await autosaveWriteDraft(draft.key, JSON.stringify(draft));
  }
  const { snapshotDraftVersion } = await import("./versions");
  snapshotDraftVersion(draft);
}

export async function loadDraft(key: string): Promise<AutosaveDraft | null> {
  if (isTauriRuntime()) {
    const raw = await autosaveReadDraft(key);
    if (raw) {
      try {
        return JSON.parse(raw) as AutosaveDraft;
      } catch {
        // Fallback to idb
      }
    }
  }
  return idbGet(key);
}

export async function listDrafts(): Promise<AutosaveDraftSummary[]> {
  if (isTauriRuntime()) {
    try {
      return await autosaveListDrafts();
    } catch {
      // Fallback
    }
  }
  const all = await idbList();
  return all.map((d) => ({
    key: d.key,
    sessionId: d.sessionId,
    module: d.module,
    title: d.title,
    updatedAt: d.updatedAt,
    contentFormat: d.contentFormat,
  }));
}

export async function findLatestDraftForModule(
  module: ModuleKind,
  excludeKey?: string,
): Promise<AutosaveDraft | null> {
  if (isTauriRuntime()) {
    const summaries = await autosaveListDrafts();
    const match = summaries.find((d) => d.module === module && d.key !== excludeKey);
    if (match) {
      return loadDraft(match.key);
    }
    return null;
  }
  const all = await idbList();
  return all.find((d) => d.module === module && d.key !== excludeKey) ?? null;
}

export async function deleteDraft(key: string): Promise<void> {
  await idbDelete(key);
  if (isTauriRuntime()) {
    await autosaveDeleteDraft(key);
  }
}

export interface InspectedParagraphBlock {
  index: number;
  type: "paragraph";
  style: string;
  text: string;
  list?: { num?: number; level?: number };
  sectionBreak?: boolean;
}

export interface InspectedTableBlock {
  index: number;
  type: "table";
  rows: number;
  cols: number;
  cells: string[][];
}

export type InspectedDocBlock = InspectedParagraphBlock | InspectedTableBlock;

export function parseInspectedBlocks(docInspect: unknown): InspectedDocBlock[] {
  if (!docInspect || typeof docInspect !== "object") return [];
  const rawBlocks = (docInspect as Record<string, unknown>).blocks;
  if (!Array.isArray(rawBlocks)) return [];

  const blocks: InspectedDocBlock[] = [];
  for (let i = 0; i < rawBlocks.length; i++) {
    const b = rawBlocks[i] as Record<string, unknown> | null;
    if (!b || typeof b !== "object") continue;
    const index = typeof b.index === "number" ? b.index : i;
    if (b.type === "table" && Array.isArray(b.cells)) {
      const cells: string[][] = b.cells.map((row) =>
        Array.isArray(row) ? row.map((c) => String(c ?? "")) : [],
      );
      blocks.push({
        index,
        type: "table",
        rows: typeof b.rows === "number" ? b.rows : cells.length,
        cols: typeof b.cols === "number" ? b.cols : (cells[0]?.length ?? 0),
        cells,
      });
    } else if (b.type === "paragraph") {
      blocks.push({
        index,
        type: "paragraph",
        style: typeof b.style === "string" ? b.style : "Normal",
        text: typeof b.text === "string" ? b.text : "",
        list:
          b.list && typeof b.list === "object"
            ? {
                num: typeof (b.list as Record<string, unknown>).num === "number"
                  ? ((b.list as Record<string, unknown>).num as number)
                  : undefined,
                level: typeof (b.list as Record<string, unknown>).level === "number"
                  ? ((b.list as Record<string, unknown>).level as number)
                  : undefined,
              }
            : undefined,
        sectionBreak: Boolean(b.sectionBreak),
      });
    }
  }
  return blocks;
}

export function formatParagraphMarkdown(block: InspectedParagraphBlock, textOverride?: string): string {
  const txt = (textOverride ?? block.text).replace(/\r\n/g, "\n");
  const trimmed = txt.trimEnd();
  if (!trimmed) return "";

  const st = block.style.toLowerCase();
  if (st === "title" || st === "heading1" || st === "heading 1" || st === "título") {
    return `# ${trimmed}`;
  }
  if (st === "subtitle" || st === "heading2" || st === "heading 2") {
    return `## ${trimmed}`;
  }
  if (st === "heading3" || st === "heading 3") {
    return `### ${trimmed}`;
  }
  if (st === "heading4" || st === "heading 4") {
    return `#### ${trimmed}`;
  }
  if (st === "heading5" || st === "heading 5") {
    return `##### ${trimmed}`;
  }
  if (st === "heading6" || st === "heading 6") {
    return `###### ${trimmed}`;
  }
  if (block.list && block.list.num) {
    const indent = "  ".repeat(Math.max(0, block.list.level ?? 0));
    return `${indent}- ${trimmed}`;
  }
  return trimmed;
}

export function formatTableMarkdown(cells: string[][]): string {
  if (cells.length === 0) return "";
  const colCount = Math.max(1, ...cells.map((r) => r.length));
  const normalizeRow = (r: string[]) =>
    Array.from({ length: colCount }, (_, idx) =>
      String(r[idx] ?? "")
        .replace(/\r?\n/g, " ")
        .replace(/\|/g, "\\|")
        .trim(),
    );

  const header = normalizeRow(cells[0]);
  const lines = [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
  ];
  for (let i = 1; i < cells.length; i++) {
    lines.push(`| ${normalizeRow(cells[i]).join(" | ")} |`);
  }
  return lines.join("\n");
}

export function inspectResultToMarkdown(docInspect: unknown): { markdown: string; wordCount: number } {
  const blocks = parseInspectedBlocks(docInspect);
  const parts: string[] = [];
  let plainWords = 0;

  for (const b of blocks) {
    if (b.type === "paragraph") {
      if (b.text.trim()) {
        plainWords += b.text.trim().split(/\s+/).length;
      }
      const md = formatParagraphMarkdown(b);
      if (md) parts.push(md);
      if (b.sectionBreak) parts.push("---");
    } else if (b.type === "table") {
      for (const row of b.cells) {
        for (const c of row) {
          if (c.trim()) plainWords += c.trim().split(/\s+/).length;
        }
      }
      const md = formatTableMarkdown(b.cells);
      if (md) parts.push(md);
    }
  }

  return { markdown: parts.join("\n\n"), wordCount: plainWords };
}
