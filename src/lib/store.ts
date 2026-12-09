import { create } from "zustand";
import {
  base64ToBytes,
  getAutosaveEnabled,
  getDraftNoticeEnabled,
  loadDraft,
  setAutosaveEnabledStorage,
  setDraftNoticeEnabledStorage,
} from "./autosave";
import {
  boardApi,
  closeSession as ipcCloseSession,
  createSession as ipcCreateSession,
  formatIpcError,
  getColibriProjectForSession,
  getRuntimeMode,
  isTauriRuntime,
  listSessionCommands,
  listSessions,
  mcpDispatch,
  mcpListTools,
  mcpTelemetry,
  openColibriProjectFromJson,
  openFile as ipcOpenFile,
  openPreviewBoardFromJson,
  pickOpenFilePath,
  pickSaveFilePath,
  readTextFileLocal,
  recentFiles as ipcRecentFiles,
  saveSession as ipcSaveSession,
  setActiveSession as ipcSetActiveSession,
  writeTextFileLocal,
  workspaceStartupModule,
} from "./ipc";
import { MODULES_META } from "./icons";
import {
  getEmbeddedBridge,
  queueInitialFileForSession,
  waitForEmbeddedBridge,
} from "./embeddedRegistry";
import {
  collectSlideImportShape,
  extractFromJsonDocument,
  inferModuleFromFileName,
  isTextualImportFile,
  normalizeDeckInspect,
  normalizeDocumentInspect,
  normalizeSheets,
  normalizeTextExtract,
  unwrapPagePayload,
  WORKSPACE_OPEN_ACCEPT,
  type ExtractedTable,
  type ImportedSheet,
  type WorkspaceFileExtract,
} from "./fileImport";
import {
  createBlankColibriProject,
  parseJsonToTable,
} from "../editors/colibri/colibriEngine";
import type {
  BoardDocument,
  CommandDescriptor,
  JsonRpcResponse,
  McpTelemetryEvent,
  McpToolDef,
  ModuleKind,
  RecentEntry,
  RuntimeMode,
  SessionSummary,
  ThemeMode,
} from "./types";

const THEME_STORAGE_KEY = "ccr.theme";
const FOCUS_STORAGE_KEY = "ccr.focusMode";

