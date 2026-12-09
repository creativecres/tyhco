import { invoke } from "@tauri-apps/api/core";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { MODULES_META } from "./icons";
import type {
  BoardDocument,
  BoardEdge,
  BoardNode,
  BoardNodeKind,
  BoardStroke,
  CellDto,
  ChecklistItem,
  CommandDescriptor,
  DeckMetaDto,
  DocBlockDto,
  DocsInspectDto,
  EChartsChartDto,
  JsonRpcRequest,
  JsonRpcResponse,
  McpTelemetryEvent,
  McpToolDef,
  ModuleKind,
  PlacedShapeDto,
  RecentEntry,
  RuntimeMode,
  SessionSummary,
  SheetMetaDto,
  ViewportSliceDto,
} from "./types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function getRuntimeMode(): RuntimeMode {
  return isTauriRuntime() ? "tauri" : "browser-preview";
}

export function renderFrameUrl(
  kind: "docs" | "slides",
  sessionId: string,
  index: number,
  opts?: { scale?: number; dark?: boolean; edit?: boolean; rev?: number },
): string {
  const params = new URLSearchParams();
  if (opts?.scale !== undefined) params.set("scale", String(opts.scale));
  if (opts?.dark !== undefined) params.set("dark", opts.dark ? "1" : "0");
  if (opts?.edit !== undefined) params.set("edit", opts.edit ? "1" : "0");
  if (opts?.rev !== undefined) params.set("rev", String(opts.rev));

  const isWindows =
    typeof navigator !== "undefined" && navigator.userAgent.toLowerCase().includes("windows");
  const origin = isWindows ? "http://ccr.localhost" : "ccr://render";
  const prefix = isWindows ? `/render/${kind}` : `/${kind}`;
  return `${origin}${prefix}/${encodeURIComponent(sessionId)}/${index}?${params.toString()}`;
}

export function formatIpcError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === "string") return rec.message;
  }
  if (err instanceof Error) return err.message;
  return "Error desconocido en la estación";
}

// ---------------------------------------------------------------------------
// Browser Preview Stores (permite probar los 4 editores en http://localhost:1420)
// ---------------------------------------------------------------------------

const previewSessions: SessionSummary[] = [];
let previewActiveId: string | null = null;
const previewTelemetry: McpTelemetryEvent[] = [
  {
    id: "preview-init",
    timestamp: new Date().toISOString(),
    method: "initialize",
    tool: null,
    ok: true,
    durationMs: 1,
    summary: "Estación en modo vista previa web (usa `npx tauri dev` para motores Rust nativos)",
  },
];

// --- Preview Yigüirro ---
interface PreviewDocState {
  blocks: DocBlockDto[];
  undo: DocBlockDto[][];
  redo: DocBlockDto[][];
  revision: number;
}
const previewDocs = new Map<string, PreviewDocState>();

function ensurePreviewDoc(sessionId: string): PreviewDocState {
  let doc = previewDocs.get(sessionId);
  if (!doc) {
    doc = {
      blocks: [
        {
          index: 0,
          kind: "paragraph",
          text: "Informe Técnico — Estación CreativeCR Workspace",
          style: "Heading1",
          rows: null,
          cols: null,
        },
        {
          index: 1,
          kind: "paragraph",
          text: "Yigüirro opera sobre wordcraft-engine con paginación determinista vello_cpu y modo redacción híbrido sincronizado bloque a bloque.",
          style: null,
          rows: null,
          cols: null,
        },
        {
          index: 2,
          kind: "paragraph",
          text: "Edita este texto libremente en el panel izquierdo o ejecuta comandos con Ctrl+K.",
          style: null,
          rows: null,
          cols: null,
        },
      ],
      undo: [],
      redo: [],
      revision: 1,
    };
    previewDocs.set(sessionId, doc);
  }
  return doc;
}

// --- Preview Hormiga ---
interface PreviewSheet {
  name: string;
  inputs: Map<string, string>;
  boldCells: Set<string>;
  italicCells: Set<string>;
  charts: Array<{ id: number; title: string; kind: string; range: string }>;
}
interface PreviewWorkbookState {
  sheets: PreviewSheet[];
  activeSheet: number;
  undo: PreviewSheet[][];
  redo: PreviewSheet[][];
}
const previewWorkbooks = new Map<string, PreviewWorkbookState>();

function colNameToIdx(col: string): number {
  let n = 0;
  for (let i = 0; i < col.length; i++) {
    n = n * 26 + (col.charCodeAt(i) - 64);
  }
  return n - 1;
}

export function idxToColName(idx: number): string {
  let n = idx + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseA1(a1: string): { row: number; col: number } | null {
  const m = /^([A-Za-z]+)(\d+)$/.exec(a1.trim());
  if (!m) return null;
  return { row: Math.max(0, Number(m[2]) - 1), col: colNameToIdx(m[1].toUpperCase()) };
}

function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

function evalPreviewCell(
  sheet: PreviewSheet,
  row: number,
  col: number,
  visited = new Set<string>(),
): number | string | null {
  const key = cellKey(row, col);
  if (visited.has(key)) return "#REF!";
  const raw = sheet.inputs.get(key);
  if (raw === undefined || raw === "") return null;
  if (!raw.startsWith("=")) {
    const num = Number(raw);
    return Number.isFinite(num) && raw.trim() !== "" ? num : raw;
  }
  visited.add(key);
  const expr = raw.slice(1).trim().toUpperCase();
  const fnMatch = /^(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([A-Z]+\d+):([A-Z]+\d+)\)$/.exec(expr);
  if (fnMatch) {
    const fn = fnMatch[1];
    const start = parseA1(fnMatch[2]);
    const end = parseA1(fnMatch[3]);
    if (!start || !end) return "#VALUE!";
    const nums: number[] = [];
    for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r++) {
      for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c++) {
        const val = evalPreviewCell(sheet, r, c, new Set(visited));
        if (typeof val === "number") nums.push(val);
      }
    }
    if (fn === "SUM") return nums.reduce((a, b) => a + b, 0);
    if (fn === "AVG" || fn === "AVERAGE") return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    if (fn === "MIN") return nums.length ? Math.min(...nums) : 0;
    if (fn === "MAX") return nums.length ? Math.max(...nums) : 0;
    if (fn === "COUNT") return nums.length;
  }
  const ref = parseA1(expr);
  if (ref) {
    return evalPreviewCell(sheet, ref.row, ref.col, visited);
  }
  return expr;
}

function ensurePreviewWorkbook(sessionId: string): PreviewWorkbookState {
  let wb = previewWorkbooks.get(sessionId);
  if (!wb) {
    const inputs = new Map<string, string>([
      ["0:0", "Módulo"],
      ["0:1", "Latencia (ms)"],
      ["0:2", "Rendimiento"],
      ["1:0", "Yigüirro"],
      ["1:1", "14"],
      ["1:2", "92"],
      ["2:0", "Hormiga"],
      ["2:1", "8"],
      ["2:2", "98"],
      ["3:0", "Tucán"],
      ["3:1", "19"],
      ["3:2", "89"],
      ["4:0", "Tablero"],
      ["4:1", "5"],
      ["4:2", "96"],
      ["5:0", "TOTAL"],
      ["5:1", "=SUM(B2:B5)"],
      ["5:2", "=AVERAGE(C2:C5)"],
    ]);
    const boldCells = new Set(["0:0", "0:1", "0:2", "5:0", "5:1", "5:2"]);
    wb = {
      sheets: [
        {
          name: "Telemetría",
          inputs,
          boldCells,
          italicCells: new Set(),
          charts: [
            {
              id: 1,
              title: "Métricas de Estación (A1:C5)",
              kind: "ColumnClustered",
              range: "A1:C5",
            },
          ],
        },
      ],
      activeSheet: 0,
      undo: [],
      redo: [],
    };
    previewWorkbooks.set(sessionId, wb);
  }
  return wb;
}

function cloneSheets(sheets: PreviewSheet[]): PreviewSheet[] {
  return sheets.map((s) => ({
    name: s.name,
    inputs: new Map(s.inputs),
    boldCells: new Set(s.boldCells),
    italicCells: new Set(s.italicCells),
    charts: s.charts.map((c) => ({ ...c })),
  }));
}

// --- Preview Tucán ---
export interface PreviewSlideShape {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  body: string;
  accent: string;
}
export interface PreviewSlide {
  id: number;
  title: string;
  notes: string;
  hidden: boolean;
  shapes: PreviewSlideShape[];
}
interface PreviewDeckState {
  title: string;
  activeSlide: number;
  slides: PreviewSlide[];
  nextShapeId: number;
  nextSlideId: number;
  undo: PreviewSlide[][];
  redo: PreviewSlide[][];
}
const previewDecks = new Map<string, PreviewDeckState>();

function ensurePreviewDeck(sessionId: string): PreviewDeckState {
  let deck = previewDecks.get(sessionId);
  if (!deck) {
    deck = {
      title: "Presentación Tucán",
      activeSlide: 0,
      nextShapeId: 10,
      nextSlideId: 3,
      undo: [],
      redo: [],
      slides: [
        {
          id: 1,
          title: "CreativeCR Workspace",
          notes: "Diapositiva de apertura: presentar los tres motores locales y el bus MCP.",
          hidden: false,
          shapes: [
            {
              id: 1,
              x: 72,
              y: 96,
              w: 816,
              h: 120,
              title: "ESTACIÓN CREATIVECR",
              body: "Suite ofimática local-first en Rust + Tauri v2",
              accent: "#FFB000",
            },
            {
              id: 2,
              x: 72,
              y: 250,
              w: 816,
              h: 180,
              title: "NÚCLEOS ACTIVOS",
              body: "Yigüirro (#00A8FF) · Hormiga (#00E599) · Tucán (#FFB000)",
              accent: "#00A8FF",
            },
          ],
        },
        {
          id: 2,
          title: "Arquitectura MCP",
          notes: "Explicar cómo place_slide alinea cajas interactivas sobre el render vello_cpu.",
          hidden: false,
          shapes: [
            {
              id: 3,
              x: 72,
              y: 72,
              w: 816,
              h: 96,
              title: "CONTROL POR PROTOCOLO MCP",
              body: "Inspección y manipulación determinista de diapositivas y formas.",
              accent: "#FFB000",
            },
            {
              id: 4,
              x: 72,
              y: 200,
              w: 390,
              h: 240,
              title: "RENDER VELLO_CPU",
              body: "Rasterización en memoria servida por ccr://render/slides/...",
              accent: "#00E599",
            },
            {
              id: 5,
              x: 498,
              y: 200,
              w: 390,
              h: 240,
              title: "OVERLAY PLACE_SLIDE",
              body: "Arrastra esta caja para probar shape.move en coordenadas EMU/pt.",
              accent: "#FF5A36",
            },
          ],
        },
      ],
    };
    previewDecks.set(sessionId, deck);
  }
  return deck;
}

