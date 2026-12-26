import { useState, type CSSProperties } from "react";
import { getEmbeddedBridge } from "../lib/embeddedRegistry";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { boardApi } from "../lib/ipc";
import { useSuiteStore } from "../lib/store";
import type { ModuleKind } from "../lib/types";

const MODULE_ORDER: readonly ModuleKind[] = ["yiguirro", "hormiga", "tucan", "colibri", "board"];

const MOBILE_BAR_BG: Record<ModuleKind | "hub", string> = {
  yiguirro: "#0068B8",
  hormiga: "#007A52",
  tucan: "#C26D00",
  colibri: "#6B21A8",
  board: "#C93B1D",
  hub: "#14171F",
};

type ToolTab = "inicio" | "insertar" | "vista";

interface ToolAction {
  label: string;
  icon: string;
  cmd: string;
  params?: Record<string, unknown>;
}

const YIGUIRRO_TOOLS: Record<ToolTab, ToolAction[]> = {
  inicio: [
    { label: "Negrita", icon: "ph:text-b", cmd: "format.bold" },
    { label: "Cursiva", icon: "ph:text-italic", cmd: "format.italic" },
    { label: "Subrayado", icon: "ph:text-underline", cmd: "format.underline" },
    { label: "Tachado", icon: "ph:text-strikethrough", cmd: "format.strikethrough" },
    { label: "Izquierda", icon: "ph:align-left", cmd: "para.alignLeft" },
    { label: "Centrar", icon: "ph:align-center-horizontal", cmd: "para.alignCenter" },
    { label: "Derecha", icon: "ph:align-right", cmd: "para.alignRight" },
    { label: "Viñetas", icon: "ph:list-bullets", cmd: "list.bullet" },
    { label: "Numeración", icon: "ph:list-numbers", cmd: "list.number" },
    { label: "Título 1", icon: "ph:text-t", cmd: "para.heading1" },
    { label: "Limpiar", icon: "ph:broom", cmd: "format.resetChar" },
  ],
  insertar: [
    { label: "Tabla", icon: "ph:table", cmd: "insert.table" },
    { label: "Salto pág.", icon: "ph:rows", cmd: "insert.pageBreak" },
    { label: "Vínculo", icon: "ph:link", cmd: "insert.hyperlink" },
    { label: "Comentario", icon: "ph:note", cmd: "review.newComment" },
  ],
  vista: [
    { label: "Ancho pág.", icon: "ph:arrows-out-line-horizontal", cmd: "view.zoom", params: { mode: "pageWidth" } },
    { label: "Zoom 100%", icon: "ph:magnifying-glass", cmd: "view.zoom", params: { percent: 100 } },
    { label: "Ribbon full", icon: "ph:sliders-horizontal", cmd: "ui.collapseRibbon" },
    { label: "Reemplazar", icon: "ph:arrows-clockwise", cmd: "edit.findReplace" },
    { label: "Ortografía", icon: "ph:check-circle", cmd: "review.spelling" },
  ],
};

const HORMIGA_TOOLS: Record<ToolTab, ToolAction[]> = {
  inicio: [
    { label: "Negrita", icon: "ph:text-b", cmd: "format.bold" },
    { label: "Cursiva", icon: "ph:text-italic", cmd: "format.italic" },
    { label: "Subrayado", icon: "ph:text-underline", cmd: "format.underline" },
    { label: "Moneda", icon: "ph:calculator", cmd: "format.currency" },
    { label: "Porcentaje", icon: "ph:chart-pie", cmd: "format.percent" },
    { label: "Autosuma", icon: "ph:sigma", cmd: "formula.autoSum" },
    { label: "Izquierda", icon: "ph:align-left", cmd: "format.alignLeft" },
    { label: "Centrar", icon: "ph:align-center-horizontal", cmd: "format.alignCenter" },
    { label: "Derecha", icon: "ph:align-right", cmd: "format.alignRight" },
    { label: "Borrar", icon: "ph:eraser", cmd: "edit.clear" },
  ],
  insertar: [
    { label: "Fila", icon: "ph:rows", cmd: "row.insert" },
    { label: "Columna", icon: "ph:columns", cmd: "col.insert" },
    { label: "Nueva hoja", icon: "ph:plus", cmd: "sheet.add" },
  ],
  vista: [
    { label: "Buscar", icon: "ph:magnifying-glass", cmd: "edit.find" },
    { label: "Inmovilizar", icon: "ph:lock-simple", cmd: "view.freezeTopRow" },
    { label: "Zoom +", icon: "ph:plus", cmd: "view.zoomIn" },
    { label: "Zoom −", icon: "ph:minus", cmd: "view.zoomOut" },
  ],
};