function loadInitialFocusMode(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(FOCUS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function loadInitialTheme(): ThemeMode {
  if (typeof window === "undefined") return "ivory";
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === "nocturne" ? "nocturne" : "ivory";
}

function getInitialViewMode(): "landing" | "hub" | "editor" {
  if (isTauriRuntime()) return "hub";
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const modParam = params.get("module");
    if (
      params.get("app") === "1" ||
      modParam === "yiguirro" ||
      modParam === "hormiga" ||
      modParam === "tucan" ||
      modParam === "board" ||
      modParam === "colibri"
    ) {
      return "hub";
    }
  }
  return "landing";
}

export type ViewMode = "landing" | "hub" | "editor" | "licenses";
export type PrimaryViewMode = "landing" | "hub" | "editor";
export type AutosaveStatus = "idle" | "saving" | "saved" | "error" | "paused";

export interface SuiteStore {
  runtimeMode: RuntimeMode;
  theme: ThemeMode;
  focusMode: boolean;
  viewMode: ViewMode;
  previousViewMode: PrimaryViewMode;
  sessions: SessionSummary[];
  activeSessionId: string | null;
  standaloneModule: ModuleKind | null;
  recentFiles: RecentEntry[];
  commandsBySession: Record<string, CommandDescriptor[]>;
  mcpTools: McpToolDef[];
  mcpTelemetry: McpTelemetryEvent[];
  lastMcpResponse: JsonRpcResponse | null;
  commandPaletteOpen: boolean;
  mcpDrawerOpen: boolean;
  mcpTab: "console" | "diagnostics";
  licensesModalOpen: boolean;
  statusMessage: string;
  busy: boolean;
  lastError: string | null;
  autosaveEnabled: boolean;
  draftNoticeEnabled: boolean;
  autosaveStatus: AutosaveStatus;
  lastAutosaveAt: Record<string, string>;

  bootstrap: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setFocusMode: (on: boolean) => void;
  toggleFocusMode: () => void;
  setViewMode: (mode: ViewMode) => void;
  createSession: (module: ModuleKind, title?: string) => Promise<SessionSummary | null>;
  openFileDialog: () => Promise<void>;
  openFilePath: (path: string) => Promise<void>;
  extractLocalFile: (file: File) => Promise<WorkspaceFileExtract>;
  saveActiveSession: (saveAs?: boolean) => Promise<void>;
  closeSession: (sessionId: string) => Promise<void>;
  selectSession: (sessionId: string) => Promise<void>;
  activateModuleChannel: (module: ModuleKind) => Promise<void>;
  refreshCommands: (sessionId: string) => Promise<void>;
  runActiveCommand: (commandId: string, params?: unknown) => Promise<unknown>;
  refreshMcp: () => Promise<void>;
  dispatchMcp: (toolName: string, args: Record<string, unknown>) => Promise<JsonRpcResponse | null>;
  setCommandPaletteOpen: (open: boolean) => void;
  setLicensesModalOpen: (open: boolean) => void;
  toggleMcpDrawer: () => void;
  openMcpDrawer: (tab?: "console" | "diagnostics") => void;
  setMcpTab: (tab: "console" | "diagnostics") => void;
  clearError: () => void;
  setSessionDirty: (sessionId: string, dirty: boolean) => void;
  setAutosaveEnabled: (enabled: boolean) => void;
  setDraftNoticeEnabled: (enabled: boolean) => void;
  setAutosaveState: (status: AutosaveStatus, sessionId?: string, timestampIso?: string) => void;
  applySavedSessionSummary: (summary: SessionSummary) => Promise<void>;
  openMarkdownInYiguirro: (title: string, markdown: string) => Promise<void>;
  openDraftDocument: (draftKey: string) => Promise<void>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function basename(pathOrName: string): string {
  return pathOrName.split(/[\\/]/).pop() || pathOrName;
}

function parseBoardDocument(fileName: string, parsed: unknown): BoardDocument | null {
  const boardParsed = parsed as Partial<BoardDocument> | null;
  if (!boardParsed || !Array.isArray(boardParsed.nodes)) return null;
  return {
    schemaVersion: typeof boardParsed.schemaVersion === "number" ? boardParsed.schemaVersion : 2,
    title: typeof boardParsed.title === "string" ? boardParsed.title : fileName,
    nodes: boardParsed.nodes,
    edges: Array.isArray(boardParsed.edges) ? boardParsed.edges : [],
    strokes: Array.isArray(boardParsed.strokes) ? boardParsed.strokes : [],
    viewport: boardParsed.viewport ?? { x: 0, y: 0, zoom: 1 },
  };
}

function colibriProjectFromJsonText(fileName: string, text: string) {
  const parsed = JSON.parse(text) as Record<string, unknown> | unknown[];
  if (
    parsed &&
    !Array.isArray(parsed) &&
    Array.isArray((parsed as Record<string, unknown>).tables) &&
    Array.isArray((parsed as Record<string, unknown>).pages)
  ) {
    return { project: parsed, projectFile: true };
  }
  const title = basename(fileName).replace(/\.[^.]+$/i, "") || "Datos_JSON";
  const project = createBlankColibriProject(title);
  project.tables = [parseJsonToTable(title, text, 0)];
  return { project, projectFile: false };
}

async function readEmbeddedExtract(
  file: File,
  module: ModuleKind,
): Promise<WorkspaceFileExtract> {
  const state = useSuiteStore.getState();
  const originalSessionId = state.activeSessionId;
  const originalView = state.viewMode;
  const created = await ipcCreateSession(module, `Extrayendo ${file.name}`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  queueInitialFileForSession(created.id, file.name, bytes);
  const { sessions } = await listSessions();
  useSuiteStore.setState({
    sessions,
    activeSessionId: created.id,
    viewMode: "editor",
    statusMessage: `Leyendo ${file.name}…`,
  });

  const restore = async () => {
    try {
      if (originalSessionId && originalSessionId !== created.id) {
        await ipcSetActiveSession(originalSessionId);
      }
    } catch {
      // La restauración visual continúa aunque la sesión original ya no exista.
    }
    try {
      await ipcCloseSession(created.id);
    } catch {
      // El cierre del canal temporal no debe ocultar el error real del archivo.
    }
    const refreshed = await listSessions().catch(() => ({ activeId: null, sessions: [] }));
    const restoredActive =
      originalSessionId && refreshed.sessions.some((s) => s.id === originalSessionId)
        ? originalSessionId
        : refreshed.sessions.find((s) => s.id !== created.id)?.id ?? null;
    useSuiteStore.setState({
      sessions: refreshed.sessions,
      activeSessionId: restoredActive,
      viewMode: restoredActive ? "editor" : originalView === "licenses" ? "licenses" : "hub",
      statusMessage: "Estación lista",
    });
  };

  try {
    const bridge = await waitForEmbeddedBridge(created.id, undefined, 120_000);
    let inspect: unknown = null;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      try {
        const candidate = await bridge.docInspect();
        const payload = unwrapPagePayload(candidate);
        const hasContent =
          (Array.isArray(payload.blocks) && payload.blocks.length > 0) ||
          (Array.isArray(payload.sheets) && payload.sheets.length > 0) ||
          (Array.isArray(payload.slides) && payload.slides.length > 0) ||
          typeof payload.text === "string";
        if (hasContent) {
          inspect = candidate;
          break;
        }
      } catch {
        // El iframe puede seguir cargando el archivo; reintenta hasta el límite.
      }
      await delay(250);
    }
    if (!inspect) {
      throw new Error(`No se pudo leer ${file.name} en el motor local.`);
    }

    if (module === "yiguirro") return normalizeDocumentInspect(file.name, inspect);
    if (module === "tucan") {
      const payload = unwrapPagePayload(inspect);
      const rawSlides = Array.isArray(payload.slides) ? payload.slides : [];
      const detailedSlides: Record<string, unknown>[] = [];
      const tables: ExtractedTable[] = [];
      for (const [index, rawSlide] of rawSlides.entries()) {
        const slide = (rawSlide ?? {}) as Record<string, unknown>;
        const detailRaw = await bridge.runPageCommand("slide.inspect", {
          index: Number(slide.index ?? index),
        });
        const detail = unwrapPagePayload(detailRaw);
        const texts: string[] = [];
        const shapes = Array.isArray(detail.shapes) ? detail.shapes : [];
        shapes.forEach((shape) =>
          collectSlideImportShape(shape, texts, tables, `Diapositiva ${index + 1}`),
        );
        detailedSlides.push({
          ...slide,
          title: detail.title ?? slide.title,
          notes: detail.notes ?? slide.notes,
          ...(texts.length ? { texts } : {}),
        });
      }
      return normalizeDeckInspect(file.name, { ...payload, slides: detailedSlides }, tables);
    }

    const payload = unwrapPagePayload(inspect);
    const rawSheets = Array.isArray(payload.sheets) ? payload.sheets : [];
    const sheets: ImportedSheet[] = [];
    for (const [index, rawSheet] of rawSheets.entries()) {
      const sheet = (rawSheet ?? {}) as Record<string, unknown>;
      const range =
        typeof sheet.usedRange === "string" && sheet.usedRange.trim()
          ? sheet.usedRange
          : "A1:Z200";
      const readRaw = await bridge.runPageCommand("sheet.read", {
        range,
        sheet: typeof sheet.name === "string" ? sheet.name : index,
        formatted: false,
      });
      const readPayload = unwrapPagePayload(readRaw);
      const values = Array.isArray(readPayload.values)
        ? (readPayload.values as unknown[][])
        : [];
      sheets.push({
        index: Number(sheet.index ?? index),
        name: typeof sheet.name === "string" ? sheet.name : `Hoja ${index + 1}`,
        values,
      });
    }
    return normalizeSheets(file.name, inspect, sheets);
  } finally {
    await restore();
  }
}

export const useSuiteStore = create<SuiteStore>((set, get) => ({
  runtimeMode: getRuntimeMode(),
  theme: loadInitialTheme(),
  focusMode: loadInitialFocusMode(),
  viewMode: getInitialViewMode(),
  previousViewMode: getInitialViewMode(),
  sessions: [],
  activeSessionId: null,
  standaloneModule: null,
  recentFiles: [],
  commandsBySession: {},
  mcpTools: [],
  mcpTelemetry: [],
  lastMcpResponse: null,
  commandPaletteOpen: false,
  mcpDrawerOpen: false,
  mcpTab: "console",
  licensesModalOpen: false,
  statusMessage: "Estación lista",
  busy: false,
  lastError: null,
  autosaveEnabled: getAutosaveEnabled(),
  draftNoticeEnabled: getDraftNoticeEnabled(),
  autosaveStatus: getAutosaveEnabled() ? "idle" : "paused",
  lastAutosaveAt: {},

  bootstrap: async () => {
    set({ busy: true, lastError: null });
    try {
      const [{ activeId, sessions }, recents, tools, telemetry, startup] = await Promise.all([
        listSessions(),
        ipcRecentFiles(),
        mcpListTools(),
        mcpTelemetry(),
        workspaceStartupModule(),
      ]);
      const urlParams =
        typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
      const modParam = urlParams?.get("module");
      const hasValidModParam =
        modParam === "yiguirro" ||
        modParam === "hormiga" ||
        modParam === "tucan" ||
        modParam === "board" ||
        modParam === "colibri";
      const requestedModule = hasValidModParam ? (modParam as ModuleKind) : startup.module;
      const standaloneModule = startup.standalone ? startup.module : null;
      const forceHub = urlParams?.get("app") === "1";
      const currentView = get().viewMode;

      const nextViewMode: PrimaryViewMode = isTauriRuntime()
        ? requestedModule || (sessions.length > 0 && activeId)
          ? "editor"
          : "hub"
        : hasValidModParam
          ? "editor"
          : forceHub || (currentView !== "landing" && currentView !== "licenses")
            ? sessions.length > 0 && activeId
              ? "editor"
              : "hub"
            : "landing";

      set({
        runtimeMode: getRuntimeMode(),
        sessions,
        activeSessionId: activeId,
        standaloneModule,
        recentFiles: recents,
        mcpTools: tools,
        mcpTelemetry: telemetry,
        viewMode: currentView === "licenses" ? "licenses" : nextViewMode,
        previousViewMode: nextViewMode,
        statusMessage: isTauriRuntime()
          ? "Motores Rust conectados"
          : "Tyhco Online · creativecr.es",
      });
      if (requestedModule) {
        const existing = sessions.find((s) => s.module === requestedModule);
        if (existing) {
          await get().selectSession(existing.id);
        } else {
          await get().createSession(requestedModule);
        }
      } else if (activeId) {
        await get().refreshCommands(activeId);
      }
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    } finally {
      set({ busy: false });
    }
  },

  setTheme: (theme) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
    set({ theme });
  },

  toggleTheme: () => {
    const next = get().theme === "ivory" ? "nocturne" : "ivory";
    get().setTheme(next);
  },

  setFocusMode: (on) => {
    try {
      window.localStorage.setItem(FOCUS_STORAGE_KEY, on ? "1" : "0");
    } catch {
      // Best effort persistence.
    }
    set({ focusMode: on });
  },

  toggleFocusMode: () => {
    get().setFocusMode(!get().focusMode);
  },

  setViewMode: (viewMode) =>
    set((state) => ({
      viewMode,
      licensesModalOpen: viewMode === "licenses",
      previousViewMode: viewMode !== "licenses" ? viewMode : state.previousViewMode,
    })),

  createSession: async (module, title) => {
    const standaloneModule = get().standaloneModule;
    if (standaloneModule && module !== standaloneModule) {
      set({
        lastError: `${MODULES_META[module].name} no está instalado en este acceso. Instala su programa independiente o abre Tyhco Suite Completa.`,
      });
      return null;
    }
    set({ busy: true, lastError: null });
    try {
      const created = await ipcCreateSession(module, title);
      const { sessions } = await listSessions();
      set({
        sessions,
        activeSessionId: created.id,
        viewMode: "editor",
        statusMessage: `Canal ${created.title} activado`,
      });
      await get().refreshCommands(created.id);
      return created;
    } catch (err) {
      set({ lastError: formatIpcError(err) });
      return null;
    } finally {
      set({ busy: false });
    }
  },

  openFileDialog: async () => {
    try {
      if (!isTauriRuntime()) {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = WORKSPACE_OPEN_ACCEPT;
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return;
          void (async () => {
            try {
              const module = inferModuleFromFileName(file.name);
              if (module === "board") {
                const doc = parseBoardDocument(file.name, JSON.parse(await file.text()));
                if (!doc) {
                  throw new Error("El archivo no corresponde a un tablero válido (.ccrboard.json).");
                }
                const opened = openPreviewBoardFromJson(file.name, doc);
                const { sessions } = await listSessions();
                set({
                  sessions,
                  activeSessionId: opened.id,
                  viewMode: "editor",
                  statusMessage: `Tablero abierto: ${file.name}`,
                });
                await get().refreshCommands(opened.id);
                return;
              }
              if (module === "colibri" || file.name.toLowerCase().endsWith(".json")) {
                const text = await file.text();
                const { project, projectFile } = colibriProjectFromJsonText(file.name, text);
                const opened = openColibriProjectFromJson(file.name, project, file.name);
                const { sessions } = await listSessions();
                set({
                  sessions,
                  activeSessionId: opened.id,
                  viewMode: "editor",
                  statusMessage: projectFile
                    ? `Informe Colibrí abierto: ${file.name}`
                    : `Datos JSON abiertos en Colibrí: ${file.name}`,
                });
                await get().refreshCommands(opened.id);
                return;
              }
              if (!module) {
                throw new Error(`Formato no soportado por Tyhco: ${file.name}`);
              }
              const bytes = new Uint8Array(await file.arrayBuffer());
              const created = await get().createSession(module, file.name);
              if (!created) throw new Error(`No se pudo crear la sesión ${module}.`);
              queueInitialFileForSession(created.id, file.name, bytes);
              set({ statusMessage: `Abriendo ${file.name} en ${created.title}…` });
            } catch (err) {
              set({ lastError: formatIpcError(err) });
            }
          })();
        };
        input.click();
        return;
      }
      const path = await pickOpenFilePath(get().standaloneModule ?? undefined);
      if (path) {
        await get().openFilePath(path);
      }
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    }
  },

  openFilePath: async (path) => {
    set({ busy: true, lastError: null });
    try {
      const standaloneModule = get().standaloneModule;
      const inferredModule = inferModuleFromFileName(path);
      if (standaloneModule && inferredModule && inferredModule !== standaloneModule) {
        throw new Error(
          `${basename(path)} pertenece a ${MODULES_META[inferredModule].name}, que no está instalado en este acceso. Instálalo o abre Tyhco Suite Completa.`,
        );
      }
      if (path.toLowerCase().endsWith(".ccrbi.json")) {
        const raw = await readTextFileLocal(path);
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (!parsed || !Array.isArray(parsed.tables) || !Array.isArray(parsed.pages)) {
          throw new Error("El archivo no corresponde a un proyecto válido de Colibrí (.ccrbi.json).");
        }
        const fileName = path.split(/[\\/]/).pop() || "Informe.ccrbi.json";
        const opened = openColibriProjectFromJson(fileName, parsed, path);
        const { sessions } = await listSessions();
        set({
          sessions,
          activeSessionId: opened.id,
          viewMode: "editor",
          statusMessage: `Informe Colibrí abierto: ${opened.title}`,
        });
        await get().refreshCommands(opened.id);
        return;
      }
      if ((/\.json$/i.test(path) && !/\.ccrboard\.json$/i.test(path)) || /\.(ccrboard|ccrbi)$/i.test(path)) {
        const raw = await readTextFileLocal(path);
        const parsed = JSON.parse(raw) as unknown;
        const boardDoc = parseBoardDocument(basename(path), parsed);
        if (boardDoc) {
          if (standaloneModule === "colibri") {
            throw new Error("Un tablero .ccrboard no puede abrirse directamente desde Colibrí; usa Importar dentro del informe.");
          }
          const created = await ipcCreateSession("board", boardDoc.title);
          await boardApi.executeCommand(created.id, "board.loadDocument", boardDoc);
          const { sessions } = await listSessions();
          set({
            sessions,
            activeSessionId: created.id,
            viewMode: "editor",
            statusMessage: `Tablero abierto: ${created.title}`,
          });
          await get().refreshCommands(created.id);
          return;
        }
        if (standaloneModule === "board") {
          throw new Error("El JSON seleccionado no corresponde a un tablero válido de Tablero de Misión.");
        }
        const { project, projectFile } = colibriProjectFromJsonText(basename(path), raw);
        const opened = openColibriProjectFromJson(basename(path), project, path);
        const { sessions } = await listSessions();
        set({
          sessions,
          activeSessionId: opened.id,
          viewMode: "editor",
          statusMessage: projectFile
            ? `Informe Colibrí abierto: ${opened.title}`
            : `Datos JSON abiertos en Colibrí: ${opened.title}`,
        });
        await get().refreshCommands(opened.id);
        return;
      }
      const opened = await ipcOpenFile(path);
      const [{ sessions }, recents] = await Promise.all([listSessions(), ipcRecentFiles()]);
      set({
        sessions,
        recentFiles: recents,
        activeSessionId: opened.id,
        viewMode: "editor",
        statusMessage: `Abierto: ${opened.title}`,
      });
      await get().refreshCommands(opened.id);
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    } finally {
      set({ busy: false });
    }
  },

  extractLocalFile: async (file) => {
    const module = inferModuleFromFileName(file.name);
    if (module === "board") {
      const doc = parseBoardDocument(file.name, JSON.parse(await file.text()));
      if (!doc) throw new Error("El tablero seleccionado no tiene formato .ccrboard.json válido.");
      return {
        path: null,
        fileName: file.name,
        module,
        title: doc.title,
        board: doc,
        sourceFormat: "json",
      };
    }
    if (module === "colibri") {
      const text = await file.text();
      return extractFromJsonDocument(file.name, text, JSON.parse(text));
    }
    if (isTextualImportFile(file.name) || !module) {
      return normalizeTextExtract(file.name, await file.text());
    }
    return readEmbeddedExtract(file, module);
  },

  saveActiveSession: async (saveAs = false) => {
    const { sessions, activeSessionId } = get();
    const active = sessions.find((s) => s.id === activeSessionId);
    if (!active) return;

    const embedded = getEmbeddedBridge(active.id);
    if (embedded) {
      const cmdId = saveAs ? "file.saveAs" : "file.save";
      set({ statusMessage: `Solicitando guardado a ${active.title}…` });
      try {
        await embedded.runPageCommand(cmdId, {});
      } catch (err) {
        set({ lastError: formatIpcError(err) });
      }
      return;
    }

    set({ busy: true, lastError: null });
    try {
      if (active.module === "colibri") {
        const project = getColibriProjectForSession(active.id);
        if (!project) {
          throw new Error("El proyecto de Colibrí aún no está inicializado.");
        }
        const safeTitle =
          (active.title || "informe-colibri").replace(/[<>:"/\\|?*]+/g, "_").trim() || "informe-colibri";
        const serialized = JSON.stringify(project, null, 2);

        if (!isTauriRuntime()) {
          const filename = safeTitle.endsWith(".ccrbi.json") ? safeTitle : `${safeTitle}.ccrbi.json`;
          const blob = new Blob([serialized], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          const saved = await ipcSaveSession(active.id, filename);
          const { sessions: refreshed } = await listSessions();
          set({
            sessions: refreshed,
            statusMessage: `Proyecto Colibrí descargado: ${saved.path ?? filename}`,
          });
          return;
        }

        let targetPath = !saveAs ? (active.path ?? undefined) : undefined;
        if (!targetPath) {
          const picked = await pickSaveFilePath("colibri", safeTitle);
          if (!picked) {
            set({ busy: false });
            return;
          }
          targetPath = picked.endsWith(".ccrbi.json") ? picked : `${picked.replace(/\.json$/i, "")}.ccrbi.json`;
        }
        await writeTextFileLocal(targetPath, serialized);
        const saved = await ipcSaveSession(active.id, targetPath);
        const { sessions: refreshed } = await listSessions();
        set({
          sessions: refreshed,
          statusMessage: `Guardado Colibrí: ${saved.title}`,
        });
        return;
      }

      let targetPath = active.path ?? undefined;
      if (!targetPath || saveAs) {
        if (!isTauriRuntime()) {
          if (active.module === "board") {
            const doc = await boardApi.inspect(active.id);
            const safeTitle =
              (active.title || doc.title || "tablero")
                .replace(/[<>:"/\\|?*]+/g, "_")
                .trim() || "tablero";
            const filename = safeTitle.endsWith(".ccrboard.json")
              ? safeTitle
              : `${safeTitle}.ccrboard.json`;
            const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            const saved = await ipcSaveSession(active.id, filename);
            const { sessions: refreshed } = await listSessions();
            set({
              sessions: refreshed,
              statusMessage: `Tablero descargado: ${saved.path ?? filename}`,
            });
            return;
          }
          const saved = await ipcSaveSession(active.id);
          const { sessions: refreshed } = await listSessions();
          set({ sessions: refreshed, statusMessage: `Guardado (preview): ${saved.title}` });
          return;
        }
        const picked = await pickSaveFilePath(active.module, active.title);
        if (!picked) {
          set({ busy: false });
          return;
        }
        targetPath = picked;
      }
      const saved = await ipcSaveSession(active.id, targetPath);
      const [{ sessions: refreshed }, recents] = await Promise.all([
        listSessions(),
        ipcRecentFiles(),
      ]);
      set({
        sessions: refreshed,
        recentFiles: recents,
        statusMessage: `Guardado: ${saved.title}`,
      });
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    } finally {
      set({ busy: false });
    }
  },

  closeSession: async (sessionId) => {
    set({ busy: true, lastError: null });
    try {
      await ipcCloseSession(sessionId);
      const { activeId, sessions } = await listSessions();
      const nextMap = { ...get().commandsBySession };
      delete nextMap[sessionId];
      set({
        sessions,
        activeSessionId: activeId,
        commandsBySession: nextMap,
        viewMode: sessions.length === 0 ? "hub" : get().viewMode,
        statusMessage: "Canal cerrado",
      });
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    } finally {
      set({ busy: false });
    }
  },

  selectSession: async (sessionId) => {
    set({ lastError: null });
    try {
      await ipcSetActiveSession(sessionId);
      set({ activeSessionId: sessionId, viewMode: "editor" });
      if (!get().commandsBySession[sessionId]) {
        await get().refreshCommands(sessionId);
      }
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    }
  },

  activateModuleChannel: async (module) => {
    const existing = get().sessions.find((s) => s.module === module);
    if (existing) {
      await get().selectSession(existing.id);
    } else {
      await get().createSession(module);
    }
  },

  refreshCommands: async (sessionId) => {
    try {
      const cmds = await listSessionCommands(sessionId);
      set((state) => ({
        commandsBySession: {
          ...state.commandsBySession,
          [sessionId]: cmds,
        },
      }));
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    }
  },

  runActiveCommand: async (commandId, params = {}) => {
    const { sessions, activeSessionId } = get();
    const active = sessions.find((s) => s.id === activeSessionId);
    if (!active) return null;

    const embedded = getEmbeddedBridge(active.id);
    if (embedded) {
      try {
        const res = await embedded.runPageCommand(commandId, params);
        set({ statusMessage: `${active.title}: ${commandId}` });
        return res;
      } catch (err) {
        set({ lastError: formatIpcError(err) });
        return null;
      }
    }

    if (!isTauriRuntime() && active.module !== "board") {
      set({ statusMessage: `Comando '${commandId}' registrado (modo vista previa)` });
      return null;
    }

    set({ busy: true, lastError: null });
    try {
      const out = await boardApi.executeCommand(active.id, commandId, params);
      const { sessions: refreshed } = await listSessions();
      set({
        sessions: refreshed,
        statusMessage: `Ejecutado: ${commandId}`,
      });
      return out;
    } catch (err) {
      set({ lastError: formatIpcError(err) });
      return null;
    } finally {
      set({ busy: false });
    }
  },

  refreshMcp: async () => {
    try {
      const [tools, telemetry] = await Promise.all([mcpListTools(), mcpTelemetry()]);
      set({ mcpTools: tools, mcpTelemetry: telemetry });
    } catch (err) {
      set({ lastError: formatIpcError(err) });
    }
  },

  dispatchMcp: async (toolName, args) => {
    set({ busy: true, lastError: null });
    try {
      const resp = await mcpDispatch({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: { name: toolName, arguments: args },
      });
      const [{ activeId, sessions }, telemetry] = await Promise.all([
        listSessions(),
        mcpTelemetry(),
      ]);
      set({
        sessions,
        activeSessionId: activeId,
        mcpTelemetry: telemetry,
        lastMcpResponse: resp,
        statusMessage: `MCP: ${toolName}`,
      });
      return resp;
    } catch (err) {
      set({ lastError: formatIpcError(err) });
      return null;
    } finally {
      set({ busy: false });
    }
  },

  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setLicensesModalOpen: (licensesModalOpen) =>
    set((state) => {
      if (licensesModalOpen) {
        const prev: PrimaryViewMode =
          state.viewMode !== "licenses" ? state.viewMode : state.previousViewMode;
        return {
          licensesModalOpen: true,
          previousViewMode: prev,
          viewMode: "licenses",
        };
      }
      return {
        licensesModalOpen: false,
        viewMode: state.previousViewMode,
      };
    }),
  toggleMcpDrawer: () => set((s) => ({ mcpDrawerOpen: !s.mcpDrawerOpen })),
  openMcpDrawer: (tab) =>
    set((s) => ({ mcpDrawerOpen: true, mcpTab: tab ?? s.mcpTab })),
  setMcpTab: (mcpTab) => set({ mcpTab }),
  clearError: () => set({ lastError: null }),

  setSessionDirty: (sessionId, dirty) =>
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === sessionId ? { ...s, dirty } : s)),
    })),

  setAutosaveEnabled: (enabled) => {
    setAutosaveEnabledStorage(enabled);
    set({
      autosaveEnabled: enabled,
      autosaveStatus: enabled ? "idle" : "paused",
      statusMessage: enabled
        ? "Autoguardado activado (borrador local continuo)"
        : "Autoguardado en pausa",
    });
  },

  setDraftNoticeEnabled: (enabled) => {
    setDraftNoticeEnabledStorage(enabled);
    set({
      draftNoticeEnabled: enabled,
      statusMessage: enabled
        ? "Avisos de borrador activados"
        : "Avisos de borrador desactivados (el autoguardado sigue funcionando)",
    });
  },

  setAutosaveState: (status, sessionId, timestampIso) =>
    set((state) => ({
      autosaveStatus: status,
      lastAutosaveAt:
        sessionId && timestampIso
          ? { ...state.lastAutosaveAt, [sessionId]: timestampIso }
          : state.lastAutosaveAt,
    })),

  applySavedSessionSummary: async (summary) => {
    const recents = isTauriRuntime() ? await ipcRecentFiles() : get().recentFiles;
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === summary.id ? summary : s)),
      recentFiles: recents,
      statusMessage: `Guardado: ${summary.title}`,
    }));
  },

  openMarkdownInYiguirro: async (title, markdown) => {
    const created = await get().createSession("yiguirro", title);
    if (!created) return;
    const encoded = new TextEncoder().encode(markdown);
    const safeName = `${title.replace(/[\\/:*?"<>|]/g, "_") || "Tablero"}.md`;
    queueInitialFileForSession(created.id, safeName, encoded);
  },

  openDraftDocument: async (draftKey) => {
    const draft = await loadDraft(draftKey);
    if (!draft) {
      set({ lastError: "No se encontró el borrador del documento." });
      return;
    }

    const existing = get().sessions.find((s) => s.id === draft.sessionId);
    if (existing) {
      await get().selectSession(existing.id);
      return;
    }

    if (draft.module === "board" && draft.contentFormat === "board-json") {
      try {
        const fileName = draft.fileName ?? `${draft.title}.ccrboard.json`;
        const doc = parseBoardDocument(fileName, JSON.parse(draft.content));
        if (!doc) throw new Error("Borrador de tablero inválido.");
        const opened = openPreviewBoardFromJson(fileName, doc);
        const { sessions } = await listSessions();
        set({
          sessions,
          activeSessionId: opened.id,
          viewMode: "editor",
          statusMessage: `Documento abierto: ${draft.title}`,
        });
        await get().refreshCommands(opened.id);
      } catch (err) {
        set({ lastError: formatIpcError(err) });
      }
      return;
    }

    if (draft.module === "colibri" && draft.contentFormat !== "binary-base64") {
      try {
        const fileName = draft.fileName ?? `${draft.title}.json`;
        const { project } = colibriProjectFromJsonText(fileName, draft.content);
        const opened = openColibriProjectFromJson(fileName, project, fileName);
        const { sessions } = await listSessions();
        set({
          sessions,
          activeSessionId: opened.id,
          viewMode: "editor",
          statusMessage: `Documento abierto: ${draft.title}`,
        });
        await get().refreshCommands(opened.id);
      } catch (err) {
        set({ lastError: formatIpcError(err) });
      }
      return;
    }

    if (draft.contentFormat === "binary-base64") {
      const created = await get().createSession(draft.module, draft.title);
      if (!created) return;
      const fileName =
        draft.fileName ?? `${draft.title.replace(/[\\/:*?"<>|]/g, "_") || "Documento"}.bin`;
      queueInitialFileForSession(created.id, fileName, base64ToBytes(draft.content));
      set({ statusMessage: `Abriendo ${draft.title} en ${created.title}…` });
      return;
    }

    await get().openMarkdownInYiguirro(draft.title, draft.content);
  },
}));
