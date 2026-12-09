import {
  exportCompatibilityFile,
  isTauriRuntime,
  pickCompatibilitySavePath,
  writeBinaryFileLocal,
  writeTextFileLocal,
} from "./ipc";
import { base64ToBytes } from "./autosave";
import { fileNameStem } from "./fileImport";
import type { ModuleKind } from "./types";

export interface CompatibilityTable {
  name: string;
  columns: Array<{ name: string } | string>;
  rows: Array<Record<string, unknown> | unknown[]>;
}

export interface CompatibilityItem {
  title: string;
  body?: string;
  table?: unknown[][];
  png?: string;
  notes?: string;
}

export interface CompatibilityPayload {
  title: string;
  sourceModule: ModuleKind;
  markdown: string;
  tables: CompatibilityTable[];
  items: CompatibilityItem[];
  original?: unknown;
  svg?: string;
  png?: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function tableMatrix(table: CompatibilityTable): unknown[][] {
  const columns = table.columns.map((col, index) =>
    typeof col === "string" ? col : col.name || `Columna ${index + 1}`,
  );
  const headers = columns.length
    ? columns
    : Array.from(
        new Set(
          table.rows.flatMap((row) =>
            Array.isArray(row) ? [] : Object.keys(row),
          ),
        ),
      );
  return [
    headers,
    ...table.rows.map((row) =>
      Array.isArray(row) ? row : headers.map((name) => row[name]),
    ),
  ];
}

export function compatibilityTableCsv(table: CompatibilityTable): string {
  return tableMatrix(table)
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

function safeFilePart(name: string, fallback: string): string {
  return (
    name
      .replace(/\.(ccrboard|ccrbi)(\.json)?$/i, "")
      .replace(/[<>:"/\\|?*]+/g, "_")
      .replace(/\s+/g, " ")
      .trim() || fallback
  );
}

function targetExtension(path: string, fallback: string): string {
  const ext = path.split(/[\\/]/).pop()?.split(".").pop()?.toLowerCase() ?? "";
  return ext && ext !== path ? ext : fallback;
}

function withoutExtension(path: string): string {
  return path.replace(/\.[^.\\/]+$/i, "");
}

function buildHtml(payload: CompatibilityPayload): string {
  const tables = payload.tables
    .map((table) => {
      const matrix = tableMatrix(table);
      const headers = matrix[0] ?? [];
      const rows = matrix.slice(1, 101);
      return `<section><h2>${escapeHtml(table.name)}</h2><table><thead><tr>${headers
        .map((cell) => `<th>${escapeHtml(cell)}</th>`)
        .join("")}</tr></thead><tbody>${rows
        .map(
          (row) =>
            `<tr>${headers
              .map((_, index) => `<td>${escapeHtml(row[index])}</td>`)
              .join("")}</tr>`,
        )
        .join("")}</tbody></table></section>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(payload.title)}</title><style>
body{font-family:Inter,Segoe UI,sans-serif;margin:32px;background:#f7f4ec;color:#14171f}h1{color:#9D4EDD}
table{border-collapse:collapse;width:100%;margin:12px 0 32px;background:white}td,th{border:1px solid #d8d1c4;padding:8px;text-align:left}th{background:#14171f;color:white}pre{white-space:pre-wrap;background:white;padding:18px;border:1px solid #d8d1c4}
</style></head><body><h1>${escapeHtml(payload.title)}</h1><p>Copia compatible exportada desde Tyhco · CreativeCR.</p>${payload.svg ?? ""}${tables}<h2>Resumen</h2><pre>${escapeHtml(payload.markdown)}</pre></body></html>`;
}

function downloadBlob(name: string, data: string | Uint8Array, mime: string): void {
  const body = typeof data === "string" ? data : data.slice().buffer;
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
}

async function writeCsvSet(
  path: string,
  title: string,
  tables: CompatibilityTable[],
): Promise<string[]> {
  const output = tables.length
    ? tables
    : [{ name: "Contenido", columns: ["Título", "Contenido"], rows: [] }];
  const written: string[] = [];
  for (const [index, table] of output.entries()) {
    const csv = compatibilityTableCsv(table);
    const filename =
      output.length === 1
        ? path
        : `${withoutExtension(path)}-${safeFilePart(table.name, `tabla-${index + 1}`)}.csv`;
    if (isTauriRuntime()) {
      await writeTextFileLocal(filename, csv);
    } else {
      downloadBlob(filename.split(/[\\/]/).pop() || `${title}.csv`, csv, "text/csv;charset=utf-8");
    }
    written.push(filename);
  }
  return written;
}

/**
 * Saves a separate interoperable copy without changing the active .ccrbi/.ccrboard file.
 * Binary Office/PDF formats are generated by the real Tyhco engines in Tauri.
 */
export async function exportCompatibilityCopy(
  payload: CompatibilityPayload,
  preferredExt?: string,
): Promise<string[]> {
  const safeTitle = safeFilePart(payload.title, "copia-tyhco");
  let target = `${safeTitle}.${isTauriRuntime() ? (preferredExt ?? "docx") : (preferredExt ?? "html")}`;
  if (isTauriRuntime()) {
    const picked = await pickCompatibilitySavePath(safeTitle, preferredExt ?? "docx");
    if (!picked) return [];
    target = picked;
  }
  const ext = targetExtension(target, "docx");
  if (!/\.[^.\\/]+$/i.test(target)) target = `${target}.${ext}`;
  const payloadForEngine = {
    title: payload.title,
    sourceModule: payload.sourceModule,
    markdown: payload.markdown,
    tables: payload.tables,
    items: payload.items,
  };

  if (ext === "csv") return writeCsvSet(target, payload.title, payload.tables);

  const textual: Record<string, { content: string; mime: string }> = {
    json: {
      content: JSON.stringify(payload.original ?? payloadForEngine, null, 2),
      mime: "application/json;charset=utf-8",
    },
    md: { content: payload.markdown, mime: "text/markdown;charset=utf-8" },
    html: { content: buildHtml(payload), mime: "text/html;charset=utf-8" },
    svg: {
      content: payload.svg ?? "",
      mime: "image/svg+xml;charset=utf-8",
    },
  };
  if (ext in textual) {
    if (ext === "svg" && !payload.svg) {
      throw new Error("Este módulo no tiene una vista SVG para exportar.");
    }
    if (isTauriRuntime()) {
      await writeTextFileLocal(target, textual[ext].content);
    } else {
      downloadBlob(fileNameStem(target) + `.${ext}`, textual[ext].content, textual[ext].mime);
    }
    return [target];
  }
  if (ext === "png") {
    if (!payload.png) throw new Error("Este módulo no tiene una vista PNG para exportar.");
    const bytes = base64ToBytes(payload.png.split(",").pop() ?? payload.png);
    if (isTauriRuntime()) {
      await writeBinaryFileLocal(target, bytes);
    } else {
      downloadBlob(fileNameStem(target) + ".png", bytes, "image/png");
    }
    return [target];
  }
  await exportCompatibilityFile(target, payloadForEngine);
  return [target];
}