export function getPreviewSlideData(sessionId: string, slideIndex: number): PreviewSlide | null {
  const deck = ensurePreviewDeck(sessionId);
  return deck.slides[slideIndex] ?? null;
}

// --- Preview Board ---
interface PreviewBoardState {
  doc: BoardDocument;
  undo: BoardDocument[];
  redo: BoardDocument[];
}
const previewBoards = new Map<string, PreviewBoardState>();

function ensurePreviewBoard(sessionId: string): PreviewBoardState {
  let b = previewBoards.get(sessionId);
  if (!b) {
    b = {
      doc: {
        schemaVersion: 2,
        title: "Tablero de Misión",
        viewport: { x: 0, y: 0, zoom: 1 },
        nodes: [
          {
            id: "mission-root",
            kind: "note",
            title: "Estación de Misión",
            body: "Tablero espacial local-first (.ccrboard.json). Arrastra tarjetas, dibuja o vincula archivos de Yigüirro, Hormiga y Tucán.",
            x: 60,
            y: 60,
            w: 270,
            h: 150,
            accent: "#FF5A36",
            tags: ["misión"],
            zIndex: 1,
          },
          {
            id: "task-1",
            kind: "checklist",
            title: "Flujo CreativeCR Q4",
            body: "Coordinar entrega entre Hormiga y Tucán.",
            x: 400,
            y: 120,
            w: 270,
            h: 175,
            accent: "#00E599",
            linkedModule: "hormiga",
            tags: ["hormiga"],
            zIndex: 2,
            checklist: [
              { id: "chk-1", text: "Revisar =SUM en Hormiga", done: true },
              { id: "chk-2", text: "Actualizar diapositivas en Tucán", done: false },
            ],
          },
        ],
        edges: [
          {
            id: "edge-1",
            from: "mission-root",
            to: "task-1",
            label: "prioridad",
            dashed: false,
            style: "curve",
            arrow: true,
          },
        ],
        strokes: [],
      },
      undo: [],
      redo: [],
    };
    previewBoards.set(sessionId, b);
  }
  return b;
}

// ---------------------------------------------------------------------------
// Preview MCP Tools
// ---------------------------------------------------------------------------

const PREVIEW_TOOLS: McpToolDef[] = [
  {
    name: "workspace.list_sessions",
    description: "Lista todas las sesiones abiertas en CreativeCR Workspace.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "workspace.create_session",
    description: "Crea un nuevo canal de trabajo (yiguirro, hormiga, tucan, board).",
    inputSchema: {
      type: "object",
      required: ["module"],
      properties: {
        module: { type: "string", enum: ["yiguirro", "hormiga", "tucan", "board"] },
        title: { type: "string" },
      },
    },
  },
  {
    name: "yiguirro.inspect",
    description: "Inspecciona el documento de Yigüirro.",
    inputSchema: { type: "object", required: ["sessionId"], properties: { sessionId: { type: "string" } } },
  },
  {
    name: "hormiga.read_viewport",
    description: "Lee una ventana de celdas calculadas en Hormiga.",
    inputSchema: { type: "object", required: ["sessionId"], properties: { sessionId: { type: "string" } } },
  },
  {
    name: "tucan.deck_meta",
    description: "Devuelve metadatos de diapositivas en Tucán.",
    inputSchema: { type: "object", required: ["sessionId"], properties: { sessionId: { type: "string" } } },
  },
  {
    name: "board.inspect",
    description: "Inspecciona el Tablero de Misión (.ccrboard.json).",
    inputSchema: { type: "object", required: ["sessionId"], properties: { sessionId: { type: "string" } } },
  },
];

function previewCommandsFor(module: ModuleKind): CommandDescriptor[] {
  const meta = MODULES_META[module];
  const base: CommandDescriptor[] = [
    {
      id: "edit.undo",
      label: "Deshacer",
      category: "Edición",
      shortcut: "Ctrl+Z",
      mutates: true,
    },
    {
      id: "edit.redo",
      label: "Rehacer",
      category: "Edición",
      shortcut: "Ctrl+Y",
      mutates: true,
    },
  ];
  if (module === "yiguirro") {
    base.push(
      { id: "format.bold", label: "Negrita", category: meta.name, shortcut: "Ctrl+B", mutates: true },
      { id: "insert.table", label: "Insertar tabla 3×3", category: meta.name, shortcut: null, mutates: true },
    );
  } else if (module === "hormiga") {
    base.push(
      { id: "home.insertSheet", label: "Insertar hoja nueva", category: meta.name, shortcut: "Shift+F11", mutates: true },
      { id: "insert.chart", label: "Insertar gráfico", category: meta.name, shortcut: null, mutates: true },
    );
  } else if (module === "tucan") {
    base.push(
      { id: "slide.new", label: "Nueva diapositiva", category: meta.name, shortcut: null, mutates: true },
      { id: "insert.textBox", label: "Insertar cuadro de texto", category: meta.name, shortcut: null, mutates: true },
    );
  } else if (module === "colibri") {
    base.push(
      { id: "colibri.newVisual", label: "Nuevo objeto visual BI", category: meta.name, shortcut: null, mutates: true },
      { id: "colibri.newPage", label: "Nueva página de informe", category: meta.name, shortcut: null, mutates: true },
      { id: "colibri.clearFilters", label: "Limpiar filtros cruzados", category: meta.name, shortcut: null, mutates: false },
      { id: "colibri.exportYiguirro", label: "Enviar resumen a Yigüirro", category: meta.name, shortcut: null, mutates: false },
      { id: "colibri.save", label: "Guardar proyecto .ccrbi.json", category: meta.name, shortcut: "Ctrl+S", mutates: false },
    );
  } else {
    base.push(
      { id: "board.addNode", label: "Añadir tarjeta al tablero", category: meta.name, shortcut: "N", mutates: true },
      { id: "board.undo", label: "Deshacer en tablero", category: meta.name, shortcut: "Ctrl+Z", mutates: true },
    );
  }
  return base;
}

const localColibriSessions: SessionSummary[] = [];
let localColibriActiveId: string | null = null;
const colibriProjectStore = new Map<string, unknown>();

export function isColibriSessionId(sessionId: string): boolean {
  return sessionId.startsWith("colibri-");
}

export function getColibriProjectForSession(sessionId: string): unknown | null {
  return colibriProjectStore.get(sessionId) ?? null;
}

export function setColibriProjectForSession(sessionId: string, project: unknown): void {
  colibriProjectStore.set(sessionId, project);
}

export function deleteColibriProjectForSession(sessionId: string): void {
  colibriProjectStore.delete(sessionId);
}

export function touchColibriSession(sessionId: string, dirty = true, title?: string): void {
  const target =
    previewSessions.find((item) => item.id === sessionId) ??
    localColibriSessions.find((item) => item.id === sessionId);
  if (target) {
    target.dirty = dirty;
    target.revision += 1;
    if (title) target.title = title;
  }
}

export async function readTextFileLocal(path: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("La lectura por ruta local requiere el runtime nativo Tauri v2.");
  }
  try {
    return await readTextFile(path);
  } catch {
    const bytes = await readFileBytes(path);
    return new TextDecoder().decode(bytes);
  }
}

export async function writeTextFileLocal(path: string, content: string): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("La escritura por ruta local requiere el runtime nativo Tauri v2.");
  }
  await writeTextFile(path, content);
}

export async function writeBinaryFileLocal(path: string, bytes: Uint8Array): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("La escritura por ruta local requiere el runtime nativo Tauri v2.");
  }
  await writeFile(path, bytes);
}

function touchPreviewSession(sessionId: string): void {
  const s = previewSessions.find((item) => item.id === sessionId);
  if (s) {
    s.dirty = true;
    s.revision += 1;
  }
}

// ---------------------------------------------------------------------------
// Public Typed IPC API
// ---------------------------------------------------------------------------

export interface StartupModuleInfo {
  module: ModuleKind | null;
  standalone: boolean;
}

export async function workspaceStartupModule(): Promise<StartupModuleInfo> {
  if (!isTauriRuntime()) return { module: null, standalone: false };
  const startup = await invoke<{ module?: string | null; standalone?: boolean }>(
    "workspace_startup_module",
  );
  const module =
    startup.module === "yiguirro" ||
    startup.module === "hormiga" ||
    startup.module === "tucan" ||
    startup.module === "board" ||
    startup.module === "colibri"
      ? startup.module
      : null;
  return { module, standalone: startup.standalone === true && module !== null };
}

export async function listSessions(): Promise<{ activeId: string | null; sessions: SessionSummary[] }> {
  if (!isTauriRuntime()) {
    return { activeId: previewActiveId, sessions: previewSessions.map((s) => ({ ...s })) };
  }
  const backend = await invoke<{ activeId: string | null; sessions: SessionSummary[] }>(
    "workspace_list_sessions",
  );
  const sessions = [...backend.sessions, ...localColibriSessions.map((s) => ({ ...s }))];
  const activeId =
    localColibriActiveId && localColibriSessions.some((s) => s.id === localColibriActiveId)
      ? localColibriActiveId
      : backend.activeId;
  return { activeId, sessions };
}