const TUCAN_TOOLS: Record<ToolTab, ToolAction[]> = {
  inicio: [
    { label: "Nueva diap.", icon: "ph:plus", cmd: "slide.new" },
    { label: "Duplicar", icon: "ph:copy", cmd: "slide.duplicate" },
    { label: "Negrita", icon: "ph:text-b", cmd: "format.bold" },
    { label: "Cursiva", icon: "ph:text-italic", cmd: "format.italic" },
    { label: "Subrayado", icon: "ph:text-underline", cmd: "format.underline" },
    { label: "Eliminar", icon: "ph:trash", cmd: "slide.delete" },
  ],
  insertar: [
    { label: "Texto", icon: "ph:text-t", cmd: "insert.textBox" },
    { label: "Forma", icon: "ph:shapes", cmd: "insert.shape" },
    { label: "Tabla", icon: "ph:table", cmd: "insert.table" },
  ],
  vista: [
    { label: "Presentar", icon: "ph:presentation", cmd: "show.start" },
    { label: "Zoom +", icon: "ph:plus", cmd: "view.zoomIn" },
    { label: "Zoom −", icon: "ph:minus", cmd: "view.zoomOut" },
  ],
};

const COLIBRI_TOOLS: Record<ToolTab, ToolAction[]> = {
  inicio: [
    { label: "+ KPI", icon: "ph:sparkle", cmd: "colibri:addVisual", params: { kind: "kpi" } },
    { label: "+ Columnas", icon: "ph:chart-bar", cmd: "colibri:addVisual", params: { kind: "column" } },
    { label: "+ Dona", icon: "ph:chart-donut", cmd: "colibri:addVisual", params: { kind: "donut" } },
    { label: "+ Tabla", icon: "ph:table", cmd: "colibri:addVisual", params: { kind: "table" } },
    { label: "+ Filtro", icon: "ph:funnel", cmd: "colibri:addVisual", params: { kind: "slicer" } },
    { label: "Importar CSV", icon: "ph:file-csv", cmd: "colibri:importCsv" },
  ],
  insertar: [
    { label: "Línea", icon: "ph:chart-line", cmd: "colibri:addVisual", params: { kind: "line" } },
    { label: "Barras", icon: "ph:chart-bar-horizontal", cmd: "colibri:addVisual", params: { kind: "bar" } },
    { label: "Dispersión", icon: "ph:chart-scatter", cmd: "colibri:addVisual", params: { kind: "scatter" } },
    { label: "Nota", icon: "ph:note", cmd: "colibri:addVisual", params: { kind: "textbox" } },
  ],
  vista: [
    { label: "Informe", icon: "ph:presentation-chart", cmd: "colibri:viewReport" },
    { label: "Tabla datos", icon: "ph:database", cmd: "colibri:viewData" },
    { label: "Modelo", icon: "ph:git-branch", cmd: "colibri:viewModel" },
    { label: "Filtros", icon: "ph:funnel-simple", cmd: "colibri:toggleFilters" },
  ],
};

