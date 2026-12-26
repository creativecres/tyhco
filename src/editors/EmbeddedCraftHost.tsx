import { useCallback, useEffect, useRef, useState } from "react";
import {
  base64ToBytes,
  buildDraftKey,
  bytesToBase64,
  deleteDraft,
  findLatestDraftForModule,
  loadDraft,
  MAX_BINARY_DRAFT_BYTES,
  saveDraft,
  type AutosaveDraft,
  type PaperAutosaveSnapshot,
} from "../lib/autosave";
import {
  consumeInitialFileForSession,
  type EmbeddedAppId,
  type EmbeddedPageApi,
  registerEmbeddedBridge,
  unregisterEmbeddedBridge,
} from "../lib/embeddedRegistry";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import {
  formatIpcError,
  isTauriRuntime,
  pickSaveFilePath,
  readFileBytes,
  writeFileBytes,
} from "../lib/ipc";
import { useSuiteStore } from "../lib/store";
import { cancelWasmPrefetch } from "../lib/wasmPrefetch";
import type { CommandDescriptor, SessionSummary } from "../lib/types";

interface EmbeddedCraftHostProps {
  session: SessionSummary;
  appId: EmbeddedAppId;
  mountPath: string;
  moduleTitle: string;
  extraQuery?: string;
  enableBuiltInAutosave?: boolean;
  getExtraDraftMeta?: () => { paperState?: PaperAutosaveSnapshot };
  onReady?: (sessionId: string) => void;
  onDirtyChange?: (sessionId: string, dirty: boolean) => void;
  onHostAction?: (action: string) => void;
}

