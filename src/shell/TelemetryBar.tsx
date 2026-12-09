import type { CSSProperties } from "react";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { useSuiteStore } from "../lib/store";

export function TelemetryBar() {
  const runtimeMode = useSuiteStore((s) => s.runtimeMode);
  const statusMessage = useSuiteStore((s) => s.statusMessage);
  const sessions = useSuiteStore((s) => s.sessions);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);
  const mcpTelemetry = useSuiteStore((s) => s.mcpTelemetry);
  const theme = useSuiteStore((s) => s.theme);
  const busy = useSuiteStore((s) => s.busy);
  const autosaveEnabled = useSuiteStore((s) => s.autosaveEnabled);
  const autosaveStatus = useSuiteStore((s) => s.autosaveStatus);
  const lastAutosaveAt = useSuiteStore((s) => s.lastAutosaveAt);

  const setCommandPaletteOpen = useSuiteStore((s) => s.setCommandPaletteOpen);
  const setLicensesModalOpen = useSuiteStore((s) => s.setLicensesModalOpen);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);
  const setAutosaveEnabled = useSuiteStore((s) => s.setAutosaveEnabled);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const activeMeta = activeSession ? MODULES_META[activeSession.module] : null;
  const savedIso = activeSession ? lastAutosaveAt[activeSession.id] : undefined;
  const savedClock = savedIso
    ? new Date(savedIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;
  const autosaveLabel = !autosaveEnabled
    ? "Autoguardado: Pausa"
    : autosaveStatus === "saving"
      ? "Autoguardando…"
      : autosaveStatus === "error"
        ? "Autoguardado: Error"
        : savedClock
          ? `Autoguardado · ${savedClock}`
          : "Autoguardado: Activo";

  return (
    <footer className="ccr-telemetry-bar">
      <div className="ccr-telemetry-cluster ccr-telemetry-cluster--main">
        <span className="ccr-telemetry-status">
          <span
            className="ccr-led ccr-led--on"
            style={
              {
                "--led-color": busy ? "#FFB000" : activeMeta?.accent ?? "#00E599",
              } as CSSProperties
            }
          />
          <span className="ccr-telemetry-status-text">
            {busy ? "PROCESANDO…" : statusMessage}
          </span>
        </span>
        <span className="ccr-telemetry-secondary">
          MOD: {activeMeta ? activeMeta.name.toUpperCase() : "ESTACIÓN HUB"}
        </span>
        <span className="ccr-telemetry-secondary">CANALES: {sessions.length}</span>
      </div>

      <div className="ccr-telemetry-cluster">
        <button
          type="button"
          className="ccr-telemetry-pill ccr-telemetry-secondary"
          onClick={() => setAutosaveEnabled(!autosaveEnabled)}
          title="Alternar autoguardado continuo en almacenamiento local"
        >
          <SuiteIcon
            icon={autosaveEnabled ? "ph:cloud-check" : "ph:pause-circle"}
            size={12}
          />
          <span>{autosaveLabel}</span>
        </button>
        <button
          type="button"
          className="ccr-telemetry-pill ccr-telemetry-secondary"
          onClick={toggleMcpDrawer}
        >
          <SuiteIcon icon="ph:terminal-window" size={12} />
          <span>MCP EVT: {mcpTelemetry.length}</span>
        </button>
        <button
          type="button"
          className="ccr-telemetry-pill ccr-telemetry-secondary"
          onClick={() => setCommandPaletteOpen(true)}
        >
          <SuiteIcon icon="ph:command" size={12} />
          <span>CTRL+K</span>
        </button>
        <button
          type="button"
          className="ccr-telemetry-pill"
          onClick={() => setLicensesModalOpen(true)}
          title="Ver Licencias, Créditos y Agradecimientos"
        >
          <SuiteIcon icon="ph:scales" size={12} />
          <span>
            {runtimeMode === "tauri" ? "LOCAL" : "WEB"} ·{" "}
            {theme === "ivory" ? "MARFIL" : "NOCTURNA"} · creativecr.es
          </span>
        </button>
      </div>
    </footer>
  );
}
