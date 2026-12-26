import { getCurrentWebview } from "@tauri-apps/api/webview";
import { lazy, Suspense, useEffect, useState } from "react";
import { EditorStage } from "../editors/EditorStage";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { isTauriRuntime } from "../lib/ipc";
import { useSuiteStore } from "../lib/store";
import { MobileAppBar } from "./MobileAppBar";
import { ModuleRail } from "./ModuleRail";
import { TelemetryBar } from "./TelemetryBar";
import { WorkspaceHub } from "./WorkspaceHub";

const CommandPalette = lazy(() =>
  import("./CommandPalette").then((m) => ({ default: m.CommandPalette })),
);
const LandingView = lazy(() =>
  import("./LandingView").then((m) => ({ default: m.LandingView })),
);
const LicensesPage = lazy(() =>
  import("./LicensesPage").then((m) => ({ default: m.LicensesPage })),
);
const McpDrawer = lazy(() =>
  import("./McpDrawer").then((m) => ({ default: m.McpDrawer })),
);

export function AppShell() {
  const theme = useSuiteStore((s) => s.theme);
  const viewMode = useSuiteStore((s) => s.viewMode);
  const sessions = useSuiteStore((s) => s.sessions);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);
  const lastError = useSuiteStore((s) => s.lastError);
  const standaloneModule = useSuiteStore((s) => s.standaloneModule);

  const commandPaletteOpen = useSuiteStore((s) => s.commandPaletteOpen);
  const mcpDrawerOpen = useSuiteStore((s) => s.mcpDrawerOpen);
  const bootstrap = useSuiteStore((s) => s.bootstrap);
  const setCommandPaletteOpen = useSuiteStore((s) => s.setCommandPaletteOpen);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const openFilePath = useSuiteStore((s) => s.openFilePath);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);
  const openMcpDrawer = useSuiteStore((s) => s.openMcpDrawer);
  const clearError = useSuiteStore((s) => s.clearError);
  const focusMode = useSuiteStore((s) => s.focusMode);
  const toggleFocusMode = useSuiteStore((s) => s.toggleFocusMode);
  const [dragActive, setDragActive] = useState(false);
  const [chromePeek, setChromePeek] = useState(false);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        toggleFocusMode();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleFocusMode]);

  useEffect(() => {
    if (!focusMode) {
      setChromePeek(false);
      return;
    }
    const onMove = (event: MouseEvent) => {
      if (event.clientY <= 8) {
        setChromePeek(true);
      } else if (event.clientY > 140) {
        setChromePeek(false);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse") return;
      if (event.clientY <= 44) {
        setChromePeek(true);
      } else if (event.clientY > 140) {
        setChromePeek(false);
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [focusMode]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragActive(true);
        } else if (payload.type === "leave") {
          setDragActive(false);
        } else if (payload.type === "drop") {
          setDragActive(false);
          for (const path of payload.paths) {
            void openFilePath(path);
          }
        }
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlisten = fn;
        }
      });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [openFilePath]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && useSuiteStore.getState().licensesModalOpen) {
        ev.preventDefault();
        useSuiteStore.getState().setLicensesModalOpen(false);
        return;
      }
      const state = useSuiteStore.getState();
      const activeSess = state.sessions.find((s) => s.id === state.activeSessionId);
      const isBoardActive =
        state.viewMode === "editor" &&
        (activeSess?.module === "board" || activeSess?.module === "colibri");
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setCommandPaletteOpen(!state.commandPaletteOpen);
      } else if (mod && ev.key.toLowerCase() === "s" && isBoardActive) {
        ev.preventDefault();
        void saveActiveSession(ev.shiftKey);
      } else if (mod && ev.key.toLowerCase() === "o" && (state.viewMode === "hub" || isBoardActive)) {
        ev.preventDefault();
        void openFileDialog();
      } else if (mod && ev.shiftKey && ev.key.toLowerCase() === "m") {
        ev.preventDefault();
        toggleMcpDrawer();
      } else if (mod && ev.shiftKey && ev.key.toLowerCase() === "i") {
        ev.preventDefault();
        openMcpDrawer("diagnostics");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openFileDialog, saveActiveSession, setCommandPaletteOpen, openMcpDrawer, toggleMcpDrawer]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const activeModuleAttr =
    viewMode === "editor" && activeSession ? activeSession.module : "workspace";
  const showHub = viewMode !== "editor" || !activeSession;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.module = activeModuleAttr;
  }, [activeModuleAttr, theme]);

  useEffect(() => {
    const appLabel = standaloneModule ? MODULES_META[standaloneModule].name : "Tyhco · CreativeCR";
    const appTitle =
      viewMode === "licenses"
        ? `Licencias y Créditos — ${appLabel}`
        : viewMode === "landing"
          ? "Tyhco — Suite Ofimática Local-First y Online de CreativeCR"
          : viewMode === "editor" && activeSession
            ? `${activeSession.title} — ${appLabel}`
            : `${standaloneModule ? "Inicio" : "Workspace Hub"} — ${appLabel}`;
    document.title = appTitle;
  }, [activeSession, standaloneModule, viewMode]);

  if (viewMode === "licenses") {
    return (
      <div className="ccr-landing-shell" data-theme={theme} data-module="workspace">
        <Suspense fallback={null}>
          <LicensesPage />
        </Suspense>
        {commandPaletteOpen ? (
          <Suspense fallback={null}>
            <CommandPalette />
          </Suspense>
        ) : null}
        {lastError && (
          <div className="ccr-error-toast" role="alert">
            <span>{lastError}</span>
            <button type="button" className="ccr-keycap" onClick={clearError}>
              Cerrar
            </button>
          </div>
        )}
      </div>
    );
  }

  if (viewMode === "landing") {
    return (
      <div className="ccr-landing-shell" data-theme={theme} data-module="workspace">
        <Suspense fallback={null}>
          <LandingView />
        </Suspense>
        {commandPaletteOpen ? (
          <Suspense fallback={null}>
            <CommandPalette />
          </Suspense>
        ) : null}
        {lastError && (
          <div className="ccr-error-toast" role="alert">
            <span>{lastError}</span>
            <button type="button" className="ccr-keycap" onClick={clearError}>
              Cerrar
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="ccr-shell"
      data-theme={theme}
      data-module={activeModuleAttr}
      data-focus={focusMode || undefined}
      data-chrome-peek={chromePeek || undefined}
    >
      <MobileAppBar />
      <ModuleRail />

      <div className="ccr-main-column">
        {focusMode ? (
          <button
            type="button"
            className="ccr-focus-handle"
            onClick={() => toggleFocusMode()}
            title="Salir del modo concentración (Ctrl+Shift+F)"
            aria-label="Salir del modo concentración"
          >
            <SuiteIcon icon="ph:corners-in" size={12} />
          </button>
        ) : null}

        <div className="ccr-workspace-body">
          <main className="ccr-stage">
            {showHub ? <WorkspaceHub /> : null}
            <EditorStage
              sessions={sessions}
              activeSessionId={activeSessionId}
              visible={!showHub}
            />
          </main>
        </div>

        {mcpDrawerOpen ? (
          <Suspense fallback={null}>
            <McpDrawer />
          </Suspense>
        ) : null}
      </div>

      <TelemetryBar />
      {commandPaletteOpen ? (
        <Suspense fallback={null}>
          <CommandPalette />
        </Suspense>
      ) : null}

      {dragActive ? (
        <div className="ccr-drop-overlay" aria-live="polite">
          <div className="ccr-drop-card">
            <SuiteIcon icon="tyhco:workspace" size={28} />
            <div>
              <strong>SOLTAR ARCHIVO EN ESTACIÓN TYHCO · CREATIVECR</strong>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>
                Soporta .docx · .odt · .md · .xlsx · .ods · .csv · .pptx · .deckcraft · .ccrboard.json · .ccrbi.json
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {lastError ? (
        <div className="ccr-error-toast" role="alert">
          <span style={{ flex: 1 }}>{lastError}</span>
          <button type="button" className="ccr-telemetry-pill" onClick={clearError}>
            OK
          </button>
        </div>
      ) : null}
    </div>
  );
}