export async function createSession(module: ModuleKind, title?: string): Promise<SessionSummary> {
  if (!isTauriRuntime()) {
    const meta = MODULES_META[module];
    const id = `${module === "colibri" ? "colibri" : "preview"}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const summary: SessionSummary = {
      id,
      module,
      title: title || `${meta.name} ${previewSessions.length + 1}`,
      path: null,
      dirty: false,
      revision: 1,
      accent: meta.accent,
      canUndo: false,
      canRedo: false,
    };
    previewSessions.push(summary);
    previewActiveId = id;
    return { ...summary };
  }
  if (module === "colibri") {
    const meta = MODULES_META.colibri;
    const id = `colibri-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
    const summary: SessionSummary = {
      id,
      module: "colibri",
      title: title || `${meta.name} ${localColibriSessions.length + 1}`,
      path: null,
      dirty: false,
      revision: 1,
      accent: meta.accent,
      canUndo: false,
      canRedo: false,
    };
    localColibriSessions.push(summary);
    localColibriActiveId = id;
    return { ...summary };
  }
  localColibriActiveId = null;
  return invoke("workspace_create_session", { module, title: title ?? null });
}

export async function openFile(path: string): Promise<SessionSummary> {
  if (!isTauriRuntime()) {
    throw new Error("La apertura por ruta local requiere el runtime nativo Tauri v2.");
  }
  localColibriActiveId = null;
  return invoke("workspace_open_file", { path });
}

export function openColibriProjectFromJson(
  title: string,
  project: unknown,
  path?: string | null,
): SessionSummary {
  const meta = MODULES_META.colibri;
  const id = `colibri-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const cleanTitle = title.replace(/\.ccrbi\.json$/i, "").replace(/\.json$/i, "") || meta.name;
  const summary: SessionSummary = {
    id,
    module: "colibri",
    title: cleanTitle,
    path: path ?? `${cleanTitle}.ccrbi.json`,
    dirty: false,
    revision: 1,
    accent: meta.accent,
    canUndo: false,
    canRedo: false,
  };
  colibriProjectStore.set(id, project);
  if (!isTauriRuntime()) {
    previewSessions.push(summary);
    previewActiveId = id;
  } else {
    localColibriSessions.push(summary);
    localColibriActiveId = id;
  }
  return { ...summary };
}

export function openPreviewBoardFromJson(title: string, doc: BoardDocument): SessionSummary {
  const meta = MODULES_META.board;
  const id = `preview-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const cleanTitle = title.replace(/\.ccrboard\.json$/i, "").replace(/\.json$/i, "") || meta.name;
  const summary: SessionSummary = {
    id,
    module: "board",
    title: cleanTitle,
    path: `${cleanTitle}.ccrboard.json`,
    dirty: false,
    revision: 1,
    accent: meta.accent,
    canUndo: false,
    canRedo: false,
  };
  previewSessions.push(summary);
  previewActiveId = id;
  previewBoards.set(id, {
    doc: structuredClone({ ...doc, title: cleanTitle }),
    undo: [],
    redo: [],
  });
  return { ...summary };
}

export async function saveSession(sessionId: string, path?: string): Promise<SessionSummary> {
  if (!isTauriRuntime()) {
    const target = previewSessions.find((s) => s.id === sessionId);
    if (!target) throw new Error(`Sesión no encontrada: ${sessionId}`);
    target.dirty = false;
    if (path) target.path = path;
    return { ...target };
  }
  if (isColibriSessionId(sessionId)) {
    const target = localColibriSessions.find((s) => s.id === sessionId);
    if (!target) throw new Error(`Sesión Colibrí no encontrada: ${sessionId}`);
    target.dirty = false;
    if (path) target.path = path;
    return { ...target };
  }
  return invoke("workspace_save_session", { sessionId, path: path ?? null });
}

export async function closeSession(sessionId: string): Promise<void> {
  deleteColibriProjectForSession(sessionId);
  if (!isTauriRuntime()) {
    const idx = previewSessions.findIndex((s) => s.id === sessionId);
    if (idx >= 0) previewSessions.splice(idx, 1);
    if (previewActiveId === sessionId) {
      previewActiveId = previewSessions.at(-1)?.id ?? null;
    }
    return;
  }
  if (isColibriSessionId(sessionId)) {
    const idx = localColibriSessions.findIndex((s) => s.id === sessionId);
    if (idx >= 0) localColibriSessions.splice(idx, 1);
    if (localColibriActiveId === sessionId) {
      localColibriActiveId = localColibriSessions.at(-1)?.id ?? null;
    }
    return;
  }
  return invoke("workspace_close_session", { sessionId });
}

export async function setActiveSession(sessionId: string): Promise<SessionSummary> {
  if (!isTauriRuntime()) {
    const found = previewSessions.find((s) => s.id === sessionId);
    if (!found) throw new Error(`Sesión no encontrada: ${sessionId}`);
    previewActiveId = sessionId;
    return { ...found };
  }
  if (isColibriSessionId(sessionId)) {
    const found = localColibriSessions.find((s) => s.id === sessionId);
    if (!found) throw new Error(`Sesión Colibrí no encontrada: ${sessionId}`);
    localColibriActiveId = sessionId;
    return { ...found };
  }
  localColibriActiveId = null;
  return invoke("workspace_set_active", { sessionId });
}

export async function recentFiles(): Promise<RecentEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke("workspace_recent_files");
}

export async function listSessionCommands(sessionId: string): Promise<CommandDescriptor[]> {
  if (!isTauriRuntime()) {
    const found = previewSessions.find((s) => s.id === sessionId);
    return found ? previewCommandsFor(found.module) : [];
  }
  if (isColibriSessionId(sessionId)) {
    return previewCommandsFor("colibri");
  }
  return invoke("workspace_list_commands", { sessionId });
}

export async function readFileBytes(path: string): Promise<Uint8Array> {
  if (!isTauriRuntime()) {
    throw new Error("La lectura binaria local requiere el runtime nativo Tauri v2.");
  }
  const arr = await invoke<number[]>("workspace_read_file_bytes", { path });
  return new Uint8Array(arr);
}

export async function writeFileBytes(
  sessionId: string,
  path: string,
  bytes: Uint8Array,
): Promise<SessionSummary> {
  if (!isTauriRuntime()) {
    throw new Error("La escritura binaria local requiere el runtime nativo Tauri v2.");
  }
  return invoke<SessionSummary>("workspace_write_file_bytes", {
    sessionId,
    path,
    bytes: Array.from(bytes),
  });
}

const OPEN_EXTENSIONS: Record<ModuleKind, string[]> = {
  yiguirro: [
    "docx", "docm", "dotx", "dotm", "doc", "dot", "odt", "ott", "fodt", "rtf",
    "md", "markdown", "txt", "html", "htm", "tex", "latex",
  ],
  hormiga: ["xlsx", "xls", "xlsb", "ods", "csv", "tsv", "sylk", "scjson"],
  tucan: ["pptx", "potx", "ppsx", "ppt", "pot", "pps", "deckcraft"],
  colibri: ["ccrbi", "json"],
  board: ["ccrboard", "json"],
};