function downloadBlob(name: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function splitNameAndExt(fileName: string, fallbackExt: string): { stem: string; ext: string } {
  const idx = fileName.lastIndexOf(".");
  if (idx > 0 && idx < fileName.length - 1) {
    return {
      stem: fileName.slice(0, idx),
      ext: fileName.slice(idx + 1).toLowerCase(),
    };
  }
  return { stem: fileName || "documento", ext: fallbackExt };
}

function getPageApi(win: Window | null, appId: EmbeddedAppId): EmbeddedPageApi | null {
  if (!win) return null;
  try {
    const rec = win as unknown as Record<string, unknown>;
    const api = rec[appId];
    if (api && typeof api === "object") {
      return api as EmbeddedPageApi;
    }
  } catch {
    return null;
  }
  return null;
}

export function EmbeddedCraftHost({
  session,
  appId,
  mountPath,
  moduleTitle,
  extraQuery = "",
  enableBuiltInAutosave = true,
  getExtraDraftMeta,
  onReady,
  onDirtyChange,
  onHostAction,
}: EmbeddedCraftHostProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const builtInAutosaveRef = useRef(enableBuiltInAutosave);
  builtInAutosaveRef.current = enableBuiltInAutosave;
  const getExtraDraftMetaRef = useRef(getExtraDraftMeta);
  getExtraDraftMetaRef.current = getExtraDraftMeta;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const onHostActionRef = useRef(onHostAction);
  onHostActionRef.current = onHostAction;
  const openedInitialRef = useRef(false);
  const silentSaveRef = useRef<{ resolve: (ok: boolean) => void; timer: number } | null>(null);
  const autosaveDebounceRef = useRef<number | null>(null);

  const [ready, setReady] = useState(false);
  const [failedError, setFailedError] = useState<string | null>(null);
  const [forceWebgl, setForceWebgl] = useState(
    () => typeof navigator === "undefined" || !("gpu" in navigator),
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const [recoverableDraft, setRecoverableDraft] = useState<AutosaveDraft | null>(null);

  const setSessionDirty = useSuiteStore((s) => s.setSessionDirty);
  const applySavedSessionSummary = useSuiteStore((s) => s.applySavedSessionSummary);
  const autosaveEnabled = useSuiteStore((s) => s.autosaveEnabled);
  const draftNoticeEnabled = useSuiteStore((s) => s.draftNoticeEnabled);
  const setDraftNoticeEnabled = useSuiteStore((s) => s.setDraftNoticeEnabled);
  const theme = useSuiteStore((s) => s.theme);
  const initialThemeRef = useRef(theme);

  const triggerSilentBinarySave = useCallback(async (): Promise<boolean> => {
    if (!useSuiteStore.getState().autosaveEnabled) return false;
    if (silentSaveRef.current) return false;
    const api = getPageApi(iframeRef.current?.contentWindow ?? null, appId);
    if (!api || (!api.execute && !api.request)) return false;

    useSuiteStore.getState().setAutosaveState("saving");
    return new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => {
        if (silentSaveRef.current?.timer === timer) {
          silentSaveRef.current = null;
          resolve(false);
        }
      }, 4500);

      silentSaveRef.current = { resolve, timer };

      const call = api.execute
        ? api.execute("file.save", {})
        : api.request!("execute", { id: "file.save", params: {} });

      void Promise.resolve(call).catch(() => {
        if (silentSaveRef.current?.timer === timer) {
          window.clearTimeout(timer);
          silentSaveRef.current = null;
          useSuiteStore.getState().setAutosaveState("error");
          resolve(false);
        }
      });
    });
  }, [appId]);

  const triggerSilentSaveRef = useRef(triggerSilentBinarySave);
  triggerSilentSaveRef.current = triggerSilentBinarySave;

  const meta = MODULES_META[session.module];
  const initialThemeParam = initialThemeRef.current === "nocturne" ? "dark" : "light";
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const onChange = (ev: MediaQueryListEvent) => setIsMobileViewport(ev.matches);
    setIsMobileViewport(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const iframeSrc = `${mountPath}?host=parent&author=CreativeCR${extraQuery}${forceWebgl ? "&webgl" : ""}${isMobileViewport ? "&mobile=1" : ""}&theme=${initialThemeParam}&v=20261225-mob1&r=${reloadNonce}`;

  useEffect(() => {
    cancelWasmPrefetch(session.module);
    openedInitialRef.current = false;
  }, [session.id, session.module, forceWebgl, reloadNonce]);

  useEffect(() => {
    const postOpenToFrame = (win: Window, name: string, bytes: Uint8Array) => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      win.postMessage(
        { type: `${appId}:open`, name, bytes: copy.buffer },
        window.location.origin,
        [copy.buffer],
      );
    };

    const syncPageCommands = async (win: Window) => {
      const api = getPageApi(win, appId);
      if (!api?.commands) return;
      try {
        const raw = await api.commands();
        const arr = Array.isArray(raw)
          ? raw
          : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).commands)
            ? ((raw as Record<string, unknown>).commands as unknown[])
            : [];
        if (arr.length === 0) return;
        const mapped: CommandDescriptor[] = arr
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map((item) => ({
            id: String(item.id ?? ""),
            label: String(item.label ?? item.id ?? ""),
            category: String(item.location ?? item.menu ?? moduleTitle),
            shortcut: typeof item.shortcut === "string" && item.shortcut ? item.shortcut : null,
            mutates: Boolean(item.mutates ?? true),
          }))
          .filter((c) => c.id.length > 0);
        if (mapped.length > 0) {
          useSuiteStore.setState((state) => ({
            commandsBySession: {
              ...state.commandsBySession,
              [sessionRef.current.id]: mapped,
            },
          }));
        }
      } catch {
        // Keep backend command list if page API commands() is unavailable
      }
    };

    const onMessage = async (event: MessageEvent) => {
      const frameWin = iframeRef.current?.contentWindow;
      if (!frameWin || event.source !== frameWin) return;
      if (event.origin !== window.location.origin) return;
      const data = event.data as Record<string, unknown> | null;
      if (!data || typeof data !== "object" || typeof data.type !== "string") return;

      const cur = sessionRef.current;

      if (data.type === `${appId}:ready`) {
        setReady(true);
        setFailedError(null);

        registerEmbeddedBridge({
          sessionId: cur.id,
          appId,
          win: frameWin,
          sendOpen: (name, bytes) => postOpenToFrame(frameWin, name, bytes),
          runPageCommand: async (command, params) => {
            const api = getPageApi(frameWin, appId);
            if (!api) {
              throw new Error(`API de página window.${appId} aún no disponible`);
            }
            if (api.execute) {
              return api.execute(command, params ?? {});
            }
            if (api.request) {
              return api.request("execute", { id: command, params: params ?? {} });
            }
            throw new Error(`window.${appId}.execute no disponible`);
          },
          docInspect: async () => {
            const api = getPageApi(frameWin, appId);
            if (!api) {
              throw new Error(`API de página window.${appId} aún no disponible`);
            }
            if (api.docInspect) {
              return api.docInspect();
            }
            if (api.execute) {
              return api.execute("document.inspect", { text: true });
            }
            if (api.request) {
              return api.request("document.inspect", { text: true });
            }
            throw new Error(`window.${appId}.docInspect no disponible`);
          },
          uiInspect: async () => {
            const api = getPageApi(frameWin, appId);
            if (!api) {
              throw new Error(`API de página window.${appId} aún no disponible`);
            }
            if (api.uiInspect) {
              return api.uiInspect();
            }
            if (api.request) {
              return api.request("ui.inspect", {});
            }
            throw new Error(`window.${appId}.uiInspect no disponible`);
          },
          requestSilentSave: () => triggerSilentSaveRef.current(),
        });

        useSuiteStore.setState({
          statusMessage: `${moduleTitle} listo (motor completo WASM)`,
        });
        onReadyRef.current?.(cur.id);

        if (builtInAutosaveRef.current) {
          const dKey = buildDraftKey(cur.module, cur.id, cur.path);
          void (async () => {
            const exact = await loadDraft(dKey);
            if (exact && exact.content.trim()) {
              setRecoverableDraft(exact);
              return;
            }
            if (!cur.path) {
              const latest = await findLatestDraftForModule(cur.module, dKey);
              if (latest && latest.content.trim()) {
                setRecoverableDraft(latest);
              }
            }
          })();
        }

        void syncPageCommands(frameWin);

        if (!openedInitialRef.current) {
          openedInitialRef.current = true;
          const queued = consumeInitialFileForSession(cur.id);
          if (queued) {
            postOpenToFrame(frameWin, queued.name, queued.bytes);
          } else if (cur.path && isTauriRuntime()) {
            try {
              const bytes = await readFileBytes(cur.path);
              const fileName = cur.path.split(/[\\/]/).pop() || `${cur.title}.bin`;
              postOpenToFrame(frameWin, fileName, bytes);
            } catch (err) {
              useSuiteStore.setState({ lastError: formatIpcError(err) });
            }
          }
        }
        return;
      }

      if (data.type === `${appId}:dirty`) {
        const isDirty = Boolean(data.dirty);
        setSessionDirty(cur.id, isDirty);
        onDirtyChangeRef.current?.(cur.id, isDirty);
        if (builtInAutosaveRef.current && isDirty && useSuiteStore.getState().autosaveEnabled) {
          if (autosaveDebounceRef.current !== null) {
            window.clearTimeout(autosaveDebounceRef.current);
          }
          autosaveDebounceRef.current = window.setTimeout(() => {
            autosaveDebounceRef.current = null;
            const scheduleIdle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
            if (typeof scheduleIdle === "function") {
              scheduleIdle(() => {
                void triggerSilentSaveRef.current();
              }, { timeout: 2500 });
            } else {
              void triggerSilentSaveRef.current();
            }
          }, 10000);
        }
        return;
      }

      if (data.type === `${appId}:failed`) {
        setReady(false);
        setFailedError(String(data.error ?? "No se pudo inicializar el motor WebAssembly"));
        return;
      }

      if (data.type === `${appId}:hostAction`) {
        onHostActionRef.current?.(String(data.action ?? ""));
        return;
      }

      if (data.type === `${appId}:save`) {
        const rawBytes = data.bytes;
        const bytes =
          rawBytes instanceof Uint8Array
            ? rawBytes
            : rawBytes instanceof ArrayBuffer
              ? new Uint8Array(rawBytes)
              : Array.isArray(rawBytes)
                ? new Uint8Array(rawBytes)
                : null;
        if (!bytes) {
          if (silentSaveRef.current) {
            window.clearTimeout(silentSaveRef.current.timer);
            const res = silentSaveRef.current.resolve;
            silentSaveRef.current = null;
            res(false);
          }
          return;
        }

        const defaultExt =
          cur.module === "yiguirro" ? "docx" : cur.module === "hormiga" ? "xlsx" : "deckcraft";
        const fileName = typeof data.name === "string" && data.name ? data.name : `${cur.title}.${defaultExt}`;
        const saveAs = Boolean(data.saveAs);
        const isExport = Boolean(data.export);

        const pendingSilent = silentSaveRef.current;
        if (pendingSilent && !isExport) {
          window.clearTimeout(pendingSilent.timer);
          silentSaveRef.current = null;
          try {
            if (bytes.byteLength <= MAX_BINARY_DRAFT_BYTES) {
              const nowIso = new Date().toISOString();
              const extraMeta = getExtraDraftMetaRef.current?.() ?? {};
              await saveDraft({
                key: buildDraftKey(cur.module, cur.id, cur.path),
                sessionId: cur.id,
                module: cur.module,
                title: cur.title,
                path: cur.path,
                fileName,
                updatedAt: nowIso,
                content: bytesToBase64(bytes),
                contentFormat: "binary-base64",
                ...extraMeta,
              });
              if (isTauriRuntime() && cur.path) {
                const saved = await writeFileBytes(cur.id, cur.path, bytes);
                await applySavedSessionSummary(saved);
              }
              useSuiteStore.getState().setAutosaveState("saved", cur.id, nowIso);
              pendingSilent.resolve(true);
            } else {
              useSuiteStore.getState().setAutosaveState("error");
              pendingSilent.resolve(false);
            }
          } catch {
            useSuiteStore.getState().setAutosaveState("error");
            pendingSilent.resolve(false);
          }
          return;
        }

        if (!isTauriRuntime()) {
          downloadBlob(fileName, bytes);
          useSuiteStore.setState({ statusMessage: `Descargado: ${fileName}` });
          if (!isExport) {
            setSessionDirty(cur.id, false);
          }
          return;
        }

        try {
          if (!saveAs && !isExport && cur.path) {
            const saved = await writeFileBytes(cur.id, cur.path, bytes);
            await applySavedSessionSummary(saved);
            return;
          }
          const { stem, ext } = splitNameAndExt(fileName, defaultExt);
          const picked = await pickSaveFilePath(cur.module, stem, ext);
          if (!picked) return;
          const saved = await writeFileBytes(cur.id, picked, bytes);
          if (!isExport) {
            await applySavedSessionSummary(saved);
          } else {
            useSuiteStore.setState({ statusMessage: `Exportado: ${picked}` });
          }
        } catch (err) {
          useSuiteStore.setState({ lastError: formatIpcError(err) });
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      unregisterEmbeddedBridge(sessionRef.current.id);
    };
  }, [appId, applySavedSessionSummary, moduleTitle, setSessionDirty]);

  useEffect(() => {
    if (!ready) return;
    const api = getPageApi(iframeRef.current?.contentWindow ?? null, appId);
    if (!api) return;

    const isDark = theme === "nocturne";
    const [cmd, params]: [string, Record<string, unknown>] =
      appId === "wordcraft"
        ? ["ui.theme", { value: isDark ? "dark" : "light" }]
        : appId === "gridcraft"
          ? ["view.theme", { mode: isDark ? "dark" : "light" }]
          : ["view.dark", { on: isDark }];

    try {
      if (api.execute) {
        void api.execute(cmd, params).catch(() => {});
      } else if (api.request) {
        void api.request("execute", { id: cmd, params }).catch(() => {});
      }
    } catch {
      // Ignore if embedded frame is tearing down
    }
  }, [ready, theme, appId]);

  useEffect(() => {
    if (!enableBuiltInAutosave || !ready || !autosaveEnabled) return;

    const interval = window.setInterval(() => {
      const current = useSuiteStore
        .getState()
        .sessions.find((s) => s.id === session.id);
      if (current?.dirty) {
        void triggerSilentSaveRef.current();
      }
    }, 45000);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        const current = useSuiteStore
          .getState()
          .sessions.find((s) => s.id === session.id);
        if (current?.dirty) {
          void triggerSilentSaveRef.current();
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      if (autosaveDebounceRef.current !== null) {
        window.clearTimeout(autosaveDebounceRef.current);
        autosaveDebounceRef.current = null;
      }
    };
  }, [autosaveEnabled, enableBuiltInAutosave, ready, session.id]);

  const handleRestoreBuiltInDraft = () => {
    if (!recoverableDraft) return;
    const frameWin = iframeRef.current?.contentWindow;
    if (frameWin) {
      const bytes =
        recoverableDraft.contentFormat === "binary-base64"
          ? base64ToBytes(recoverableDraft.content)
          : new TextEncoder().encode(recoverableDraft.content);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const fallbackExt =
        session.module === "yiguirro"
          ? "docx"
          : session.module === "hormiga"
            ? "xlsx"
            : "deckcraft";
      const fileName =
        recoverableDraft.fileName ||
        `${recoverableDraft.title.replace(/[\\/:*?"<>|]/g, "_") || "Borrador"}.${fallbackExt}`;
      frameWin.postMessage(
        { type: `${appId}:open`, name: fileName, bytes: copy.buffer },
        window.location.origin,
        [copy.buffer],
      );
      useSuiteStore
        .getState()
        .setAutosaveState("saved", session.id, recoverableDraft.updatedAt);
    }
    setRecoverableDraft(null);
  };

  const handleDiscardBuiltInDraft = () => {
    if (recoverableDraft) {
      void deleteDraft(recoverableDraft.key);
    }
    setRecoverableDraft(null);
  };

  return (
    <div className="ccr-embedded-stage" style={{ display: "flex", flexDirection: "column" }}>
      {enableBuiltInAutosave && draftNoticeEnabled && recoverableDraft ? (
        <div className="ccr-yig-recovery-banner" role="status">
          <div className="ccr-yig-recovery-text">
            <SuiteIcon icon="ph:clock-counter-clockwise" size={15} />
            <span>
              Borrador autoguardado disponible ({moduleTitle}):{" "}
              <strong>{recoverableDraft.title}</strong> (
              {new Date(recoverableDraft.updatedAt).toLocaleString([], {
                hour: "2-digit",
                minute: "2-digit",
                day: "2-digit",
                month: "2-digit",
              })}
              )
            </span>
          </div>
          <div className="ccr-yig-bar-group">
            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              onClick={handleRestoreBuiltInDraft}
            >
              Restaurar borrador
            </button>
            <button type="button" className="ccr-keycap" onClick={handleDiscardBuiltInDraft}>
              Descartar
            </button>
            <button
              type="button"
              className="ccr-keycap"
              title="No volver a mostrar avisos de borrador (el autoguardado sigue activo). Se reactiva desde Ctrl+K."
              onClick={() => setDraftNoticeEnabled(false)}
            >
              <SuiteIcon icon="ph:bell-slash" size={13} />
              <span>No avisar</span>
            </button>
          </div>
        </div>
      ) : null}

      <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
        <iframe
          ref={iframeRef}
          src={iframeSrc}
          title={`${moduleTitle} — ${session.title}`}
          className="ccr-embedded-frame"
          allow="clipboard-read; clipboard-write"
        />
      </div>

      {failedError ? (
        <div className="ccr-embedded-fallback" role="alert">
          <div className="ccr-embedded-card" style={{ borderTopColor: meta.accent }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <span className="ccr-icon-plate">
                <SuiteIcon icon={meta.iconName} size={28} />
              </span>
              <div>
                <h3 style={{ margin: 0, fontSize: "15px" }}>
                  {moduleTitle} — Motor WebAssembly no listo
                </h3>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: "11px", color: "var(--text-muted)" }}>
                  {ready ? "Conectado" : "Sin inicializar"} · {meta.engine}
                </div>
              </div>
            </div>

            <pre className="ccr-embedded-err">{failedError}</pre>

            <div style={{ fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.5 }}>
              Asegúrate de haber compilado los binarios WASM oficiales ejecutando{" "}
              <code>.\scripts\build-wasm-apps.ps1</code> en la raíz de <code>office/</code>.
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                style={{ "--accent-active": meta.accent } as React.CSSProperties}
                onClick={() => {
                  setFailedError(null);
                  setForceWebgl(true);
                  setReloadNonce((n) => n + 1);
                }}
              >
                <SuiteIcon icon="ph:arrows-clockwise" size={14} />
                <span>Reintentar con WebGL2</span>
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => {
                  setFailedError(null);
                  setForceWebgl(false);
                  setReloadNonce((n) => n + 1);
                }}
              >
                <SuiteIcon icon="ph:arrows-clockwise" size={14} />
                <span>Reintentar WebGPU</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
