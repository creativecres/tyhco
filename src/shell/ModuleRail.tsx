import type { CSSProperties } from "react";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { useSuiteStore } from "../lib/store";
import type { ModuleKind } from "../lib/types";
import { prefetchModuleWasm } from "../lib/wasmPrefetch";

const PRIMARY_MODULES: readonly ModuleKind[] = ["yiguirro", "hormiga"];
const LOWER_MODULES: readonly ModuleKind[] = ["tucan", "colibri", "board"];

export function ModuleRail() {
  const viewMode = useSuiteStore((s) => s.viewMode);
  const sessions = useSuiteStore((s) => s.sessions);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);
  const theme = useSuiteStore((s) => s.theme);
  const mcpDrawerOpen = useSuiteStore((s) => s.mcpDrawerOpen);
  const standaloneModule = useSuiteStore((s) => s.standaloneModule);

  const setViewMode = useSuiteStore((s) => s.setViewMode);
  const activateModuleChannel = useSuiteStore((s) => s.activateModuleChannel);
  const setLicensesModalOpen = useSuiteStore((s) => s.setLicensesModalOpen);
  const toggleTheme = useSuiteStore((s) => s.toggleTheme);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);
  const openMcpDrawer = useSuiteStore((s) => s.openMcpDrawer);
  const selectSession = useSuiteStore((s) => s.selectSession);
  const closeSession = useSuiteStore((s) => s.closeSession);
  const createSession = useSuiteStore((s) => s.createSession);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const setCommandPaletteOpen = useSuiteStore((s) => s.setCommandPaletteOpen);
  const focusMode = useSuiteStore((s) => s.focusMode);
  const toggleFocusMode = useSuiteStore((s) => s.toggleFocusMode);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const showDiagButton = viewMode === "hub" || !activeSession;
  const railModules = standaloneModule ? [standaloneModule] : [...PRIMARY_MODULES, ...LOWER_MODULES];
  const showFileButtons =
    viewMode === "editor" && (activeSession?.module === "board" || activeSession?.module === "colibri");

  return (
    <aside className="ccr-rail" aria-label="Selector de módulos">
      <div className="ccr-rail-group">
        {!standaloneModule ? (
          <>
            <button
              type="button"
              className="ccr-rail-btn"
              data-active={viewMode === "hub"}
              style={{ "--btn-accent": "#00A8FF" } as CSSProperties}
              onClick={() => setViewMode("hub")}
              title="Estación Central Tyhco — CreativeCR"
            >
              <span className="ccr-icon-plate">
                <SuiteIcon icon="tyhco:workspace" size={22} />
              </span>
              <span className="ccr-rail-btn-label">HUB</span>
            </button>

            <div className="ccr-rail-divider" />
          </>
        ) : null}

        {railModules.map((mod) => {
          const meta = MODULES_META[mod];
          const isModuleActive = viewMode === "editor" && activeSession?.module === mod;
          const moduleSessions = sessions
            .map((session, idx) => ({ session, idx }))
            .filter((entry) => entry.session.module === mod);
          const hasOpenChannel = moduleSessions.length > 0;
          const startsLowerGroup = !standaloneModule && mod === "tucan";

          return (
            <div key={mod} className="ccr-rail-module-slot" data-lower={startsLowerGroup}>
              {startsLowerGroup ? <div className="ccr-rail-divider" /> : null}
              <button
                type="button"
                className="ccr-rail-btn"
                data-active={isModuleActive}
                data-open={hasOpenChannel}
                style={{ "--btn-accent": meta.accent } as CSSProperties}
                onPointerEnter={() => prefetchModuleWasm(mod)}
                onFocus={() => prefetchModuleWasm(mod)}
                onClick={() => void activateModuleChannel(mod)}
                title={`${meta.name} (${meta.formats})`}
              >
                {!isModuleActive && hasOpenChannel ? (
                  <span
                    className="ccr-led ccr-led--on ccr-rail-led"
                    style={{ "--led-color": meta.accent } as CSSProperties}
                  />
                ) : null}
                <span className="ccr-icon-plate">
                  <SuiteIcon icon={meta.iconName} size={22} />
                </span>
                <span className="ccr-rail-btn-label">{meta.code}</span>
              </button>
              {hasOpenChannel ? (
                <div className="ccr-rail-docs" role="tablist" aria-label={`Documentos de ${meta.name}`}>
                  {moduleSessions.map(({ session, idx }) => {
                    const isActive = viewMode === "editor" && session.id === activeSessionId;
                    return (
                      <div
                        key={session.id}
                        role="tab"
                        aria-selected={isActive}
                        className="ccr-rail-doc"
                        data-active={isActive || undefined}
                        data-dirty={session.dirty || undefined}
                        style={{ "--tab-accent": meta.accent } as CSSProperties}
                        title={`${session.title}${session.dirty ? " (sin guardar)" : ""}`}
                        onClick={() => void selectSession(session.id)}
                      >
                        <span className="ccr-rail-doc-num">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <button
                          type="button"
                          className="ccr-rail-doc-close"
                          aria-label={`Cerrar ${session.title}`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            void closeSession(session.id);
                          }}
                        >
                          <SuiteIcon icon="ph:x" size={10} />
                        </button>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className="ccr-rail-doc ccr-rail-doc--new"
                    style={{ "--tab-accent": meta.accent } as CSSProperties}
                    title={`Nuevo documento de ${meta.name}`}
                    onClick={() => void createSession(mod)}
                  >
                    <SuiteIcon icon="ph:plus" size={10} />
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="ccr-rail-group">
        {showFileButtons ? (
          <>
            <button
              type="button"
              className="ccr-rail-utility"
              onClick={() => void openFileDialog()}
              title="Abrir documento (Ctrl+O)"
            >
              <SuiteIcon icon="ph:folder-open" size={15} />
              <span>ABR</span>
            </button>
            <button
              type="button"
              className="ccr-rail-utility"
              disabled={!activeSession}
              onClick={() => void saveActiveSession(false)}
              title="Guardar (Ctrl+S)"
            >
              <SuiteIcon icon="ph:floppy-disk" size={15} />
              <span>GRD</span>
            </button>
            <button
              type="button"
              className="ccr-rail-utility"
              disabled={!activeSession}
              onClick={() => void saveActiveSession(true)}
              title="Guardar como… (Ctrl+Shift+S)"
            >
              <SuiteIcon icon="ph:floppy-disk-back" size={15} />
              <span>GCOM</span>
            </button>
          </>
        ) : null}
        <button
          type="button"
          className="ccr-rail-utility"
          onClick={() => setCommandPaletteOpen(true)}
          title="Paleta de comandos (Ctrl+K)"
        >
          <SuiteIcon icon="ph:command" size={15} />
          <span>CMD</span>
        </button>
        <button
          type="button"
          className="ccr-rail-utility"
          data-active={focusMode}
          onClick={toggleFocusMode}
          title="Modo concentración (Ctrl+Shift+F)"
        >
          <SuiteIcon icon="ph:corners-out" size={15} />
          <span>FOCO</span>
        </button>
        {!standaloneModule ? (
          <button
            type="button"
            className="ccr-rail-utility"
            onClick={() => setViewMode("landing")}
            title="Ver Landing Page y Descargas de Tyhco"
          >
            <SuiteIcon icon="ph:globe" size={15} />
            <span>WEB</span>
          </button>
        ) : null}
        {showDiagButton ? (
          <button
            type="button"
            className="ccr-rail-utility"
            data-active={mcpDrawerOpen}
            onClick={() => openMcpDrawer("diagnostics")}
            title="Panel de diagnóstico (Ctrl+Shift+I)"
          >
            <SuiteIcon icon="ph:heartbeat" size={15} />
            <span>DIAG</span>
          </button>
        ) : null}
        <button
          type="button"
          className="ccr-rail-utility"
          data-active={mcpDrawerOpen}
          onClick={toggleMcpDrawer}
          title="Mostrar / ocultar Consola MCP (Ctrl+Shift+M)"
        >
          <SuiteIcon icon="ph:terminal-window" size={15} />
          <span>MCP</span>
        </button>
        <button
          type="button"
          className="ccr-rail-utility"
          data-active={theme === "nocturne"}
          onClick={toggleTheme}
          title="Alternar tema Marfil / Consola Nocturna"
        >
          <SuiteIcon icon={theme === "ivory" ? "ph:sun" : "ph:moon-stars"} size={15} />
          <span>{theme === "ivory" ? "MARF" : "NOCT"}</span>
        </button>
        <button
          type="button"
          className="ccr-rail-utility"
          data-active={viewMode === "licenses"}
          onClick={() => setLicensesModalOpen(true)}
          title="Licencias, Créditos y Agradecimientos"
        >
          <SuiteIcon icon="ph:scales" size={15} />
          <span>LIC</span>
        </button>
      </div>
    </aside>
  );
}