const BOARD_TOOLS: Record<ToolTab, ToolAction[]> = {
  inicio: [
    { label: "Seleccionar", icon: "ph:cursor-click", cmd: "board:setTool", params: { tool: "select" } },
    { label: "Mano", icon: "ph:hand-palm", cmd: "board:setTool", params: { tool: "pan" } },
    { label: "Conectar", icon: "ph:git-branch", cmd: "board:setTool", params: { tool: "connect" } },
    { label: "Lápiz", icon: "ph:pencil-simple", cmd: "board:setTool", params: { tool: "pen" } },
    { label: "Resaltador", icon: "ph:highlighter", cmd: "board:setTool", params: { tool: "highlighter" } },
    { label: "Duplicar", icon: "ph:copy", cmd: "board:duplicate" },
    { label: "Eliminar", icon: "ph:trash", cmd: "board:delete" },
  ],
  insertar: [
    { label: "+ Nota", icon: "ph:note", cmd: "board:addNode", params: { kind: "note" } },
    { label: "+ Checklist", icon: "ph:check-circle", cmd: "board:addNode", params: { kind: "checklist" } },
    { label: "+ Tarea", icon: "ph:list-checks", cmd: "board:addNode", params: { kind: "task" } },
    { label: "+ Marco", icon: "ph:frame-corners", cmd: "board:addNode", params: { kind: "group" } },
    { label: "+ Texto", icon: "ph:text-t", cmd: "board:addNode", params: { kind: "text" } },
    { label: "+ KPI", icon: "ph:sparkle", cmd: "board:addNode", params: { kind: "metric" } },
    { label: "+ Caja", icon: "ph:shapes", cmd: "board:addNode", params: { kind: "shape", shapeKind: "rounded" } },
    { label: "+ Portal", icon: "ph:link", cmd: "board:addNode", params: { kind: "fileLink" } },
  ],
  vista: [
    { label: "Encuadrar", icon: "ph:arrows-out-line-horizontal", cmd: "board:zoomToFit" },
    { label: "Zoom +", icon: "ph:plus", cmd: "board:zoomIn" },
    { label: "Zoom −", icon: "ph:minus", cmd: "board:zoomOut" },
    { label: "Imán 20px", icon: "ph:magnet", cmd: "board:toggleSnap" },
    { label: "Limpiar tinta", icon: "ph:eraser", cmd: "board:clearStrokes" },
    { label: "Exportar PNG", icon: "ph:export", cmd: "board:exportPng" },
  ],
};

