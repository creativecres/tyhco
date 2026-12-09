import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "./ipc";
import type { BoardDocument, DocBlockDto, ModuleKind, SlideSummaryDto } from "./types";

export interface ImportedSheet {
  index: number;
  name: string;
  values: unknown[][];
  usedRows?: number;
  usedCols?: number;
  truncated?: boolean;
}

export interface ImportedSlide extends SlideSummaryDto {
  texts?: string[];
}

export interface ExtractedTable {
  name: string;
  columns: Array<{ name: string; dataType?: string }>;
  rows: unknown[][];
}

export interface WorkspaceFileExtract {
  path: string | null;
  fileName: string;
  module: ModuleKind;
  title: string;
  text?: string;
  blocks?: DocBlockDto[];
  sheets?: ImportedSheet[];
  slides?: ImportedSlide[];
  tables?: ExtractedTable[];
  board?: BoardDocument;
  document?: Record<string, unknown>;
  json?: unknown;
  sourceFormat?: "csv" | "json" | "text" | "office";
}

export const YIGUIRRO_EXTS = [
  "docx",
  "docm",
  "dotx",
  "dotm",
  "doc",
  "dot",
  "odt",
  "ott",
  "fodt",
  "rtf",
  "md",
  "markdown",
  "txt",
  "html",
  "htm",
  "tex",
  "latex",
] as const;
export const HORMIGA_EXTS = ["xlsx", "xls", "xlsb", "ods", "csv", "tsv", "sylk", "scjson"] as const;
export const TUCAN_EXTS = ["pptx", "potx", "ppsx", "ppt", "pot", "pps", "deckcraft"] as const;
export const BOARD_EXTS = ["ccrboard.json", "ccrboard", "json"] as const;
export const COLIBRI_EXTS = ["ccrbi.json", "ccrbi"] as const;

export const WORKSPACE_OPEN_ACCEPT = [
  ...YIGUIRRO_EXTS,
  ...HORMIGA_EXTS,
  ...TUCAN_EXTS,
  "ccrboard.json",
  "ccrboard",
  "ccrbi.json",
  "ccrbi",
  "json",
]
  .map((ext) => `.${ext}`)
  .join(",");

export function inferModuleFromFileName(fileName: string): ModuleKind | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".ccrboard.json") || lower.endsWith(".ccrboard")) return "board";
  if (lower.endsWith(".ccrbi.json") || lower.endsWith(".ccrbi")) return "colibri";
  const ext = lower.split(".").pop() ?? "";
  if ((YIGUIRRO_EXTS as readonly string[]).includes(ext)) return "yiguirro";
  if ((HORMIGA_EXTS as readonly string[]).includes(ext)) return "hormiga";
  if ((TUCAN_EXTS as readonly string[]).includes(ext)) return "tucan";
  return null;
}

export function isTextualImportFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return /\.(csv|tsv|json|md|markdown|txt|html|htm|tex|latex|scjson)$/i.test(lower);
}

export function fileNameStem(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() || fileName;
  return base
    .replace(/\.ccrboard\.json$/i, "")
    .replace(/\.ccrbi\.json$/i, "")
    .replace(/\.[^.]+$/i, "")
    .trim() || base;
}

export function unwrapPagePayload(raw: unknown): Record<string, unknown> {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const unwrapped = obj.result ?? obj.data ?? obj;
  return (unwrapped ?? {}) as Record<string, unknown>;
}

export async function extractWorkspaceFile(path: string): Promise<WorkspaceFileExtract> {
  if (!isTauriRuntime()) {
    throw new Error("La extracción por ruta solo está disponible en la app de escritorio.");
  }
  return invoke<WorkspaceFileExtract>("workspace_extract_file", { path });
}

export function normalizeTextExtract(fileName: string, text: string): WorkspaceFileExtract {
  const module = inferModuleFromFileName(fileName) ?? "yiguirro";
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  const sourceFormat =
    ext === "csv" || ext === "tsv" ? "csv" : ext === "json" || ext === "scjson" ? "json" : "text";
  return {
    path: null,
    fileName,
    module,
    title: fileNameStem(fileName),
    text,
    sourceFormat,
  };
}