export async function pickOpenFilePath(module?: ModuleKind): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const extensions = module ? OPEN_EXTENSIONS[module] : [...new Set(Object.values(OPEN_EXTENSIONS).flat())];
  const selected = await openDialog({
    multiple: false,
    title: module
      ? `Abrir archivo en ${MODULES_META[module].name}`
      : "Abrir archivo en CreativeCR Workspace",
    filters: [
      {
        name: module ? `Documentos de ${MODULES_META[module].name}` : "Todos los documentos CreativeCR",
        extensions,
      },
    ],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickSaveFilePath(
  module: ModuleKind,
  suggestedName: string,
  overrideExt?: string,
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const filtersByModule: Record<ModuleKind, { name: string; extensions: string[] }> = {
    yiguirro: { name: "Documento Word / PDF / MD", extensions: overrideExt ? [overrideExt] : ["docx", "md", "pdf"] },
    hormiga: { name: "Libro Excel / CSV / PDF", extensions: overrideExt ? [overrideExt] : ["xlsx", "csv", "pdf"] },
    tucan: { name: "Presentación PPTX / PDF", extensions: overrideExt ? [overrideExt] : ["pptx", "deckcraft", "pdf"] },
    board: { name: "Tablero de Misión (.ccrboard.json)", extensions: ["json"] },
    colibri: { name: "Proyecto Colibrí BI (.ccrbi.json)", extensions: ["json"] },
  };
  const ext =
    overrideExt ??
    (module === "board"
      ? "ccrboard.json"
      : module === "colibri"
        ? "ccrbi.json"
        : MODULES_META[module].formats.split(" ")[0].replace(".", ""));
  const selected = await saveDialog({
    title: "Guardar / Exportar archivo",
    defaultPath: `${suggestedName}.${ext}`,
    filters: [filtersByModule[module]],
  });
  return typeof selected === "string" ? selected : null;
}

export async function pickCompatibilitySavePath(
  suggestedName: string,
  defaultExt = "docx",
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await saveDialog({
    title: "Exportar copia compatible",
    defaultPath: `${suggestedName}.${defaultExt}`,
    filters: [
      {
        name: "Todos los formatos compatibles",
        extensions: ["xlsx", "csv", "docx", "md", "html", "pptx", "pdf", "json", "svg", "png"],
      },
      { name: "Libro Excel (.xlsx)", extensions: ["xlsx"] },
      { name: "Datos CSV (.csv)", extensions: ["csv"] },
      { name: "Documento Word (.docx)", extensions: ["docx"] },
      { name: "Markdown (.md)", extensions: ["md"] },
      { name: "Web interactiva (.html)", extensions: ["html"] },
      { name: "Presentación (.pptx)", extensions: ["pptx"] },
      { name: "PDF (.pdf)", extensions: ["pdf"] },
      { name: "JSON interoperable (.json)", extensions: ["json"] },
      { name: "Imagen vectorial (.svg)", extensions: ["svg"] },
      { name: "Imagen PNG (.png)", extensions: ["png"] },
    ],
  });
  return typeof selected === "string" ? selected : null;
}

export async function exportCompatibilityFile(
  path: string,
  payload: Record<string, unknown>,
): Promise<number> {
  if (!isTauriRuntime()) {
    throw new Error("La exportación binaria compatible requiere la app de escritorio.");
  }
  return invoke<number>("workspace_export_compatibility", { path, payload });
}

// --- Yigüirro API ---

export const yiguirroApi = {
  inspect: async (sessionId: string): Promise<DocsInspectDto> => {
    if (!isTauriRuntime()) {
      const doc = ensurePreviewDoc(sessionId);
      const wordCount = doc.blocks
        .map((b) => b.text.trim())
        .filter(Boolean)
        .join(" ")
        .split(/\s+/)
        .filter(Boolean).length;
      const summary = previewSessions.find((s) => s.id === sessionId);
      return {
        title: summary?.title ?? "Documento Yigüirro",
        pageCount: Math.max(1, Math.ceil(doc.blocks.length / 10)),
        wordCount,
        revision: doc.revision,
        dirty: summary?.dirty ?? false,
        canUndo: doc.undo.length > 0,
        canRedo: doc.redo.length > 0,
        zoom: 1.0,
        darkMode: false,
        blocks: doc.blocks.map((b) => ({ ...b })),
      };
    }
    return invoke("yiguirro_inspect", { sessionId });
  },

  runCommand: async (sessionId: string, command: string, params?: unknown): Promise<unknown> => {
    if (!isTauriRuntime()) {
      const doc = ensurePreviewDoc(sessionId);
      if (command === "edit.undo") {
        const prev = doc.undo.pop();
        if (prev) {
          doc.redo.push(doc.blocks.map((b) => ({ ...b })));
          doc.blocks = prev;
        }
      } else if (command === "edit.redo") {
        const next = doc.redo.pop();
        if (next) {
          doc.undo.push(doc.blocks.map((b) => ({ ...b })));
          doc.blocks = next;
        }
      } else if (command === "insert.table") {
        const p = (params ?? {}) as Record<string, number>;
        const rows = p.rows ?? 3;
        const cols = p.cols ?? 3;
        doc.undo.push(doc.blocks.map((b) => ({ ...b })));
        doc.redo = [];
        doc.blocks.push({
          index: doc.blocks.length,
          kind: "table",
          text: `[Tabla ${rows}×${cols}]`,
          style: null,
          rows,
          cols,
        });
      } else if (command === "insert.pageBreak") {
        doc.undo.push(doc.blocks.map((b) => ({ ...b })));
        doc.redo = [];
        doc.blocks.push({
          index: doc.blocks.length,
          kind: "paragraph",
          text: "--- Salto de página ---",
          style: null,
          rows: null,
          cols: null,
        });
      } else if (command === "text.insert") {
        const p = (params ?? {}) as Record<string, unknown>;
        const text = String(p.text ?? "");
        if (text) {
          doc.undo.push(doc.blocks.map((b) => ({ ...b })));
          doc.redo = [];
          const last = doc.blocks.at(-1);
          if (last && last.kind === "paragraph") {
            last.text = `${last.text}${text}`;
          } else {
            doc.blocks.push({
              index: doc.blocks.length,
              kind: "paragraph",
              text,
              style: null,
              rows: null,
              cols: null,
            });
          }
        }
      } else if (command === "text.newParagraph") {
        doc.undo.push(doc.blocks.map((b) => ({ ...b })));
        doc.redo = [];
        doc.blocks.push({
          index: doc.blocks.length,
          kind: "paragraph",
          text: "",
          style: null,
          rows: null,
          cols: null,
        });
      } else if (command === "para.heading1" || command === "para.heading2" || command === "para.heading3" || command === "para.normal") {
        const last = doc.blocks.at(-1);
        if (last) {
          last.style =
            command === "para.heading1"
              ? "Heading1"
              : command === "para.heading2"
                ? "Heading2"
                : command === "para.heading3"
                  ? "Heading3"
                  : null;
        }
      }
      doc.revision += 1;
      touchPreviewSession(sessionId);
      return { ok: true };
    }
    return invoke("yiguirro_run_command", { sessionId, command, params: params ?? {} });
  },

  setText: async (sessionId: string, text: string): Promise<unknown> => {
    if (!isTauriRuntime()) {
      const doc = ensurePreviewDoc(sessionId);
      doc.undo.push(doc.blocks.map((b) => ({ ...b })));
      doc.redo = [];
      const lines = text.split("\n");
      doc.blocks = lines.map((line, index) => ({
        index,
        kind: "paragraph",
        text: line,
        style: index === 0 ? "Heading1" : null,
        rows: null,
        cols: null,
      }));
      doc.revision += 1;
      touchPreviewSession(sessionId);
      return { ok: true };
    }
    return invoke("yiguirro_set_text", { sessionId, text });
  },

  exportPdf: (sessionId: string, path: string): Promise<number> =>
    invoke("yiguirro_export_pdf", { sessionId, path }),

  exportMarkdown: async (sessionId: string): Promise<string> => {
    if (!isTauriRuntime()) {
      const doc = ensurePreviewDoc(sessionId);
      return doc.blocks
        .map((b, i) => (i === 0 ? `# ${b.text}` : b.text))
        .join("\n\n");
    }
    return invoke("yiguirro_export_markdown", { sessionId });
  },
};

// --- Hormiga API ---

export const hormigaApi = {
  sheetsMeta: async (sessionId: string): Promise<SheetMetaDto[]> => {
    if (!isTauriRuntime()) {
      const wb = ensurePreviewWorkbook(sessionId);
      return wb.sheets.map((sh, index) => {
        let maxR = 0;
        let maxC = 0;
        for (const key of sh.inputs.keys()) {
          const [r, c] = key.split(":").map(Number);
          maxR = Math.max(maxR, r + 1);
          maxC = Math.max(maxC, c + 1);
        }
        return {
          index,
          name: sh.name,
          active: index === wb.activeSheet,
          usedRows: maxR,
          usedCols: maxC,
          chartCount: sh.charts.length,
        };
      });
    }
    return invoke("hormiga_sheets_meta", { sessionId });
  },

  readViewport: async (
    sessionId: string,
    opts: { sheet?: number; r0: number; c0: number; rows: number; cols: number },
  ): Promise<ViewportSliceDto> => {
    if (!isTauriRuntime()) {
      const wb = ensurePreviewWorkbook(sessionId);
      const sheetIndex = opts.sheet ?? wb.activeSheet;
      const sh = wb.sheets[sheetIndex] ?? wb.sheets[0];
      const cells: CellDto[] = [];
      for (let r = opts.r0; r < opts.r0 + opts.rows; r++) {
        for (let c = opts.c0; c < opts.c0 + opts.cols; c++) {
          const key = cellKey(r, c);
          const raw = sh.inputs.get(key);
          const bold = sh.boldCells.has(key);
          const italic = sh.italicCells.has(key);
          if (raw === undefined && !bold && !italic) continue;
          const evaluated = evalPreviewCell(sh, r, c);
          const isNum = typeof evaluated === "number";
          const display =
            evaluated === null
              ? ""
              : isNum
                ? Number.isInteger(evaluated)
                  ? String(evaluated)
                  : evaluated.toFixed(2)
                : String(evaluated);
          cells.push({
            row: r,
            col: c,
            display,
            edit: raw ?? "",
            formula: raw && raw.startsWith("=") ? raw : null,
            numFmt: "General",
            valueKind: evaluated === null ? "empty" : isNum ? "number" : "text",
            numericValue: isNum ? evaluated : null,
            bold,
            italic,
            fgHex: null,
            bgHex: null,
            hAlign: isNum ? "right" : "left",
          });
        }
      }
      return {
        sheetIndex,
        sheetName: sh.name,
        r0: opts.r0,
        c0: opts.c0,
        rows: opts.rows,
        cols: opts.cols,
        defaultColWidth: 84,
        defaultRowHeight: 24,
        colWidths: [],
        rowHeights: [],
        cells,
        merges: [],
      };
    }
    return invoke("hormiga_read_viewport", { sessionId, ...opts });
  },

  executeCommand: async (sessionId: string, command: string, params?: unknown): Promise<unknown> => {
    if (!isTauriRuntime()) {
      const wb = ensurePreviewWorkbook(sessionId);
      const p = (params ?? {}) as Record<string, unknown>;
      const sh = wb.sheets[wb.activeSheet];

      if (command === "edit.undo") {
        const prev = wb.undo.pop();
        if (prev) {
          wb.redo.push(cloneSheets(wb.sheets));
          wb.sheets = prev;
          wb.activeSheet = Math.min(wb.activeSheet, wb.sheets.length - 1);
        }
      } else if (command === "edit.redo") {
        const next = wb.redo.pop();
        if (next) {
          wb.undo.push(cloneSheets(wb.sheets));
          wb.sheets = next;
          wb.activeSheet = Math.min(wb.activeSheet, wb.sheets.length - 1);
        }
      } else if (command === "cell.set") {
        const a1 = String(p.cell ?? "A1");
        const val = String(p.input ?? p.value ?? "");
        const parsed = parseA1(a1);
        if (parsed) {
          wb.undo.push(cloneSheets(wb.sheets));
          wb.redo = [];
          const key = cellKey(parsed.row, parsed.col);
          if (val === "") sh.inputs.delete(key);
          else sh.inputs.set(key, val);
        }
      } else if (command === "home.bold" || command === "home.italic") {
        const target = parseA1(String(p.range ?? p.cell ?? "A1"));
        if (target) {
          wb.undo.push(cloneSheets(wb.sheets));
          wb.redo = [];
          const key = cellKey(target.row, target.col);
          const setRef = command === "home.bold" ? sh.boldCells : sh.italicCells;
          if (setRef.has(key)) setRef.delete(key);
          else setRef.add(key);
        }
      } else if (command === "sheet.activate") {
        const idx = Number(p.sheet ?? 0);
        if (idx >= 0 && idx < wb.sheets.length) wb.activeSheet = idx;
      } else if (command === "home.insertSheet") {
        wb.undo.push(cloneSheets(wb.sheets));
        wb.redo = [];
        const name = typeof p.name === "string" && p.name ? p.name : `Hoja${wb.sheets.length + 1}`;
        wb.sheets.push({
          name,
          inputs: new Map(),
          boldCells: new Set(),
          italicCells: new Set(),
          charts: [],
        });
        wb.activeSheet = wb.sheets.length - 1;
      } else if (command === "formulas.functions") {
        const search = String(p.search ?? "").trim().toUpperCase();
        const catalog = [
          { name: "SUM", category: "Math", signature: "SUM(number1, [number2], ...)", description: "Suma todos los números en un rango." },
          { name: "AVERAGE", category: "Statistical", signature: "AVERAGE(number1, [number2], ...)", description: "Devuelve el promedio aritmético." },
          { name: "COUNT", category: "Statistical", signature: "COUNT(value1, [value2], ...)", description: "Cuenta celdas numéricas." },
          { name: "COUNTA", category: "Statistical", signature: "COUNTA(value1, [value2], ...)", description: "Cuenta celdas no vacías." },
          { name: "MIN", category: "Statistical", signature: "MIN(number1, [number2], ...)", description: "Valor mínimo del rango." },
          { name: "MAX", category: "Statistical", signature: "MAX(number1, [number2], ...)", description: "Valor máximo del rango." },
          { name: "IF", category: "Logical", signature: "IF(logical_test, value_if_true, [value_if_false])", description: "Evalúa una condición lógica." },
          { name: "IFS", category: "Logical", signature: "IFS(test1, value1, ...)", description: "Evalúa múltiples condiciones." },
          { name: "AND", category: "Logical", signature: "AND(logical1, [logical2], ...)", description: "Verdadero si todos los argumentos son verdaderos." },
          { name: "OR", category: "Logical", signature: "OR(logical1, [logical2], ...)", description: "Verdadero si al menos un argumento es verdadero." },
          { name: "XLOOKUP", category: "Lookup", signature: "XLOOKUP(lookup_value, lookup_array, return_array)", description: "Busca un valor en un rango o matriz." },
          { name: "VLOOKUP", category: "Lookup", signature: "VLOOKUP(lookup_value, table_array, col_index_num, [range_lookup])", description: "Búsqueda vertical por columna." },
          { name: "INDEX", category: "Lookup", signature: "INDEX(array, row_num, [column_num])", description: "Devuelve el elemento en la posición dada." },
          { name: "MATCH", category: "Lookup", signature: "MATCH(lookup_value, lookup_array, [match_type])", description: "Devuelve la posición relativa de un valor." },
          { name: "SUMIF", category: "Math", signature: "SUMIF(range, criteria, [sum_range])", description: "Suma condicional por criterio." },
          { name: "COUNTIF", category: "Statistical", signature: "COUNTIF(range, criteria)", description: "Cuenta celdas que cumplen un criterio." },
          { name: "ROUND", category: "Math", signature: "ROUND(number, num_digits)", description: "Redondea un número al número de decimales especificado." },
          { name: "PMT", category: "Financial", signature: "PMT(rate, nper, pv)", description: "Calcula el pago periódico de un préstamo." },
          { name: "NPV", category: "Financial", signature: "NPV(rate, value1, ...)", description: "Valor actual neto de flujos futuros." },
          { name: "IRR", category: "Financial", signature: "IRR(values, [guess])", description: "Tasa interna de retorno." },
          { name: "CONCAT", category: "Text", signature: "CONCAT(text1, [text2], ...)", description: "Combina cadenas de texto." },
          { name: "TEXT", category: "Text", signature: "TEXT(value, format_text)", description: "Da formato de texto a un número." },
          { name: "TODAY", category: "Date & Time", signature: "TODAY()", description: "Devuelve la fecha actual." },
          { name: "NOW", category: "Date & Time", signature: "NOW()", description: "Devuelve la fecha y hora actuales." },
          { name: "LET", category: "Logical", signature: "LET(name1, name_value1, calculation)", description: "Asigna nombres a resultados intermedios." },
          { name: "LAMBDA", category: "Logical", signature: "LAMBDA([param, ...], calculation)", description: "Define funciones reutilizables sin VBA." },
        ];
        return search
          ? catalog.filter((f) => f.name.includes(search) || f.description.toUpperCase().includes(search))
          : catalog;
      } else if (command === "edit.clearContents" || command === "edit.clearAll") {
        const range = String(p.range ?? "A1");
        const [a, b] = range.split(":");
        const s = parseA1(a ?? "A1");
        const e = parseA1(b ?? a ?? "A1");
        if (s && e) {
          wb.undo.push(cloneSheets(wb.sheets));
          wb.redo = [];
          for (let r = Math.min(s.row, e.row); r <= Math.max(s.row, e.row); r++) {
            for (let c = Math.min(s.col, e.col); c <= Math.max(s.col, e.col); c++) {
              sh.inputs.delete(cellKey(r, c));
              if (command === "edit.clearAll") {
                sh.boldCells.delete(cellKey(r, c));
                sh.italicCells.delete(cellKey(r, c));
              }
            }
          }
        }
      } else if (command === "insert.chart") {
        wb.undo.push(cloneSheets(wb.sheets));
        wb.redo = [];
        const range = String(p.range ?? "A1:C5");
        const rawType = String(p.type ?? "column").toLowerCase();
        const kindMap: Record<string, string> = {
          column: "ColumnClustered",
          bar: "BarClustered",
          line: "LineMarkers",
          area: "Area",
          pie: "Pie",
          scatter: "Scatter",
        };
        sh.charts.push({
          id: Date.now() % 10000,
          title: typeof p.title === "string" && p.title ? p.title : `Gráfico (${range})`,
          kind: kindMap[rawType] ?? "ColumnClustered",
          range,
        });
      }
      touchPreviewSession(sessionId);
      return { ok: true };
    }
    return invoke("hormiga_execute_command", { sessionId, command, params: params ?? {} });
  },

  extractCharts: async (sessionId: string, sheet?: number): Promise<EChartsChartDto[]> => {
    if (!isTauriRuntime()) {
      const wb = ensurePreviewWorkbook(sessionId);
      const sh = wb.sheets[sheet ?? wb.activeSheet] ?? wb.sheets[0];
      const palette = ["#00E599", "#00A8FF", "#FFB000", "#FF5A36"];
      return sh.charts.map((chart) => {
        const [a, b] = chart.range.split(":");
        const s = parseA1(a ?? "A1") ?? { row: 0, col: 0 };
        const e = parseA1(b ?? "C5") ?? { row: 4, col: 2 };
        const r0 = Math.min(s.row, e.row);
        const r1 = Math.max(s.row, e.row);
        const c0 = Math.min(s.col, e.col);
        const c1 = Math.max(s.col, e.col);

        const categories: string[] = [];
        for (let r = r0 + 1; r <= r1; r++) {
          const v = evalPreviewCell(sh, r, c0);
          categories.push(v === null ? `F${r + 1}` : String(v));
        }

        const series = [];
        for (let c = c0 + 1; c <= c1; c++) {
          const header = evalPreviewCell(sh, r0, c);
          const values: Array<number | null> = [];
          for (let r = r0 + 1; r <= r1; r++) {
            const val = evalPreviewCell(sh, r, c);
            values.push(typeof val === "number" ? val : null);
          }
          series.push({
            name: header ? String(header) : `Serie ${c}`,
            values,
            x: null,
            sizes: null,
            colorHex: palette[(c - c0 - 1) % palette.length],
            kind: chart.kind,
            smooth: chart.kind.includes("Line"),
            secondary: false,
          });
        }
        return {
          id: chart.id,
          title: chart.title,
          kind: chart.kind,
          xTitle: null,
          yTitle: null,
          categories,
          series,
        };
      });
    }
    return invoke("hormiga_extract_charts", { sessionId, sheet: sheet ?? null });
  },

  exportPdf: (sessionId: string, path: string, allSheets = false): Promise<number> =>
    invoke("hormiga_export_pdf", { sessionId, path, allSheets }),

  exportCsv: (sessionId: string, path: string): Promise<number> =>
    invoke("hormiga_export_csv", { sessionId, path }),
};

// --- Tucán API ---

export const tucanApi = {
  deckMeta: async (sessionId: string): Promise<DeckMetaDto> => {
    if (!isTauriRuntime()) {
      const deck = ensurePreviewDeck(sessionId);
      return {
        title: deck.title,
        widthPt: 960,
        heightPt: 540,
        activeSlide: deck.activeSlide,
        slides: deck.slides.map((sl, index) => ({
          index,
          id: sl.id,
          title: sl.title,
          notes: sl.notes,
          hidden: sl.hidden,
          shapeCount: sl.shapes.length,
        })),
      };
    }
    return invoke("tucan_deck_meta", { sessionId });
  },

  executeCommand: async (sessionId: string, command: string, params?: unknown): Promise<unknown> => {
    if (!isTauriRuntime()) {
      const deck = ensurePreviewDeck(sessionId);
      const p = (params ?? {}) as Record<string, unknown>;

      if (command === "edit.undo") {
        const prev = deck.undo.pop();
        if (prev) {
          deck.redo.push(structuredClone(deck.slides));
          deck.slides = prev;
          deck.activeSlide = Math.min(deck.activeSlide, deck.slides.length - 1);
        }
      } else if (command === "edit.redo") {
        const next = deck.redo.pop();
        if (next) {
          deck.undo.push(structuredClone(deck.slides));
          deck.slides = next;
          deck.activeSlide = Math.min(deck.activeSlide, deck.slides.length - 1);
        }
      } else if (command === "slide.go") {
        const idx = Number(p.index ?? 0);
        if (idx >= 0 && idx < deck.slides.length) deck.activeSlide = idx;
      } else if (command === "slide.new") {
        deck.undo.push(structuredClone(deck.slides));
        deck.redo = [];
        const id = deck.nextSlideId++;
        const shapeId = deck.nextShapeId++;
        deck.slides.push({
          id,
          title: `Diapositiva ${deck.slides.length + 1}`,
          notes: "",
          hidden: false,
          shapes: [
            {
              id: shapeId,
              x: 90,
              y: 120,
              w: 780,
              h: 140,
              title: `DIAPOSITIVA ${deck.slides.length + 1}`,
              body: "Nuevo bloque editorial listo para editar o mover.",
              accent: "#FFB000",
            },
          ],
        });
        deck.activeSlide = deck.slides.length - 1;
      } else if (command === "slide.duplicate") {
        const curr = deck.slides[deck.activeSlide];
        if (curr) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          const copy = structuredClone(curr);
          copy.id = deck.nextSlideId++;
          copy.title = `${curr.title} (Copia)`;
          copy.shapes.forEach((sh) => {
            sh.id = deck.nextShapeId++;
          });
          deck.slides.splice(deck.activeSlide + 1, 0, copy);
          deck.activeSlide += 1;
        }
      } else if (command === "slide.delete") {
        if (deck.slides.length > 1) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          deck.slides.splice(deck.activeSlide, 1);
          deck.activeSlide = Math.max(0, Math.min(deck.activeSlide, deck.slides.length - 1));
        }
      } else if (command === "slide.notes") {
        const idx = Number(p.index ?? deck.activeSlide);
        const sl = deck.slides[idx];
        if (sl && typeof p.text === "string") {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          sl.notes = p.text;
        }
      } else if (command === "insert.textBox") {
        const sl = deck.slides[deck.activeSlide];
        if (sl) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          const rect = Array.isArray(p.rect) ? (p.rect as number[]) : [120, 180, 420, 120];
          sl.shapes.push({
            id: deck.nextShapeId++,
            x: rect[0] ?? 120,
            y: rect[1] ?? 180,
            w: rect[2] ?? 420,
            h: rect[3] ?? 120,
            title: "CUADRO DE TEXTO",
            body: typeof p.text === "string" ? p.text : "Texto añadido en Tucán",
            accent: "#FFB000",
          });
        }
      } else if (command === "shape.insert") {
        const sl = deck.slides[deck.activeSlide];
        if (sl) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          const rect = Array.isArray(p.rect) ? (p.rect as number[]) : [180, 140, 260, 140];
          const preset = String(p.preset ?? "rect");
          sl.shapes.push({
            id: deck.nextShapeId++,
            x: rect[0] ?? 180,
            y: rect[1] ?? 140,
            w: rect[2] ?? 260,
            h: rect[3] ?? 140,
            title: `FORMA · ${preset.toUpperCase()}`,
            body: typeof p.text === "string" ? p.text : "",
            accent: "#00A8FF",
          });
        }
      } else if (command === "text.get") {
        const sl = deck.slides[deck.activeSlide];
        const target = sl?.shapes.find((s) => s.id === Number(p.id));
        return { text: target?.body ?? "", paragraphs: target ? [{ level: 0, text: target.body }] : [] };
      } else if (command === "text.set") {
        const sl = deck.slides[deck.activeSlide];
        const target = sl?.shapes.find((s) => s.id === Number(p.id));
        if (target) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          target.body = String(p.text ?? "");
        }
      } else if (command === "shape.setBounds" || command === "shape.resize") {
        const sl = deck.slides[deck.activeSlide];
        const ids = Array.isArray(p.ids) ? (p.ids as number[]) : [];
        const target = sl?.shapes.find((s) => ids.includes(s.id) || s.id === Number(p.id));
        if (target) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          if (typeof p.x === "number") target.x = p.x;
          if (typeof p.y === "number") target.y = p.y;
          if (typeof p.w === "number") target.w = Math.max(40, p.w);
          if (typeof p.h === "number") target.h = Math.max(30, p.h);
        }
      } else if (command === "edit.delete") {
        const sl = deck.slides[deck.activeSlide];
        const ids = Array.isArray(p.ids) ? (p.ids as number[]) : [];
        if (sl && ids.length > 0) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          sl.shapes = sl.shapes.filter((s) => !ids.includes(s.id));
        }
      } else if (command === "edit.duplicate") {
        const sl = deck.slides[deck.activeSlide];
        const ids = Array.isArray(p.ids) ? (p.ids as number[]) : [];
        const src = sl?.shapes.find((s) => ids.includes(s.id));
        if (sl && src) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          sl.shapes.push({ ...src, id: deck.nextShapeId++, x: src.x + 24, y: src.y + 24 });
        }
      } else if (command === "shape.move") {
        const sl = deck.slides[deck.activeSlide];
        const ids = Array.isArray(p.ids) ? (p.ids as number[]) : [];
        const shapeId = ids[0] ?? Number(p.id);
        const dx = Number(p.dx ?? 0);
        const dy = Number(p.dy ?? 0);
        const target = sl?.shapes.find((s) => s.id === shapeId);
        if (target) {
          deck.undo.push(structuredClone(deck.slides));
          deck.redo = [];
          if (typeof p.x === "number") target.x = p.x;
          else target.x = Math.max(0, Math.min(960 - target.w, target.x + dx));
          if (typeof p.y === "number") target.y = p.y;
          else target.y = Math.max(0, Math.min(540 - target.h, target.y + dy));
        }
      }
      touchPreviewSession(sessionId);
      return { ok: true };
    }
    return invoke("tucan_execute_command", { sessionId, command, params: params ?? {} });
  },

  placeSlide: async (sessionId: string, slideIndex: number): Promise<PlacedShapeDto[]> => {
    if (!isTauriRuntime()) {
      const deck = ensurePreviewDeck(sessionId);
      const sl = deck.slides[slideIndex];
      if (!sl) return [];
      return sl.shapes.map((sh) => ({
        id: sh.id,
        parent: null,
        isGroup: false,
        x: sh.x,
        y: sh.y,
        w: sh.w,
        h: sh.h,
      }));
    }
    return invoke("tucan_place_slide", { sessionId, slideIndex });
  },

  exportPdf: (sessionId: string, path: string): Promise<number> =>
    invoke("tucan_export_pdf", { sessionId, path }),
};