export function MobileAppBar() {
  const viewMode = useSuiteStore((s) => s.viewMode);
  const sessions = useSuiteStore((s) => s.sessions);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);
  const theme = useSuiteStore((s) => s.theme);
  const focusMode = useSuiteStore((s) => s.focusMode);
  const standaloneModule = useSuiteStore((s) => s.standaloneModule);

  const setViewMode = useSuiteStore((s) => s.setViewMode);
  const activateModuleChannel = useSuiteStore((s) => s.activateModuleChannel);
  const selectSession = useSuiteStore((s) => s.selectSession);
  const closeSession = useSuiteStore((s) => s.closeSession);
  const createSession = useSuiteStore((s) => s.createSession);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const setCommandPaletteOpen = useSuiteStore((s) => s.setCommandPaletteOpen);
  const toggleFocusMode = useSuiteStore((s) => s.toggleFocusMode);
  const toggleTheme = useSuiteStore((s) => s.toggleTheme);
  const openMcpDrawer = useSuiteStore((s) => s.openMcpDrawer);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);
  const setLicensesModalOpen = useSuiteStore((s) => s.setLicensesModalOpen);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolTab, setToolTab] = useState<ToolTab>("inicio");

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const isEditor = viewMode === "editor" && activeSession !== null;
  const activeMod: ModuleKind | "hub" = isEditor ? activeSession.module : "hub";
  const barBg = MOBILE_BAR_BG[activeMod];
  const barTitle = isEditor
    ? `${activeSession.title}${activeSession.dirty ? " •" : ""}`
    : "Estación Tyhco · CreativeCR";

  const isWasmModule =
    isEditor &&
    (activeSession.module === "yiguirro" ||
      activeSession.module === "hormiga" ||
      activeSession.module === "tucan");

  const runModuleCmd = async (cmd: string, params?: Record<string, unknown>) => {
    if (!activeSession) return;
    try {
      if (isWasmModule) {
        const bridge = getEmbeddedBridge(activeSession.id);
        if (bridge) {
          await bridge.runPageCommand(cmd, params ?? {});
        }
      } else if (activeSession.module === "colibri" && cmd.startsWith("colibri:")) {
        window.dispatchEvent(
          new CustomEvent("tyhco:colibri-action", {
            detail: {
              sessionId: activeSession.id,
              action: cmd.slice("colibri:".length),
              ...(params ?? {}),
            },
          }),
        );
      } else if (activeSession.module === "board" && cmd.startsWith("board:")) {
        window.dispatchEvent(
          new CustomEvent("tyhco:board-action", {
            detail: {
              sessionId: activeSession.id,
              action: cmd.slice("board:".length),
              ...(params ?? {}),
            },
          }),
        );
      } else if (activeSession.module === "board") {
        await boardApi.executeCommand(activeSession.id, cmd, params ?? {});
      }
    } catch {
      // ignore unsupported command on specific module
    }
  };

  const handleSave = () => {
    if (!activeSession) return;
    if (isWasmModule) {
      void runModuleCmd("file.save");
    } else {
      void saveActiveSession(false);
    }
  };

  const handleSearch = () => {
    if (isWasmModule) {
      void runModuleCmd("edit.find");
    } else if (activeSession?.module === "board") {
      void runModuleCmd("board:search");
    } else {
      setCommandPaletteOpen(true);
    }
  };

  const handleUndo = () => {
    if (!activeSession) return;
    if (activeSession.module === "board") {
      void runModuleCmd("board:undo");
    } else if (isWasmModule) {
      void runModuleCmd("edit.undo");
    }
  };

  const handleRedo = () => {
    if (!activeSession) return;
    if (activeSession.module === "board") {
      void runModuleCmd("board:redo");
    } else if (isWasmModule) {
      void runModuleCmd("edit.redo");
    }
  };

  const activeTools =
    activeSession?.module === "yiguirro"
      ? YIGUIRRO_TOOLS
      : activeSession?.module === "hormiga"
        ? HORMIGA_TOOLS
        : activeSession?.module === "tucan"
          ? TUCAN_TOOLS
          : activeSession?.module === "colibri"
            ? COLIBRI_TOOLS
            : activeSession?.module === "board"
              ? BOARD_TOOLS
              : null;

  const visibleModules = standaloneModule ? [standaloneModule] : MODULE_ORDER;

  return (
    <>
      <header
        className="ccr-mob-header"
        style={{ "--mob-bar-bg": barBg } as CSSProperties}
        aria-label="Barra superior móvil Tyhco"
      >
        <div className="ccr-mob-title-row">
          <span className="ccr-mob-doc-title">{barTitle}</span>
        </div>
        <div className="ccr-mob-actions-row">
          <button
            type="button"
            className="ccr-mob-icon-btn"
            onClick={() => {
              setToolsOpen(false);
              setDrawerOpen(true);
            }}
            aria-label="Menú de módulos y documentos"
            title="Menú"
          >
            <SuiteIcon icon="ph:list-bullets" size={20} />
          </button>

          <div className="ccr-mob-actions-right">
            {isEditor ? (
              <>
                <button
                  type="button"
                  className="ccr-mob-icon-btn"
                  data-active={toolsOpen || undefined}
                  onClick={() => setToolsOpen((v) => !v)}
                  aria-label="Herramientas y formato"
                  title="Herramientas y formato"
                >
                  <SuiteIcon icon="ph:text-aa" size={20} />
                </button>
                <button
                  type="button"
                  className="ccr-mob-icon-btn"
                  onClick={handleSearch}
                  aria-label="Buscar"
                  title="Buscar"
                >
                  <SuiteIcon icon="ph:magnifying-glass" size={19} />
                </button>
                <button
                  type="button"
                  className="ccr-mob-icon-btn"
                  onClick={handleSave}
                  aria-label="Guardar"
                  title="Guardar"
                >
                  <SuiteIcon icon="ph:floppy-disk" size={19} />
                </button>
                {isWasmModule || activeSession?.module === "board" ? (
                  <>
                    <button
                      type="button"
                      className="ccr-mob-icon-btn"
                      onClick={handleUndo}
                      aria-label="Deshacer"
                      title="Deshacer"
                    >
                      <SuiteIcon icon="ph:arrow-counter-clockwise" size={19} />
                    </button>
                    <button
                      type="button"
                      className="ccr-mob-icon-btn"
                      onClick={handleRedo}
                      aria-label="Rehacer"
                      title="Rehacer"
                    >
                      <SuiteIcon icon="ph:arrow-clockwise" size={19} />
                    </button>
                  </>
                ) : null}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="ccr-mob-icon-btn"
                  onClick={() => setCommandPaletteOpen(true)}
                  aria-label="Buscar en Tyhco"
                  title="Paleta Ctrl+K"
                >
                  <SuiteIcon icon="ph:magnifying-glass" size={19} />
                </button>
                <button
                  type="button"
                  className="ccr-mob-icon-btn"
                  onClick={() => void openFileDialog()}
                  aria-label="Abrir archivo"
                  title="Abrir archivo"
                >
                  <SuiteIcon icon="ph:folder-open" size={19} />
                </button>
                <button
                  type="button"
                  className="ccr-mob-icon-btn"
                  onClick={toggleTheme}
                  aria-label="Cambiar tema"
                  title="Tema Marfil / Nocturna"
                >
                  <SuiteIcon icon={theme === "ivory" ? "ph:moon-stars" : "ph:sun"} size={19} />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Slide-over Navigation Drawer (☰) */}
      {drawerOpen ? (
        <div
          className="ccr-mob-drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
          role="presentation"
        >
          <nav
            className="ccr-mob-drawer"
            aria-label="Navegación Tyhco"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="ccr-mob-drawer-head">
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <SuiteIcon icon="tyhco:workspace" size={24} />
                <strong>Tyhco</strong>
              </div>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => setDrawerOpen(false)}
                aria-label="Cerrar menú"
              >
                <SuiteIcon icon="ph:x" size={14} />
              </button>
            </div>

            <div className="ccr-mob-drawer-section">
              <div className="ccr-mobile-sheet-label">Módulos</div>
              {!standaloneModule ? (
                <button
                  type="button"
                  className="ccr-mob-nav-item"
                  data-active={viewMode === "hub" || undefined}
                  onClick={() => {
                    setViewMode("hub");
                    setDrawerOpen(false);
                  }}
                >
                  <SuiteIcon icon="tyhco:workspace" size={20} />
                  <span>Estación Central (Hub)</span>
                </button>
              ) : null}
              {visibleModules.map((mod) => {
                const meta = MODULES_META[mod];
                const isModActive = isEditor && activeSession?.module === mod;
                const count = sessions.filter((s) => s.module === mod).length;
                return (
                  <div key={mod} className="ccr-mob-nav-row">
                    <button
                      type="button"
                      className="ccr-mob-nav-item"
                      data-active={isModActive || undefined}
                      style={{ "--tab-accent": meta.accent } as CSSProperties}
                      onClick={() => {
                        void activateModuleChannel(mod);
                        setDrawerOpen(false);
                      }}
                    >
                      <SuiteIcon icon={meta.iconName} size={20} />
                      <span style={{ flex: 1, textAlign: "left" }}>{meta.name}</span>
                      {count > 0 ? <span className="ccr-mob-count">{count}</span> : null}
                    </button>
                    <button
                      type="button"
                      className="ccr-mob-nav-plus"
                      title={`Nuevo ${meta.name}`}
                      aria-label={`Nuevo ${meta.name}`}
                      onClick={() => {
                        void createSession(mod);
                        setDrawerOpen(false);
                      }}
                    >
                      <SuiteIcon icon="ph:plus" size={14} />
                    </button>
                  </div>
                );
              })}
            </div>

            {sessions.length > 0 ? (
              <div className="ccr-mob-drawer-section">
                <div className="ccr-mobile-sheet-label">Documentos abiertos ({sessions.length})</div>
                <div className="ccr-mobile-sheet-docs">
                  {sessions.map((s, idx) => {
                    const meta = MODULES_META[s.module];
                    const isActive = isEditor && s.id === activeSessionId;
                    return (
                      <div
                        key={s.id}
                        className="ccr-mobile-doc-pill"
                        data-active={isActive || undefined}
                        style={{ "--tab-accent": meta.accent } as CSSProperties}
                        onClick={() => {
                          void selectSession(s.id);
                          setDrawerOpen(false);
                        }}
                      >
                        <SuiteIcon icon={meta.iconName} size={16} />
                        <span className="ccr-mobile-doc-title">
                          {String(idx + 1).padStart(2, "0")} · {s.title}
                          {s.dirty ? " •" : ""}
                        </span>
                        <button
                          type="button"
                          className="ccr-mobile-doc-close"
                          aria-label={`Cerrar ${s.title}`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            void closeSession(s.id);
                          }}
                        >
                          <SuiteIcon icon="ph:x" size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="ccr-mob-drawer-section">
              <div className="ccr-mobile-sheet-label">Estación y archivo</div>
              <div className="ccr-mobile-sheet-grid">
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={() => {
                    setDrawerOpen(false);
                    void openFileDialog();
                  }}
                >
                  <SuiteIcon icon="ph:folder-open" size={17} />
                  <span>Abrir</span>
                </button>
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={() => {
                    setDrawerOpen(false);
                    setCommandPaletteOpen(true);
                  }}
                >
                  <SuiteIcon icon="ph:command" size={17} />
                  <span>Ctrl+K</span>
                </button>
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={() => {
                    setDrawerOpen(false);
                    toggleFocusMode();
                  }}
                >
                  <SuiteIcon icon="ph:corners-out" size={17} />
                  <span>{focusMode ? "Salir Foco" : "Foco"}</span>
                </button>
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={toggleTheme}
                >
                  <SuiteIcon icon={theme === "ivory" ? "ph:moon-stars" : "ph:sun"} size={17} />
                  <span>{theme === "ivory" ? "Nocturna" : "Marfil"}</span>
                </button>
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={() => {
                    setDrawerOpen(false);
                    openMcpDrawer("diagnostics");
                  }}
                >
                  <SuiteIcon icon="ph:heartbeat" size={17} />
                  <span>Versiones</span>
                </button>
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={() => {
                    setDrawerOpen(false);
                    toggleMcpDrawer();
                  }}
                >
                  <SuiteIcon icon="ph:terminal-window" size={17} />
                  <span>MCP</span>
                </button>
                {!standaloneModule ? (
                  <button
                    type="button"
                    className="ccr-mobile-action"
                    onClick={() => {
                      setDrawerOpen(false);
                      setViewMode("landing");
                    }}
                  >
                    <SuiteIcon icon="ph:globe" size={17} />
                    <span>Descargas</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ccr-mobile-action"
                  onClick={() => {
                    setDrawerOpen(false);
                    setLicensesModalOpen(true);
                  }}
                >
                  <SuiteIcon icon="ph:scales" size={17} />
                  <span>Licencias</span>
                </button>
              </div>
            </div>
          </nav>
        </div>
      ) : null}

      {/* Bottom Format & Tools Sheet (A✎) */}
      {toolsOpen && isEditor ? (
        <div
          className="ccr-mob-toolsheet"
          style={{ "--mob-bar-bg": barBg } as CSSProperties}
          role="region"
          aria-label="Herramientas rápidas móviles"
        >
          <div className="ccr-mob-toolsheet-head">
            {activeTools ? (
              <div className="ccr-mob-tooltabs" role="tablist">
                {(["inicio", "insertar", "vista"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={toolTab === t}
                    className="ccr-mob-tooltab"
                    data-active={toolTab === t || undefined}
                    onClick={() => setToolTab(t)}
                  >
                    {t === "inicio" ? "Inicio" : t === "insertar" ? "Insertar" : "Vista"}
                  </button>
                ))}
              </div>
            ) : (
              <strong style={{ fontSize: "13px" }}>
                Herramientas · {MODULES_META[activeSession.module].name}
              </strong>
            )}
            <button
              type="button"
              className="ccr-mob-toolclose"
              onClick={() => setToolsOpen(false)}
              aria-label="Cerrar herramientas"
            >
              <SuiteIcon icon="ph:x" size={15} />
            </button>
          </div>

          {activeTools ? (
            <div className="ccr-mob-toolgrid">
              {activeTools[toolTab].map((item) => (
                <button
                  key={`${toolTab}-${item.label}`}
                  type="button"
                  className="ccr-mob-toolbtn"
                  onClick={() => void runModuleCmd(item.cmd, item.params)}
                >
                  <SuiteIcon icon={item.icon} size={18} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="ccr-mob-toolgrid">
              <button type="button" className="ccr-mob-toolbtn" onClick={() => void saveActiveSession(false)}>
                <SuiteIcon icon="ph:floppy-disk" size={18} />
                <span>Guardar</span>
              </button>
              <button type="button" className="ccr-mob-toolbtn" onClick={() => void saveActiveSession(true)}>
                <SuiteIcon icon="ph:floppy-disk-back" size={18} />
                <span>Guardar como</span>
              </button>
              <button type="button" className="ccr-mob-toolbtn" onClick={() => void openFileDialog()}>
                <SuiteIcon icon="ph:folder-open" size={18} />
                <span>Abrir</span>
              </button>
              <button
                type="button"
                className="ccr-mob-toolbtn"
                onClick={() => {
                  setToolsOpen(false);
                  openMcpDrawer("diagnostics");
                }}
              >
                <SuiteIcon icon="ph:heartbeat" size={18} />
                <span>Versiones</span>
              </button>
              {activeSession.module === "board" ? (
                <button
                  type="button"
                  className="ccr-mob-toolbtn"
                  onClick={() =>
                    void runModuleCmd("board.addNode", {
                      title: "Nueva tarjeta",
                      body: "",
                      kind: "note",
                    })
                  }
                >
                  <SuiteIcon icon="ph:plus" size={18} />
                  <span>Tarjeta</span>
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