export function extractFromJsonDocument(
  fileName: string,
  rawText: string,
  parsed: unknown,
  path: string | null = null,
): WorkspaceFileExtract {
  const record = (parsed ?? {}) as Record<string, unknown>;
  const boardCandidate = record as Partial<BoardDocument>;
  if (Array.isArray(boardCandidate.nodes)) {
    const board: BoardDocument = {
      schemaVersion: typeof boardCandidate.schemaVersion === "number" ? boardCandidate.schemaVersion : 2,
      title: typeof boardCandidate.title === "string" ? boardCandidate.title : fileNameStem(fileName),
      viewport: boardCandidate.viewport ?? { x: 0, y: 0, zoom: 1 },
      nodes: boardCandidate.nodes,
      edges: Array.isArray(boardCandidate.edges) ? boardCandidate.edges : [],
      strokes: Array.isArray(boardCandidate.strokes) ? boardCandidate.strokes : [],
    };
    return {
      path,
      fileName,
      module: "board",
      title: board.title,
      board,
      sourceFormat: "json",
    };
  }

  if (Array.isArray(record.tables) && Array.isArray(record.pages)) {
    const tables = record.tables as Array<Record<string, unknown>>;
    const projectTables: ExtractedTable[] = tables.flatMap((table, index) => {
      const columns = Array.isArray(table.columns)
        ? table.columns.map((col, columnIndex) => {
            const name = (col as Record<string, unknown>).name;
            return {
              name:
                typeof name === "string" && name.trim()
                  ? name.trim()
                  : `Columna ${columnIndex + 1}`,
              dataType:
                typeof (col as Record<string, unknown>).type === "string"
                  ? String((col as Record<string, unknown>).type)
                  : "text",
            };
          })
        : [];
      const rows = Array.isArray(table.rows)
        ? table.rows.map((row) => {
            if (Array.isArray(row)) return columns.map((_, columnIndex) => row[columnIndex]);
            const recordRow = (row ?? {}) as Record<string, unknown>;
            return columns.map((column) => recordRow[column.name]);
          })
        : [];
      if (!columns.length) return [];
      return [{
        name:
          typeof table.name === "string" && table.name.trim()
            ? table.name.trim()
            : `Tabla ${index + 1}`,
        columns,
        rows,
      }];
    });
    const summary = tables
      .map((table, index) => {
        const columns = Array.isArray(table.columns)
          ? table.columns
              .map((col) => String((col as Record<string, unknown>).name ?? ""))
              .filter(Boolean)
              .join(", ")
          : "";
        const rows = Array.isArray(table.rows) ? table.rows.length : 0;
        return `${index + 1}. ${String(table.name ?? `Tabla ${index + 1}`)} · ${rows} filas\nColumnas: ${columns}`;
      })
      .join("\n\n");
    return {
      path,
      fileName,
      module: "colibri",
      title:
        typeof record.title === "string" && record.title.trim()
          ? record.title
          : fileNameStem(fileName),
      text: summary || "Proyecto Colibrí sin tablas.",
      tables: projectTables,
      json: parsed,
      sourceFormat: "json",
    };
  }

  return {
    ...normalizeTextExtract(fileName, rawText),
    path,
    json: parsed,
  };
}

export function normalizeDocumentInspect(
  fileName: string,
  raw: unknown,
): WorkspaceFileExtract {
  const payload = unwrapPagePayload(raw);
  const rawBlocks = Array.isArray(payload.blocks) ? payload.blocks : [];
  const blocks: DocBlockDto[] = rawBlocks.map((item, index) => {
    const b = (item ?? {}) as Record<string, unknown>;
    const kindRaw = String(b.kind ?? b.type ?? "paragraph").toLowerCase();
    return {
      index: Number(b.index ?? index),
      kind: kindRaw === "table" ? "table" : "paragraph",
      text: String(b.text ?? b.plainText ?? b.plain ?? ""),
      style: typeof b.style === "string" ? b.style : typeof b.styleName === "string" ? b.styleName : null,
      rows: typeof b.rows === "number" ? b.rows : null,
      cols: typeof b.cols === "number" ? b.cols : null,
    };
  });
  const tables: ExtractedTable[] = rawBlocks.flatMap((item, index) => {
    const b = (item ?? {}) as Record<string, unknown>;
    const cells = Array.isArray(b.cells) ? (b.cells as unknown[][]) : [];
    if (!cells.length) return [];
    const width = Math.max(...cells.map((row) => (Array.isArray(row) ? row.length : 0)), 0);
    return [{
      name: `Tabla del bloque ${Number(b.index ?? index) + 1}`,
      columns: Array.from({ length: width }, (_, columnIndex) => ({
        name: `Columna ${columnIndex + 1}`,
        dataType: "text",
      })),
      rows: cells,
    }];
  });
  const text =
    typeof payload.text === "string"
      ? payload.text
      : blocks.map((b) => b.text).filter(Boolean).join("\n\n");
  return {
    path: null,
    fileName,
    module: "yiguirro",
    title:
      typeof payload.title === "string" && payload.title.trim()
        ? payload.title
        : fileNameStem(fileName),
    text,
    blocks,
    tables,
    document: payload,
    sourceFormat: "office",
  };
}