// --- Board API ---

export const boardApi = {
  inspect: async (sessionId: string): Promise<BoardDocument> => {
    if (!isTauriRuntime()) {
      return structuredClone(ensurePreviewBoard(sessionId).doc);
    }
    return invoke("board_inspect", { sessionId });
  },

  executeCommand: async (sessionId: string, command: string, params?: unknown): Promise<unknown> => {
    if (!isTauriRuntime()) {
      const b = ensurePreviewBoard(sessionId);
      const p = (params ?? {}) as Record<string, unknown>;
      if (command === "board.undo") {
        const prev = b.undo.pop();
        if (prev) {
          b.redo.push(structuredClone(b.doc));
          b.doc = prev;
        }
        return { undone: Boolean(prev) };
      }
      if (command === "board.redo") {
        const next = b.redo.pop();
        if (next) {
          b.undo.push(structuredClone(b.doc));
          b.doc = next;
        }
        return { redone: Boolean(next) };
      }
      if (command === "board.addNode") {
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        const linkedModule = (p.linkedModule as ModuleKind | undefined) ?? null;
        const kind = (p.kind as BoardNodeKind | undefined) ?? "note";
        const maxZ = b.doc.nodes.reduce((m, n) => Math.max(m, n.zIndex ?? 0), 0);
        const minZ = b.doc.nodes.reduce((m, n) => Math.min(m, n.zIndex ?? 0), 0);
        const node: BoardNode = {
          id: `node-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
          kind,
          title: String(p.title ?? "Nueva tarjeta"),
          body: String(p.body ?? ""),
          x: Number(p.x ?? 120),
          y: Number(p.y ?? 120),
          w: Number(p.w ?? 260),
          h: Number(p.h ?? 140),
          accent: String(
            p.accent ?? (linkedModule ? MODULES_META[linkedModule].accent : "#FF5A36"),
          ),
          linkedPath: typeof p.linkedPath === "string" ? p.linkedPath : null,
          linkedModule,
          tags: Array.isArray(p.tags) ? (p.tags as string[]) : [],
          checked: typeof p.checked === "boolean" ? p.checked : kind === "task" ? false : null,
          shapeKind: typeof p.shapeKind === "string" ? p.shapeKind : null,
          bgColor: typeof p.bgColor === "string" ? p.bgColor : null,
          zIndex: typeof p.zIndex === "number" ? p.zIndex : kind === "group" ? minZ - 1 : maxZ + 1,
          locked: Boolean(p.locked),
          checklist: Array.isArray(p.checklist) ? (p.checklist as ChecklistItem[]) : [],
          imageDataUrl: typeof p.imageDataUrl === "string" ? p.imageDataUrl : null,
        };
        b.doc.nodes.push(node);
        touchPreviewSession(sessionId);
        return node;
      }
      if (command === "board.updateNode") {
        const node = b.doc.nodes.find((n) => n.id === String(p.id));
        if (node) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          if (typeof p.title === "string") node.title = p.title;
          if (typeof p.body === "string") node.body = p.body;
          if (typeof p.accent === "string") node.accent = p.accent;
          if (typeof p.x === "number") node.x = p.x;
          if (typeof p.y === "number") node.y = p.y;
          if (typeof p.w === "number") node.w = Math.max(80, p.w);
          if (typeof p.h === "number") node.h = Math.max(48, p.h);
          if (typeof p.checked === "boolean") node.checked = p.checked;
          if (typeof p.linkedPath === "string" || p.linkedPath === null) node.linkedPath = p.linkedPath;
          if (typeof p.linkedModule === "string") node.linkedModule = p.linkedModule as ModuleKind;
          if (typeof p.shapeKind === "string") node.shapeKind = p.shapeKind;
          if (typeof p.bgColor === "string" || p.bgColor === null) node.bgColor = p.bgColor;
          if (typeof p.zIndex === "number") node.zIndex = p.zIndex;
          if (typeof p.locked === "boolean") node.locked = p.locked;
          if (Array.isArray(p.checklist)) node.checklist = p.checklist as ChecklistItem[];
          if (typeof p.imageDataUrl === "string") node.imageDataUrl = p.imageDataUrl;
          touchPreviewSession(sessionId);
        }
        return node;
      }
      if (command === "board.duplicateNode") {
        const orig = b.doc.nodes.find((n) => n.id === String(p.id));
        if (orig) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          const maxZ = b.doc.nodes.reduce((m, n) => Math.max(m, n.zIndex ?? 0), 0);
          const copy: BoardNode = {
            ...structuredClone(orig),
            id: `node-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
            x: orig.x + Number(p.dx ?? 28),
            y: orig.y + Number(p.dy ?? 28),
            zIndex: maxZ + 1,
            locked: false,
          };
          b.doc.nodes.push(copy);
          touchPreviewSession(sessionId);
          return copy;
        }
      }
      if (command === "board.setZOrder") {
        const node = b.doc.nodes.find((n) => n.id === String(p.id));
        if (node) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          const action = String(p.action ?? "front");
          const maxZ = b.doc.nodes.reduce((m, n) => Math.max(m, n.zIndex ?? 0), 0);
          const minZ = b.doc.nodes.reduce((m, n) => Math.min(m, n.zIndex ?? 0), 0);
          if (action === "front") node.zIndex = maxZ + 1;
          else if (action === "back") node.zIndex = minZ - 1;
          else if (action === "forward") node.zIndex = (node.zIndex ?? 0) + 1;
          else if (action === "backward") node.zIndex = (node.zIndex ?? 0) - 1;
          touchPreviewSession(sessionId);
        }
        return node;
      }
      if (command === "board.alignNodes") {
        const ids = Array.isArray(p.ids) ? (p.ids as string[]) : [];
        const align = String(p.align ?? "left");
        const targets = b.doc.nodes.filter((n) => ids.includes(n.id) && !n.locked);
        if (targets.length >= 2) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          const minX = Math.min(...targets.map((n) => n.x));
          const maxR = Math.max(...targets.map((n) => n.x + n.w));
          const minY = Math.min(...targets.map((n) => n.y));
          const maxB = Math.max(...targets.map((n) => n.y + n.h));
          if (align === "left") targets.forEach((n) => (n.x = minX));
          else if (align === "centerX") targets.forEach((n) => (n.x = (minX + maxR) / 2 - n.w / 2));
          else if (align === "right") targets.forEach((n) => (n.x = maxR - n.w));
          else if (align === "top") targets.forEach((n) => (n.y = minY));
          else if (align === "centerY") targets.forEach((n) => (n.y = (minY + maxB) / 2 - n.h / 2));
          else if (align === "bottom") targets.forEach((n) => (n.y = maxB - n.h));
          else if (align === "distributeH" && targets.length >= 3) {
            const sorted = [...targets].sort((a, c) => a.x - c.x);
            const firstX = sorted[0].x;
            const lastR = sorted.at(-1)!.x + sorted.at(-1)!.w;
            const totalW = sorted.reduce((acc, n) => acc + n.w, 0);
            const gap = (lastR - firstX - totalW) / (sorted.length - 1);
            let cur = firstX;
            for (const n of sorted) {
              n.x = cur;
              cur += n.w + gap;
            }
          } else if (align === "distributeV" && targets.length >= 3) {
            const sorted = [...targets].sort((a, c) => a.y - c.y);
            const firstY = sorted[0].y;
            const lastB = sorted.at(-1)!.y + sorted.at(-1)!.h;
            const totalH = sorted.reduce((acc, n) => acc + n.h, 0);
            const gap = (lastB - firstY - totalH) / (sorted.length - 1);
            let cur = firstY;
            for (const n of sorted) {
              n.y = cur;
              cur += n.h + gap;
            }
          }
          touchPreviewSession(sessionId);
        }
        return { aligned: targets.length, align };
      }
      if (command === "board.moveNode") {
        const node = b.doc.nodes.find((n) => n.id === String(p.id));
        if (node) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          node.x = Number(p.x ?? node.x);
          node.y = Number(p.y ?? node.y);
          touchPreviewSession(sessionId);
        }
        return node;
      }
      if (command === "board.deleteNode") {
        const id = String(p.id);
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        b.doc.nodes = b.doc.nodes.filter((n) => n.id !== id);
        b.doc.edges = b.doc.edges.filter((e) => e.from !== id && e.to !== id);
        touchPreviewSession(sessionId);
        return { deleted: id };
      }
      if (command === "board.connect") {
        const from = String(p.from ?? "");
        const to = String(p.to ?? "");
        if (from && to && from !== to) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          const edge: BoardEdge = {
            id: `edge-${Date.now()}`,
            from,
            to,
            label: typeof p.label === "string" ? p.label : null,
            dashed: Boolean(p.dashed),
            style: typeof p.style === "string" ? p.style : "curve",
            color: typeof p.color === "string" ? p.color : null,
            arrow: typeof p.arrow === "boolean" ? p.arrow : true,
          };
          b.doc.edges.push(edge);
          touchPreviewSession(sessionId);
          return edge;
        }
      }
      if (command === "board.updateEdge") {
        const edge = b.doc.edges.find((e) => e.id === String(p.id));
        if (edge) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          if (typeof p.label === "string" || p.label === null) edge.label = p.label;
          if (typeof p.dashed === "boolean") edge.dashed = p.dashed;
          if (typeof p.style === "string") edge.style = p.style;
          if (typeof p.color === "string" || p.color === null) edge.color = p.color;
          if (typeof p.arrow === "boolean") edge.arrow = p.arrow;
          touchPreviewSession(sessionId);
        }
        return edge;
      }
      if (command === "board.disconnect") {
        const id = String(p.id);
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        b.doc.edges = b.doc.edges.filter((e) => e.id !== id);
        touchPreviewSession(sessionId);
        return { deleted: id };
      }
      if (command === "board.addStroke") {
        const pts = Array.isArray(p.points) ? (p.points as Array<[number, number]>) : [];
        if (pts.length >= 2) {
          b.undo.push(structuredClone(b.doc));
          b.redo = [];
          const stroke: BoardStroke = {
            id: `stroke-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
            color: typeof p.color === "string" ? p.color : "#FF5A36",
            width: Number(p.width ?? 3),
            opacity: Number(p.opacity ?? 1),
            points: pts,
          };
          b.doc.strokes = [...(b.doc.strokes ?? []), stroke];
          touchPreviewSession(sessionId);
          return stroke;
        }
      }
      if (command === "board.deleteStroke") {
        const id = String(p.id);
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        b.doc.strokes = (b.doc.strokes ?? []).filter((s) => s.id !== id);
        touchPreviewSession(sessionId);
        return { deleted: id };
      }
      if (command === "board.clearStrokes") {
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        const count = (b.doc.strokes ?? []).length;
        b.doc.strokes = [];
        touchPreviewSession(sessionId);
        return { cleared: count };
      }
      if (command === "board.setTitle") {
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        b.doc.title = String(p.title ?? b.doc.title);
        touchPreviewSession(sessionId);
        return { title: b.doc.title };
      }
      if (command === "board.loadDocument") {
        b.undo.push(structuredClone(b.doc));
        b.redo = [];
        const rawDoc = p as Partial<BoardDocument>;
        b.doc = {
          schemaVersion: typeof rawDoc.schemaVersion === "number" ? rawDoc.schemaVersion : 2,
          title: typeof rawDoc.title === "string" ? rawDoc.title : b.doc.title,
          nodes: Array.isArray(rawDoc.nodes) ? rawDoc.nodes : [],
          edges: Array.isArray(rawDoc.edges) ? rawDoc.edges : [],
          strokes: Array.isArray(rawDoc.strokes) ? rawDoc.strokes : [],
          viewport: rawDoc.viewport ?? b.doc.viewport,
        };
        touchPreviewSession(sessionId);
        return b.doc;
      }
      if (command === "board.exportMarkdown") {
        const lines: string[] = [
          `# ${b.doc.title}`,
          "",
          `> Exportado desde Tablero de Misión CreativeCR · ${b.doc.nodes.length} elementos · ${b.doc.edges.length} conexiones`,
          "",
        ];
        for (const n of b.doc.nodes) {
          lines.push(`## ${n.title}`);
          if (n.body) lines.push(n.body);
          for (const item of n.checklist ?? []) {
            lines.push(`- [${item.done ? "x" : " "}] ${item.text}`);
          }
          if (n.linkedPath) lines.push(`- Archivo: \`${n.linkedPath}\``);
          lines.push("");
        }
        return { markdown: lines.join("\n") };
      }
      if (command === "board.setViewport") {
        if (typeof p.x === "number") b.doc.viewport.x = p.x;
        if (typeof p.y === "number") b.doc.viewport.y = p.y;
        if (typeof p.zoom === "number") b.doc.viewport.zoom = Math.max(0.25, Math.min(2.5, p.zoom));
        return b.doc.viewport;
      }
      return b.doc;
    }
    return invoke("board_execute_command", { sessionId, command, params: params ?? {} });
  },
};

