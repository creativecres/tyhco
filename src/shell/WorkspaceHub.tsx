import type { CSSProperties } from "react";
import { useEffect } from "react";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { useSuiteStore } from "../lib/store";
import type { ModuleKind } from "../lib/types";
import { prefetchModuleWasm, scheduleIdleWasmWarmup } from "../lib/wasmPrefetch";

const MODULE_ORDER: readonly ModuleKind[] = ["yiguirro", "hormiga", "tucan", "colibri", "board"];

export function WorkspaceHub() {
  const runtimeMode = useSuiteStore((s) => s.runtimeMode);
  const recentFiles = useSuiteStore((s) => s.recentFiles);
  const sessions = useSuiteStore((s) => s.sessions);
  const mcpTools = useSuiteStore((s) => s.mcpTools);
  const standaloneModule = useSuiteStore((s) => s.standaloneModule);

  const createSession = useSuiteStore((s) => s.createSession);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const openFilePath = useSuiteStore((s) => s.openFilePath);
  const selectSession = useSuiteStore((s) => s.selectSession);
  const setCommandPaletteOpen = useSuiteStore((s) => s.setCommandPaletteOpen);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);

  useEffect(() => scheduleIdleWasmWarmup(), []);

  const visibleModules = standaloneModule ? [standaloneModule] : MODULE_ORDER;
  const standaloneMeta = standaloneModule ? MODULES_META[standaloneModule] : null;
  const visibleRecentFiles = standaloneModule
    ? recentFiles.filter((item) => item.module === standaloneModule)
    : recentFiles;

  return (
    <section className="ccr-hub" aria-label="Estación Central Tyhco — CreativeCR">
      <div className="ccr-hub-banner">
        <div className="ccr-tricolor-bar" aria-hidden="true">
          {standaloneMeta ? (
            <div style={{ background: standaloneMeta.accent }} />
          ) : (
            <>
              <div style={{ background: "#00A8FF" }} />
              <div style={{ background: "#00E599" }} />
              <div style={{ background: "#FFB000" }} />
              <div style={{ background: "#9D4EDD" }} />
              <div style={{ background: "#FF5A36" }} />
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "16px", paddingTop: "4px" }}>
          <span className="ccr-icon-plate ccr-icon-plate--lg">
            <SuiteIcon icon={standaloneMeta?.iconName ?? "tyhco:workspace"} size={44} />
          </span>
          <div>
            <h1 className="ccr-hub-title">{standaloneMeta?.name ?? "Tyhco"}</h1>
            <p className="ccr-hub-subtitle">
              {standaloneMeta
                ? `Programa independiente local-first · ${standaloneMeta.formats}`
                : "Suite ofimática local-first de CreativeCR.es · MIT / Apache-2.0"}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span className="ccr-badge">
            <span
              className="ccr-led ccr-led--on"
              style={{ "--led-color": runtimeMode === "tauri" ? "#00E599" : "#FFB000" } as CSSProperties}
            />
            {runtimeMode === "tauri"
              ? "MOTOR RUST · TAURI v2"
              : typeof window !== "undefined" && window.location.hostname === "localhost"
                ? "VISTA PREVIA WEB (1420)"
                : "TYHCO ONLINE · LOCAL-FIRST"}
          </span>
          <button type="button" className="ccr-keycap" onClick={() => void openFileDialog()}>
            <SuiteIcon icon="ph:folder-open" size={15} />
            <span>Abrir archivo local…</span>
          </button>
          <button
            type="button"
            className="ccr-keycap ccr-keycap--accent"
            onClick={() => setCommandPaletteOpen(true)}
          >
            <SuiteIcon icon="ph:command" size={15} />
            <span>Consola Ctrl+K</span>
          </button>
        </div>
      </div>

      <div className="ccr-module-grid">
        {visibleModules.map((mod) => {
          const meta = MODULES_META[mod];
          const openCount = sessions.filter((s) => s.module === mod).length;

          return (
            <article
              key={mod}
              className="ccr-module-card"
              style={{ "--card-accent": meta.accent } as CSSProperties}
            >
              <div>
                <div className="ccr-module-card-head">
                  <span className="ccr-icon-plate">
                    <SuiteIcon icon={meta.iconName} size={28} />
                  </span>
                  <div>
                    <h2 className="ccr-module-card-name">{meta.name}</h2>
                    <div className="ccr-module-card-engine">{meta.engine}</div>
                  </div>
                </div>
                <p className="ccr-module-card-desc" style={{ marginTop: "10px" }}>
                  {meta.description}
                </p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div className="ccr-module-meta">
                  <span className="ccr-module-formats">{meta.formats}</span>
                  <span className="ccr-module-status" data-open={openCount > 0}>
                    {openCount > 0 ? `${openCount} abierto${openCount > 1 ? "s" : ""}` : "Listo"}
                  </span>
                </div>
                <button
                  type="button"
                  className="ccr-keycap ccr-keycap--accent"
                  style={{ "--accent-active": meta.accent, justifyContent: "center" } as CSSProperties}
                  onPointerEnter={() => void prefetchModuleWasm(mod)}
                  onPointerDown={() => void prefetchModuleWasm(mod)}
                  onFocus={() => void prefetchModuleWasm(mod)}
                  onClick={() => void createSession(mod)}
                >
                  <SuiteIcon icon="ph:plus" size={14} />
                  <span>Nuevo {meta.name}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="ccr-hub-lower">
        <div className="ccr-console-card">
          <div className="ccr-panel-header">
            <span>Archivos recientes (Local-First)</span>
            <span>{visibleRecentFiles.length}</span>
          </div>
          <div className="ccr-recent-list">
            {visibleRecentFiles.length === 0 ? (
              <div style={{ padding: "14px 12px", fontSize: "12px", color: "var(--text-muted)" }}>
                Aún no hay archivos recientes registrados en este equipo. Crea un nuevo canal o abre un
                archivo `.docx`, `.xlsx`, `.pptx`, `.ccrboard.json` o `.ccrbi.json`.
              </div>
            ) : (
              visibleRecentFiles.slice(0, 8).map((item) => {
                const meta = MODULES_META[item.module];
                return (
                  <button
                    key={item.path}
                    type="button"
                    className="ccr-recent-row"
                    onClick={() => void openFilePath(item.path)}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                      <span
                        className="ccr-led ccr-led--on"
                        style={{ "--led-color": meta.accent } as CSSProperties}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: "12.5px", fontWeight: 600 }}>{item.title}</div>
                        <div
                          style={{
                            fontFamily: "var(--font-mono)",
                            fontSize: "10.5px",
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.path}
                        </div>
                      </div>
                    </div>
                    <span className="ccr-kbd">{meta.code}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="ccr-console-card">
          <div className="ccr-panel-header">
            <span>Puente MCP (Model Context Protocol)</span>
            <span>{mcpTools.length} HERRAMIENTAS</span>
          </div>
          <div style={{ padding: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
            <div style={{ fontSize: "12.5px", color: "var(--text-secondary)", lineHeight: 1.45 }}>
              Control programático directo por <code>--mcp</code> (stdio JSON-RPC 2.0) o mediante el
              monitor interactivo integrado en esta estación.
            </div>
            <div className="ccr-kv-grid">
              <span className="ccr-kv-key">PROTOCOLO</span>
              <span className="ccr-kv-val">MCP 2024-11-05 · JSON-RPC 2.0</span>
              <span className="ccr-kv-key">DOMINIOS</span>
              <span className="ccr-kv-val">
                {standaloneModule ? `workspace · ${standaloneModule}` : "workspace · yiguirro · hormiga · tucan · colibri · board"}
              </span>
              <span className="ccr-kv-key">CANALES</span>
              <span className="ccr-kv-val">{sessions.length} activos en memoria</span>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button type="button" className="ccr-keycap" onClick={toggleMcpDrawer}>
                <SuiteIcon icon="ph:terminal-window" size={14} />
                <span>Abrir Consola MCP</span>
              </button>
              {sessions[0] ? (
                <button
                  type="button"
                  className="ccr-keycap"
                  onClick={() => void selectSession(sessions[0].id)}
                >
                  Volver a {sessions[0].title}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
