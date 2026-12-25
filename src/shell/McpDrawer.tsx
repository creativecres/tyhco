import { useEffect, useState, type CSSProperties } from "react";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { useSuiteStore } from "../lib/store";
import { base64ToBytes, buildDraftKey, loadDraft } from "../lib/autosave";
import {
  clearVersionsForDoc,
  deleteVersion,
  getVersion,
  listVersions,
  markVersionNow,
  type DocVersion,
} from "../lib/versions";
import {
  boardApi,
  formatIpcError,
  getColibriProjectForSession,
  setColibriProjectForSession,
} from "../lib/ipc";
import { getEmbeddedBridge } from "../lib/embeddedRegistry";

function VersionHistoryPane({ sessionId }: { sessionId: string }) {
  const sessions = useSuiteStore((s) => s.sessions);
  const setSessionDirty = useSuiteStore((s) => s.setSessionDirty);
  const session = sessions.find((s) => s.id === sessionId) ?? null;
  const draftKey = session ? buildDraftKey(session.module, session.id, session.path) : "";
  const [versions, setVersions] = useState<DocVersion[]>([]);
  const [busy, setBusy] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string>("");

  const refresh = () => {
    if (draftKey) void listVersions(draftKey).then(setVersions);
  };

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  const handleMarkNow = async () => {
    if (!session) return;
    setBusy(true);
    try {
      let draft = await loadDraft(draftKey);
      if (!draft && session.module === "colibri") {
        const proj = getColibriProjectForSession(session.id);
        if (proj) {
          draft = {
            key: draftKey,
            sessionId: session.id,
            module: "colibri",
            title: session.title,
            path: session.path ?? null,
            updatedAt: new Date().toISOString(),
            content: JSON.stringify(proj),
            contentFormat: "text",
          };
        }
      }
      if (draft) {
        await markVersionNow(draft);
        refresh();
      } else {
        useSuiteStore.setState({
          statusMessage: "Sin borrador autoguardado todavía para versionar",
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (v: DocVersion) => {
    if (!session || busy) return;
    setBusy(true);
    try {
      const latest = await getVersion(v.id);
      if (!latest) return;
      if (session.module === "board") {
        const parsed = JSON.parse(latest.content) as Record<string, unknown>;
        await boardApi.executeCommand(session.id, "board.loadDocument", parsed);
      } else if (session.module === "colibri") {
        const parsed = JSON.parse(latest.content) as Record<string, unknown>;
        setColibriProjectForSession(session.id, parsed);
        window.dispatchEvent(
          new CustomEvent("tyhco:colibri-restore", {
            detail: { sessionId: session.id, project: parsed },
          }),
        );
      } else {
        const bridge = getEmbeddedBridge(session.id);
        if (!bridge) throw new Error("Motor no listo");
        const bytes =
          latest.contentFormat === "binary-base64"
            ? base64ToBytes(latest.content)
            : new TextEncoder().encode(latest.content);
        const ext =
          latest.contentFormat === "binary-base64"
            ? session.module === "yiguirro"
              ? "docx"
              : session.module === "hormiga"
                ? "xlsx"
                : "deckcraft"
            : "md";
        const name = `${latest.title.replace(/[\\/:*?"<>|]/g, "_") || "Versión"}.${ext}`;
        bridge.sendOpen(name, bytes);
      }
      setSessionDirty(session.id, true);
      useSuiteStore.setState({
        statusMessage: `Versión restaurada (${new Date(v.savedAt).toLocaleTimeString()})`,
      });
    } catch (err) {
      useSuiteStore.setState({ lastError: formatIpcError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async (v: DocVersion) => {
    if (previewId === v.id) {
      setPreviewId(null);
      return;
    }
    const latest = await getVersion(v.id);
    if (!latest) return;
    setPreviewId(v.id);
    setPreviewText(
      latest.contentFormat === "binary-base64"
        ? `(Contenido binario — ${latest.title})`
        : latest.content.slice(0, 600),
    );
  };

  return (
    <div className="ccr-inspector-section">
      <div className="ccr-section-label">
        Historial de versiones ({versions.length})
      </div>
      <div style={{ display: "flex", gap: "6px", marginBottom: "8px" }}>
        <button
          type="button"
          className="ccr-keycap"
          disabled={busy}
          onClick={() => void handleMarkNow()}
        >
          Marcar versión ahora
        </button>
        <button
          type="button"
          className="ccr-keycap"
          disabled={busy || versions.length === 0}
          onClick={() => void clearVersionsForDoc(draftKey).then(refresh)}
        >
          Limpiar historial
        </button>
      </div>
      {versions.length === 0 ? (
        <div style={{ color: "#8fa3bd", fontSize: "11px" }}>
          Las versiones se crean al autoguardar (cada 2 min con cambios) o con
          "Marcar versión".
        </div>
      ) : (
        <div className="ccr-version-list">
          {versions.map((v) => (
            <div key={v.id} className="ccr-version-item">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="ccr-version-time">
                  {new Date(v.savedAt).toLocaleString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: "2-digit",
                    month: "2-digit",
                  })}
                  {v.kind === "manual" ? " · marcada" : ""}
                </div>
                {previewId === v.id ? (
                  <pre className="ccr-version-preview">{previewText}</pre>
                ) : null}
              </div>
              <button
                type="button"
                className="ccr-keycap"
                title="Vista previa"
                onClick={() => void handlePreview(v)}
              >
                <SuiteIcon icon="ph:eye" size={13} />
              </button>
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                disabled={busy}
                title="Restaurar esta versión"
                onClick={() => void handleRestore(v)}
              >
                <SuiteIcon icon="ph:clock-counter-clockwise" size={13} />
              </button>
              <button
                type="button"
                className="ccr-keycap"
                title="Eliminar versión"
                onClick={() => void deleteVersion(v.id).then(refresh)}
              >
                <SuiteIcon icon="ph:trash" size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DiagnosticsPane() {
  const sessions = useSuiteStore((s) => s.sessions);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);
  const commandsBySession = useSuiteStore((s) => s.commandsBySession);
  const theme = useSuiteStore((s) => s.theme);
  const runtimeMode = useSuiteStore((s) => s.runtimeMode);

  const toggleTheme = useSuiteStore((s) => s.toggleTheme);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const setCommandPaletteOpen = useSuiteStore((s) => s.setCommandPaletteOpen);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const meta = activeSession ? MODULES_META[activeSession.module] : null;
  const commandCount = activeSession ? (commandsBySession[activeSession.id]?.length ?? 0) : 0;

  return (
    <div className="ccr-mcp-diag">
      {activeSession && meta ? (
        <>
          <div className="ccr-inspector-section">
            <div className="ccr-section-label">Canal Activo</div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
              <span className="ccr-icon-plate">
                <SuiteIcon icon={meta.iconName} size={24} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: "13px" }}>{activeSession.title}</div>
                <div className="ccr-kv-key">{meta.name} · {meta.formats}</div>
              </div>
            </div>
            <div className="ccr-kv-grid">
              <span className="ccr-kv-key">ESTADO</span>
              <span className="ccr-kv-val">
                {activeSession.dirty ? "MODIFICADO ●" : "SINCRONIZADO"}
              </span>
              <span className="ccr-kv-key">REVISIÓN</span>
              <span className="ccr-kv-val">REV #{activeSession.revision}</span>
              <span className="ccr-kv-key">HISTORIAL</span>
              <span className="ccr-kv-val">
                Undo {activeSession.canUndo ? "SI" : "NO"} / Redo{" "}
                {activeSession.canRedo ? "SI" : "NO"}
              </span>
              <span className="ccr-kv-key">COMANDOS</span>
              <span className="ccr-kv-val">{commandCount} registrados</span>
              <span className="ccr-kv-key">RUTA</span>
              <span className="ccr-kv-val">{activeSession.path ?? "(sin guardar en disco)"}</span>
            </div>
          </div>

          <div className="ccr-inspector-section">
            <div className="ccr-section-label">Controles de Canal</div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void saveActiveSession(false)}
              >
                Guardar archivo
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => void saveActiveSession(true)}
              >
                Guardar como…
              </button>
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                onClick={() => setCommandPaletteOpen(true)}
              >
                Explorar comandos del motor
              </button>
            </div>
          </div>

          <VersionHistoryPane sessionId={activeSession.id} />
        </>
      ) : (
        <div className="ccr-inspector-section">
          <div className="ccr-section-label">Estado de Estación</div>
          <div className="ccr-kv-grid">
            <span className="ccr-kv-key">RUNTIME</span>
            <span className="ccr-kv-val">{runtimeMode}</span>
            <span className="ccr-kv-key">CANALES</span>
            <span className="ccr-kv-val">{sessions.length} abiertos</span>
            <span className="ccr-kv-key">POLÍTICA</span>
            <span className="ccr-kv-val">Local-First (0 nube)</span>
          </div>
        </div>
      )}

      <div className="ccr-inspector-section">
        <div className="ccr-section-label">Calibración de Consola</div>
        <button type="button" className="ccr-keycap" style={{ width: "100%" }} onClick={toggleTheme}>
          <SuiteIcon icon={theme === "ivory" ? "ph:sun" : "ph:moon-stars"} size={14} />
          <span>Tema: {theme === "ivory" ? "Hardware Marfil" : "Consola Nocturna"}</span>
        </button>
      </div>
    </div>
  );
}

export function McpDrawer() {
  const mcpDrawerOpen = useSuiteStore((s) => s.mcpDrawerOpen);
  const mcpTab = useSuiteStore((s) => s.mcpTab);
  const mcpTools = useSuiteStore((s) => s.mcpTools);
  const mcpTelemetry = useSuiteStore((s) => s.mcpTelemetry);
  const lastMcpResponse = useSuiteStore((s) => s.lastMcpResponse);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);

  const refreshMcp = useSuiteStore((s) => s.refreshMcp);
  const dispatchMcp = useSuiteStore((s) => s.dispatchMcp);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);
  const setMcpTab = useSuiteStore((s) => s.setMcpTab);

  const [selectedTool, setSelectedTool] = useState<string>("workspace.list_sessions");
  const [argsText, setArgsText] = useState<string>("{}");
  const [parseError, setParseError] = useState<string | null>(null);

  if (!mcpDrawerOpen) {
    return null;
  }

  const handleSelectTool = (toolName: string) => {
    setSelectedTool(toolName);
    setParseError(null);
    if (toolName !== "workspace.list_sessions" && toolName !== "workspace.create_session" && activeSessionId) {
      setArgsText(JSON.stringify({ sessionId: activeSessionId }, null, 2));
    } else if (toolName === "workspace.create_session") {
      setArgsText(JSON.stringify({ module: "yiguirro", title: "Nota MCP" }, null, 2));
    } else {
      setArgsText("{}");
    }
  };

  const handleRun = async () => {
    setParseError(null);
    try {
      const parsed = JSON.parse(argsText || "{}") as Record<string, unknown>;
      await dispatchMcp(selectedTool, parsed);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "JSON inválido");
    }
  };

  return (
    <section className="ccr-mcp-drawer" aria-label="Consola MCP y Diagnóstico">
      <div className="ccr-mcp-tabs" role="tablist" aria-label="Secciones de la consola">
        <button
          type="button"
          role="tab"
          className="ccr-mcp-tab"
          data-active={mcpTab === "console"}
          aria-selected={mcpTab === "console"}
          onClick={() => setMcpTab("console")}
        >
          <SuiteIcon icon="ph:terminal-window" size={13} />
          <span>Consola MCP</span>
        </button>
        <button
          type="button"
          role="tab"
          className="ccr-mcp-tab"
          data-active={mcpTab === "diagnostics"}
          aria-selected={mcpTab === "diagnostics"}
          onClick={() => setMcpTab("diagnostics")}
        >
          <SuiteIcon icon="ph:heartbeat" size={13} />
          <span>Diagnóstico</span>
        </button>
        <div style={{ flex: 1 }} />
        <button type="button" className="ccr-telemetry-pill" onClick={() => void refreshMcp()}>
          <SuiteIcon icon="ph:arrows-clockwise" size={13} />
          <span>Actualizar</span>
        </button>
        <button type="button" className="ccr-telemetry-pill" onClick={toggleMcpDrawer}>
          <SuiteIcon icon="ph:x" size={13} />
          <span>Cerrar</span>
        </button>
      </div>

      {mcpTab === "diagnostics" ? (
        <DiagnosticsPane />
      ) : (
        <div className="ccr-mcp-console">
          <div className="ccr-mcp-pane">
            <div className="ccr-mcp-pane-head">
              <span>Telemetría MCP en vivo ({mcpTelemetry.length})</span>
            </div>
            <div className="ccr-mcp-scroll">
              {mcpTelemetry.length === 0 ? (
                <div style={{ color: "#d3dfec" }}>
                  Sin eventos JSON-RPC todavía. Usa el probador de la derecha o conecta un cliente MCP con{" "}
                  <code>creativecr-workspace --mcp</code>.
                </div>
              ) : (
                mcpTelemetry
                  .slice()
                  .reverse()
                  .map((evt) => (
                    <div key={evt.id} className="ccr-mcp-event">
                      <span
                        className={`ccr-led ${evt.ok ? "ccr-led--on" : "ccr-led--err"}`}
                        style={{ "--led-color": "#00E599" } as CSSProperties}
                      />
                      <span>{evt.method}</span>
                      <span>{evt.tool ?? "—"}</span>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {evt.summary}
                      </span>
                      <span style={{ textAlign: "right", color: "#d3dfec" }}>{evt.durationMs}ms</span>
                    </div>
                  ))
              )}
            </div>
          </div>

          <div className="ccr-mcp-pane">
            <div className="ccr-mcp-pane-head">
              <span>Consola JSON-RPC 2.0 (tools/call)</span>
              <span>{mcpTools.length} TOOLS</span>
            </div>
            <div className="ccr-mcp-scroll" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div className="ccr-mcp-controls">
                <select
                  className="ccr-terminal-input"
                  style={{ flex: 1 }}
                  value={selectedTool}
                  onChange={(e) => handleSelectTool(e.target.value)}
                >
                  {mcpTools.map((t) => (
                    <option key={t.name} value={t.name} style={{ background: "#14171F", color: "#E6F4EA" }}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <button type="button" className="ccr-terminal-btn" onClick={() => void handleRun()}>
                  <SuiteIcon icon="ph:play" size={13} />
                  <span>Ejecutar</span>
                </button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", flex: 1, minHeight: 0 }}>
                <textarea
                  className="ccr-terminal-input"
                  style={{ resize: "none", height: "100%" }}
                  value={argsText}
                  onChange={(e) => setArgsText(e.target.value)}
                  spellCheck={false}
                  aria-label="Argumentos JSON MCP"
                />
                <pre
                  className="ccr-terminal-input"
                  style={{ margin: 0, overflow: "auto", whiteSpace: "pre-wrap", height: "100%" }}
                >
                  {parseError
                    ? `JSON Error: ${parseError}`
                    : lastMcpResponse
                      ? JSON.stringify(lastMcpResponse, null, 2)
                      : "// Respuesta JSON-RPC aquí"}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