// --- MCP Live Bridge & Telemetry ---

export async function mcpListTools(): Promise<McpToolDef[]> {
  if (!isTauriRuntime()) return PREVIEW_TOOLS;
  return invoke("mcp_list_tools");
}

export async function mcpTelemetry(): Promise<McpTelemetryEvent[]> {
  if (!isTauriRuntime()) return [...previewTelemetry];
  return invoke("mcp_telemetry");
}

export async function mcpDispatch(request: JsonRpcRequest): Promise<JsonRpcResponse> {
  if (!isTauriRuntime()) {
    const start = performance.now();
    let result: unknown = { preview: true };
    const toolName =
      request.method === "tools/call" &&
      request.params &&
      typeof request.params === "object"
        ? String((request.params as Record<string, unknown>).name ?? "")
        : null;

    if (request.method === "tools/list") {
      result = { tools: PREVIEW_TOOLS };
    } else if (request.method === "tools/call" && toolName === "workspace.list_sessions") {
      result = {
        content: [
          {
            type: "text",
            text: JSON.stringify({ activeId: previewActiveId, sessions: previewSessions }, null, 2),
          },
        ],
        isError: false,
      };
    } else if (request.method === "tools/call" && toolName === "workspace.create_session") {
      const args = ((request.params as Record<string, unknown>).arguments ?? {}) as Record<
        string,
        unknown
      >;
      const mod = (args.module as ModuleKind) || "yiguirro";
      const created = await createSession(mod, typeof args.title === "string" ? args.title : undefined);
      result = {
        content: [{ type: "text", text: JSON.stringify(created, null, 2) }],
        isError: false,
      };
    } else if (request.method === "tools/call" && toolName === "yiguirro.inspect") {
      const args = ((request.params as Record<string, unknown>).arguments ?? {}) as Record<string, unknown>;
      const info = await yiguirroApi.inspect(String(args.sessionId ?? ""));
      result = { content: [{ type: "text", text: JSON.stringify(info, null, 2) }], isError: false };
    } else if (request.method === "tools/call" && toolName === "hormiga.read_viewport") {
      const args = ((request.params as Record<string, unknown>).arguments ?? {}) as Record<string, unknown>;
      const vp = await hormigaApi.readViewport(String(args.sessionId ?? ""), {
        r0: 0,
        c0: 0,
        rows: 20,
        cols: 8,
      });
      result = { content: [{ type: "text", text: JSON.stringify(vp, null, 2) }], isError: false };
    } else if (request.method === "tools/call" && toolName === "tucan.deck_meta") {
      const args = ((request.params as Record<string, unknown>).arguments ?? {}) as Record<string, unknown>;
      const meta = await tucanApi.deckMeta(String(args.sessionId ?? ""));
      result = { content: [{ type: "text", text: JSON.stringify(meta, null, 2) }], isError: false };
    } else if (request.method === "tools/call" && toolName === "board.inspect") {
      const args = ((request.params as Record<string, unknown>).arguments ?? {}) as Record<string, unknown>;
      const doc = await boardApi.inspect(String(args.sessionId ?? ""));
      result = { content: [{ type: "text", text: JSON.stringify(doc, null, 2) }], isError: false };
    } else if (request.method === "ping") {
      result = {};
    } else {
      result = {
        content: [
          {
            type: "text",
            text: `Vista previa web: '${toolName ?? request.method}' requiere runtime Tauri v2 para invocar motores Rust.`,
          },
        ],
        isError: false,
      };
    }

    previewTelemetry.push({
      id: `evt-${Date.now()}`,
      timestamp: new Date().toISOString(),
      method: request.method,
      tool: toolName,
      ok: true,
      durationMs: Math.max(1, Math.round(performance.now() - start)),
      summary: toolName ? `Preview: ${toolName}` : `Preview: ${request.method}`,
    });

    return {
      jsonrpc: "2.0",
      id: request.id ?? 1,
      result,
    };
  }
  return invoke("mcp_dispatch", { request });
}

