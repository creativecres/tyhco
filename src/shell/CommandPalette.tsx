import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { searchDocuments, type DocSearchHit } from "../lib/searchDocs";
import { useSuiteStore } from "../lib/store";
import type { ModuleKind } from "../lib/types";

export function CommandPalette() {
  const open = useSuiteStore((s) => s.commandPaletteOpen);
  const setOpen = useSuiteStore((s) => s.setCommandPaletteOpen);
  const sessions = useSuiteStore((s) => s.sessions);
  const activeSessionId = useSuiteStore((s) => s.activeSessionId);
  const commandsBySession = useSuiteStore((s) => s.commandsBySession);
  const theme = useSuiteStore((s) => s.theme);
  const standaloneModule = useSuiteStore((s) => s.standaloneModule);

  const createSession = useSuiteStore((s) => s.createSession);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const selectSession = useSuiteStore((s) => s.selectSession);
  const setViewMode = useSuiteStore((s) => s.setViewMode);
  const setLicensesModalOpen = useSuiteStore((s) => s.setLicensesModalOpen);
  const toggleTheme = useSuiteStore((s) => s.toggleTheme);
  const openMcpDrawer = useSuiteStore((s) => s.openMcpDrawer);
  const toggleMcpDrawer = useSuiteStore((s) => s.toggleMcpDrawer);
  const draftNoticeEnabled = useSuiteStore((s) => s.draftNoticeEnabled);
  const setDraftNoticeEnabled = useSuiteStore((s) => s.setDraftNoticeEnabled);
  const runActiveCommand = useSuiteStore((s) => s.runActiveCommand);
  const openDraftDocument = useSuiteStore((s) => s.openDraftDocument);

  const [query, setQuery] = useState("");
  const [docHits, setDocHits] = useState<DocSearchHit[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setDocHits([]);
    }
  }, [open]);

  useEffect(() => {
    const needle = query.trim();
    if (needle.length < 3) {
      setDocHits([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchDocuments(needle).then((hits) => {
        if (!cancelled) setDocHits(hits);
      });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const engineCommands = activeSession ? (commandsBySession[activeSession.id] ?? []).slice(0, 80) : [];
  const paletteModules: ModuleKind[] = standaloneModule
    ? [standaloneModule]
    : ["yiguirro", "hormiga", "tucan", "colibri", "board"];

  const runAndClose = (fn: () => void | Promise<unknown>) => {
    setOpen(false);
    void fn();
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Consola de Comandos Tyhco — CreativeCR"
    >
      <Command.Input
        value={query}
        onValueChange={setQuery}
        placeholder="Escribe un comando, módulo, canal o texto de un documento…"
      />
      <Command.List>
        <Command.Empty>Sin comandos coincidentes en la estación.</Command.Empty>

        <Command.Group heading="Estación de Control">
          {!standaloneModule ? (
            <Command.Item onSelect={() => runAndClose(() => setViewMode("landing"))}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <SuiteIcon icon="ph:globe" size={15} />
                <span>Ir a Página de Inicio y Descargas (Landing)</span>
              </span>
              <span className="ccr-kbd">WEB</span>
            </Command.Item>
          ) : null}
          <Command.Item onSelect={() => runAndClose(() => setViewMode("hub"))}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SuiteIcon icon="ph:house-line" size={15} />
              <span>Ir a Estación Central (Hub)</span>
            </span>
            <span className="ccr-kbd">HUB</span>
          </Command.Item>
          {paletteModules.map((module) => {
            const meta = MODULES_META[module];
            return (
              <Command.Item key={module} onSelect={() => runAndClose(() => createSession(module))}>
                <span>Nuevo canal en {meta.name} ({meta.formats})</span>
                <span className="ccr-kbd">{meta.code}</span>
              </Command.Item>
            );
          })}
          <Command.Item onSelect={() => runAndClose(() => openFileDialog())}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SuiteIcon icon="ph:folder-open" size={15} />
              <span>Abrir archivo local…</span>
            </span>
            <span className="ccr-kbd">Ctrl+O</span>
          </Command.Item>
          {activeSession ? (
            <Command.Item onSelect={() => runAndClose(() => saveActiveSession(false))}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <SuiteIcon icon="ph:floppy-disk" size={15} />
                <span>Guardar canal activo ({activeSession.title})</span>
              </span>
              <span className="ccr-kbd">Ctrl+S</span>
            </Command.Item>
          ) : null}
          <Command.Item onSelect={() => runAndClose(() => toggleTheme())}>
            <span>
              Cambiar a tema {theme === "ivory" ? "Consola Nocturna" : "Hardware Marfil"}
            </span>
            <span className="ccr-kbd">TEMA</span>
          </Command.Item>
          <Command.Item
            onSelect={() => runAndClose(() => setDraftNoticeEnabled(!draftNoticeEnabled))}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SuiteIcon
                icon={draftNoticeEnabled ? "ph:bell-slash" : "ph:bell-ringing"}
                size={15}
              />
              <span>
                {draftNoticeEnabled
                  ? "Desactivar avisos de borrador autoguardado"
                  : "Activar avisos de borrador autoguardado"}
              </span>
            </span>
            <span className="ccr-kbd">{draftNoticeEnabled ? "ON" : "OFF"}</span>
          </Command.Item>
          <Command.Item onSelect={() => runAndClose(() => openMcpDrawer("diagnostics"))}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SuiteIcon icon="ph:heartbeat" size={15} />
              <span>Mostrar panel de Diagnóstico</span>
            </span>
            <span className="ccr-kbd">Ctrl+Shift+I</span>
          </Command.Item>
          {activeSession ? (
            <Command.Item onSelect={() => runAndClose(() => openMcpDrawer("diagnostics"))}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <SuiteIcon icon="ph:clock-counter-clockwise" size={15} />
                <span>Historial de versiones ({activeSession.title})</span>
              </span>
              <span className="ccr-kbd">HIST</span>
            </Command.Item>
          ) : null}
          <Command.Item onSelect={() => runAndClose(() => toggleMcpDrawer())}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SuiteIcon icon="ph:terminal-window" size={15} />
              <span>Mostrar / ocultar Consola de Telemetría MCP</span>
            </span>
            <span className="ccr-kbd">Ctrl+Shift+M</span>
          </Command.Item>
          <Command.Item onSelect={() => runAndClose(() => setLicensesModalOpen(true))}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <SuiteIcon icon="ph:scales" size={15} />
              <span>Ver Licencias, Créditos y Agradecimientos</span>
            </span>
            <span className="ccr-kbd">LIC</span>
          </Command.Item>
        </Command.Group>

        {docHits.length > 0 ? (
          <Command.Group heading="Documentos guardados">
            {docHits.map((hit) => (
              <Command.Item
                key={hit.draftKey}
                value={`${query.trim()} ${hit.title} ${hit.module} documento ${hit.draftKey}`}
                onSelect={() => runAndClose(() => openDraftDocument(hit.draftKey))}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <SuiteIcon icon={MODULES_META[hit.module].iconName} size={15} />
                  <span style={{ minWidth: 0 }}>
                    {hit.title}
                    {hit.snippet ? (
                      <span
                        style={{
                          display: "block",
                          fontFamily: "var(--font-mono)",
                          fontSize: "10.5px",
                          color: "var(--text-muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {hit.snippet}
                      </span>
                    ) : null}
                  </span>
                </span>
                <span className="ccr-kbd">{MODULES_META[hit.module].code}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}

        {sessions.length > 0 ? (
          <Command.Group heading="Canales Abiertos">
            {sessions.map((session) => (
              <Command.Item
                key={session.id}
                value={`canal ${session.title} ${session.module}`}
                onSelect={() => runAndClose(() => selectSession(session.id))}
              >
                <span>
                  {MODULES_META[session.module].name} · {session.title}
                </span>
                <span className="ccr-kbd">{MODULES_META[session.module].code}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}

        {engineCommands.length > 0 && activeSession ? (
          <Command.Group heading={`Comandos de ${MODULES_META[activeSession.module].name}`}>
            {engineCommands.map((cmd) => (
              <Command.Item
                key={cmd.id}
                value={`${cmd.id} ${cmd.label} ${cmd.category}`}
                onSelect={() => runAndClose(() => runActiveCommand(cmd.id, {}))}
              >
                <span>
                  {cmd.label}{" "}
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: "10.5px", color: "var(--text-muted)" }}>
                    ({cmd.id})
                  </span>
                </span>
                {cmd.shortcut ? <span className="ccr-kbd">{cmd.shortcut}</span> : null}
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
      </Command.List>
    </Command.Dialog>
  );
}