export function collectSlideImportShape(
  shape: unknown,
  texts: string[],
  tables: ExtractedTable[],
  slideLabel: string,
): void {
  const item = (shape ?? {}) as Record<string, unknown>;
  const text = typeof item.text === "string" ? item.text.trim() : "";
  if (text) texts.push(text);

  const table = (item.table ?? {}) as Record<string, unknown>;
  const cells = Array.isArray(table.cells) ? (table.cells as unknown[][]) : [];
  if (cells.length) {
    const width = Math.max(...cells.map((row) => (Array.isArray(row) ? row.length : 0)), 0);
    const shapeName =
      typeof item.name === "string" && item.name.trim() ? item.name : "Tabla";
    tables.push({
      name: `${slideLabel} · ${shapeName}`,
      columns: Array.from({ length: width }, (_, index) => ({
        name: `Columna ${index + 1}`,
        dataType: "text",
      })),
      rows: cells,
    });
  }

  const chart = (item.chart ?? {}) as Record<string, unknown>;
  const categories = Array.isArray(chart.categories) ? chart.categories : [];
  const series = Array.isArray(chart.series) ? chart.series : [];
  const width = Math.max(
    categories.length,
    ...series.map((s) => {
      const values = (s as Record<string, unknown>).values;
      return Array.isArray(values) ? values.length : 0;
    }),
    0,
  );
  if (width > 0 && series.length) {
    const columns = [
      { name: "Categoría", dataType: "text" },
      ...series.map((s, index) => {
        const rawName = (s as Record<string, unknown>).name;
        const base =
          typeof rawName === "string" && rawName.trim() ? rawName.trim() : "Serie";
        return {
          name: series.length > 1 ? `${base} ${index + 1}` : base,
          dataType: "number",
        };
      }),
    ];
    const rows = Array.from({ length: width }, (_, rowIndex) => [
      categories[rowIndex] ?? rowIndex + 1,
      ...series.map((s) => {
        const values = (s as Record<string, unknown>).values;
        return Array.isArray(values) ? values[rowIndex] ?? null : null;
      }),
    ]);
    const rawTitle = chart.title ?? item.name;
    const title =
      typeof rawTitle === "string" && rawTitle.trim() ? rawTitle.trim() : "Gráfico";
    tables.push({ name: `${slideLabel} · ${title}`, columns, rows });
  }

  const children = Array.isArray(item.children) ? item.children : [];
  children.forEach((child) => collectSlideImportShape(child, texts, tables, slideLabel));
}

export function normalizeDeckInspect(
  fileName: string,
  raw: unknown,
  tables: ExtractedTable[] = [],
): WorkspaceFileExtract {
  const payload = unwrapPagePayload(raw);
  const rawSlides = Array.isArray(payload.slides) ? payload.slides : [];
  const slides: ImportedSlide[] = rawSlides.map((item, index) => {
    const s = (item ?? {}) as Record<string, unknown>;
    const shapes = Array.isArray(s.shapes) ? s.shapes.length : 0;
    const texts = Array.isArray(s.texts) ? s.texts.map(String).filter(Boolean) : undefined;
    return {
      index: Number(s.index ?? index),
      id: Number(s.id ?? index + 1),
      title:
        typeof s.title === "string" && s.title.trim()
          ? s.title
          : `Diapositiva ${index + 1}`,
      notes: typeof s.notes === "string" ? s.notes : "",
      hidden: Boolean(s.hidden),
      shapeCount: Number(s.shapeCount ?? s.shape_count ?? shapes),
      ...(texts?.length ? { texts } : {}),
    };
  });
  return {
    path: null,
    fileName,
    module: "tucan",
    title:
      typeof payload.title === "string" && payload.title.trim()
        ? payload.title
        : fileNameStem(fileName),
    slides,
    tables,
    document: payload,
    sourceFormat: "office",
  };
}

export function normalizeSheets(
  fileName: string,
  documentPayload: unknown,
  sheets: ImportedSheet[],
): WorkspaceFileExtract {
  const payload = unwrapPagePayload(documentPayload);
  return {
    path: null,
    fileName,
    module: "hormiga",
    title:
      typeof payload.title === "string" && payload.title.trim()
        ? payload.title
        : fileNameStem(fileName),
    sheets,
    document: payload,
    sourceFormat: "office",
  };
}