// ---------------------------------------------------------------------------
// Fuentes del Sistema, Autoguardado Local, Traducción Local y Dictado por Voz
// ---------------------------------------------------------------------------

export interface SystemFontInfoDto {
  family: string;
  styles: string[];
  path: string | null;
}

interface LocalFontDataApi {
  family?: string;
  style?: string;
}

export async function listSystemFonts(): Promise<SystemFontInfoDto[]> {
  if (isTauriRuntime()) {
    return invoke<SystemFontInfoDto[]>("list_system_fonts");
  }
  if (typeof window !== "undefined") {
    const queryFn = (window as unknown as { queryLocalFonts?: () => Promise<LocalFontDataApi[]> })
      .queryLocalFonts;
    if (typeof queryFn === "function") {
      try {
        const faces = await queryFn();
        const grouped = new Map<string, string[]>();
        for (const f of faces) {
          const fam = (f.family ?? "").trim();
          if (!fam) continue;
          const styles = grouped.get(fam) ?? [];
          const st = (f.style ?? "Regular").trim();
          if (!styles.includes(st)) styles.push(st);
          grouped.set(fam, styles);
        }
        return Array.from(grouped.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([family, styles]) => ({ family, styles, path: null }));
      } catch {
        // Permission denied or blocked in headless browser; return empty silently
      }
    }
  }
  return [];
}

export async function readSystemFontBytes(family: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string>("read_system_font_bytes", { family });
}

export interface AutosaveMetaDto {
  key: string;
  path: string;
  updatedAt: string;
  bytes: number;
}

export interface AutosaveDraftSummaryDto {
  key: string;
  sessionId: string;
  module: string;
  title: string;
  updatedAt: string;
  contentFormat: string;
}

export async function autosaveWriteDraft(
  key: string,
  payloadJson: string,
): Promise<AutosaveMetaDto | null> {
  if (!isTauriRuntime()) return null;
  return invoke<AutosaveMetaDto>("autosave_write_draft", { key, payloadJson });
}

export async function autosaveReadDraft(key: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("autosave_read_draft", { key });
}

export async function autosaveListDrafts(): Promise<AutosaveDraftSummaryDto[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AutosaveDraftSummaryDto[]>("autosave_list_drafts");
}

export async function autosaveDeleteDraft(key: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("autosave_delete_draft", { key });
}

export interface TranslatorStatusDto {
  available: boolean;
  provider: string;
  endpoint: string;
  languages: string[];
  message: string;
}

export async function checkLocalTranslator(
  provider: string,
  endpoint: string,
): Promise<TranslatorStatusDto> {
  if (isTauriRuntime()) {
    return invoke<TranslatorStatusDto>("translator_check_status", { provider, endpoint });
  }
  const cleanProvider = provider.trim().toLowerCase();
  const base = endpoint.trim().replace(/\/+$/, "");
  if (cleanProvider === "argos-cli") {
    return {
      available: false,
      provider,
      endpoint: "argos-translate CLI",
      languages: [],
      message:
        "El CLI local `argos-translate` solo está disponible en la app de escritorio Tauri o mediante un servidor HTTP LibreTranslate/Argos en 127.0.0.1.",
    };
  }
  const probeUrl =
    cleanProvider === "madlad-openai" ? `${base}/v1/models` : `${base}/languages`;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    const resp = await fetch(probeUrl, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!resp.ok) {
      return {
        available: false,
        provider,
        endpoint: base,
        languages: [],
        message: `El servicio local respondió con HTTP ${resp.status}.`,
      };
    }
    const json = (await resp.json().catch(() => null)) as unknown;
    const languages = Array.isArray(json)
      ? json
          .map((item) =>
            item && typeof item === "object"
              ? String((item as Record<string, unknown>).code ?? "")
              : "",
          )
          .filter(Boolean)
      : ["es", "en", "fr", "pt", "de", "it"];
    return {
      available: true,
      provider,
      endpoint: base,
      languages,
      message: "Motor local de traducción conectado.",
    };
  } catch {
    return {
      available: false,
      provider,
      endpoint: base,
      languages: [],
      message:
        "Motor local no detectado. Puedes seguir editando con normalidad o iniciar Argos/LibreTranslate/Opus-MT en localhost.",
    };
  }
}

export async function translateLocalText(
  provider: string,
  endpoint: string,
  text: string,
  source: string,
  target: string,
): Promise<string> {
  if (!text.trim()) return "";
  if (isTauriRuntime()) {
    return invoke<string>("translator_translate", {
      provider,
      endpoint,
      text,
      source,
      target,
    });
  }
  const cleanProvider = provider.trim().toLowerCase();
  const base = endpoint.trim().replace(/\/+$/, "");
  if (cleanProvider === "argos-cli") {
    throw new Error(
      "Argos CLI directo requiere escritorio Tauri. Cambia el proveedor a LibreTranslate/Argos HTTP local en web.",
    );
  }
  if (cleanProvider === "madlad-openai") {
    const resp = await fetch(`${base}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "madlad-400",
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content: `Translate faithfully from ${source} to ${target}. Return only the translated text.`,
          },
          { role: "user", content: text },
        ],
      }),
    });
    if (!resp.ok) {
      throw new Error(`Error HTTP ${resp.status} del endpoint MADLAD-400 local`);
    }
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const out = data.choices?.[0]?.message?.content;
    if (!out) throw new Error("Respuesta vacía del servidor MADLAD-400 local.");
    return out.trim();
  }

  const resp = await fetch(`${base}/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ q: text, source, target, format: "text" }),
  });
  if (!resp.ok) {
    throw new Error(`El traductor local devolvió HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as Record<string, unknown>;
  if (typeof data.error === "string") {
    throw new Error(data.error);
  }
  const out = data.translatedText ?? data.translation ?? data.text;
  if (typeof out !== "string") {
    throw new Error("El servidor local no devolvió `translatedText`.");
  }
  return out;
}

export interface WhisperModelEntryDto {
  id: string;
  label: string;
  sizeMb: number;
  installed: boolean;
  path: string;
}

export interface VoiceStatusDto {
  hasMic: boolean;
  micName: string | null;
  modelsDir: string;
  nativeWhisperCompiled: boolean;
  whisperCliFound: boolean;
  whisperCliPath: string | null;
  recording: boolean;
  models: WhisperModelEntryDto[];
}

export interface VoiceTranscriptResultDto {
  text: string;
  engine: string;
  wavPath: string | null;
  durationMs: number;
  needsModel: boolean;
  needsBinary: boolean;
}

export async function voiceListModels(): Promise<VoiceStatusDto> {
  if (!isTauriRuntime()) {
    return {
      hasMic: typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
      micName: "Micrófono del navegador",
      modelsDir: "Web Speech API",
      nativeWhisperCompiled: false,
      whisperCliFound: false,
      whisperCliPath: null,
      recording: false,
      models: [],
    };
  }
  return invoke<VoiceStatusDto>("voice_list_models");
}

export async function voiceDownloadModel(modelId: string): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("La descarga de modelos Whisper GGML es exclusiva de TYHCO Escritorio.");
  }
  return invoke<string>("voice_download_model", { modelId });
}

export async function voiceStartRecording(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("voice_start_recording");
}

export async function voiceStopAndTranscribe(
  language: string,
  modelId: string,
): Promise<VoiceTranscriptResultDto> {
  if (!isTauriRuntime()) {
    throw new Error("La transcripción Whisper local requiere TYHCO Escritorio.");
  }
  return invoke<VoiceTranscriptResultDto>("voice_stop_and_transcribe", {
    language,
    modelId,
  });
}
