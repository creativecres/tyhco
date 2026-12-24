import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  base64ToBytes,
  buildDraftKey,
  deleteDraft,
  findLatestDraftForModule,
  inspectResultToMarkdown,
  loadDraft,
  saveDraft,
  type AutosaveDraft,
} from "../../lib/autosave";
import { getEmbeddedBridge } from "../../lib/embeddedRegistry";
import { SuiteIcon } from "../../lib/icons";
import type { VoiceStatusDto } from "../../lib/ipc";
import type { SpellIssue } from "../../lib/spellcheck/symspell";
import { useSuiteStore } from "../../lib/store";
import type { SessionSummary } from "../../lib/types";
import {
  getVoiceCapabilities,
  YiguirroVoiceSession,
  type DictationLang,
  type VoiceState,
} from "../../lib/voice";
import { EmbeddedCraftHost } from "../EmbeddedCraftHost";
import {
  SHEET_FORMATS,
  applyPaperConfigToWordcraft,
  getPaperPreset,
  loadPaperConfig,
  savePaperConfig,
  type YiguirroPaperConfig,
} from "./paperPresets";
import { YiguirroStudioDrawer, type StudioTabId } from "./YiguirroStudioDrawer";

interface YiguirroEditorProps {
  session: SessionSummary;
}

export function YiguirroEditor({ session }: YiguirroEditorProps) {
  const autosaveEnabled = useSuiteStore((s) => s.autosaveEnabled);
  const autosaveStatus = useSuiteStore((s) => s.autosaveStatus);
  const lastAutosaveAt = useSuiteStore((s) => s.lastAutosaveAt);
  const setAutosaveEnabled = useSuiteStore((s) => s.setAutosaveEnabled);
  const setAutosaveState = useSuiteStore((s) => s.setAutosaveState);
  const draftNoticeEnabled = useSuiteStore((s) => s.draftNoticeEnabled);
  const setDraftNoticeEnabled = useSuiteStore((s) => s.setDraftNoticeEnabled);

  const [engineReady, setEngineReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTabId>("paper");

  // --- Paper & Appearance ---
  const [paperConfig, setPaperConfig] = useState<YiguirroPaperConfig>(() => loadPaperConfig());
  const paperConfigRef = useRef(paperConfig);
  paperConfigRef.current = paperConfig;

  // --- Autosave & Recovery ---
  const [recoverableDraft, setRecoverableDraft] = useState<AutosaveDraft | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const lastSavedContentRef = useRef<string>("");

  // --- Spellcheck ---
  const [spellIssues, setSpellIssues] = useState<SpellIssue[]>([]);

  // --- Voice Dictation ---
  const voiceRef = useRef<YiguirroVoiceSession | null>(null);
  if (!voiceRef.current) voiceRef.current = new YiguirroVoiceSession();
  const [voiceState, setVoiceState] = useState<VoiceState>("idle");
  const [voiceDetail, setVoiceDetail] = useState("");
  const [voiceInterim, setVoiceInterim] = useState("");
  const [voiceHistory, setVoiceHistory] = useState<string[]>([]);
  const [voiceLang, setVoiceLang] = useState<DictationLang>("es-CR");
  const [whisperModelId, setWhisperModelId] = useState("tiny");
  const [preferWhisper, setPreferWhisper] = useState(false);
  const [voiceCaps, setVoiceCaps] = useState<VoiceStatusDto | null>(null);

  const draftKey = useMemo(
    () => buildDraftKey("yiguirro", session.id, session.path),
    [session.id, session.path],
  );

  const runSilentAutosave = useCallback(
    async (force = false) => {
      if (!autosaveEnabled && !force) return;
      const bridge = getEmbeddedBridge(session.id);
      if (!bridge) return;

      setAutosaveState("saving");
      try {
        if (bridge.requestSilentSave) {
          const savedLossless = await bridge.requestSilentSave();
          if (savedLossless) {
            return;
          }
        }

        const doc = await bridge.docInspect();
        const { markdown, wordCount } = inspectResultToMarkdown(doc);
        if (!force && !markdown.trim() && !lastSavedContentRef.current) {
          setAutosaveState("idle");
          return;
        }
        if (!force && markdown === lastSavedContentRef.current) {
          setAutosaveState("saved", session.id, new Date().toISOString());
          return;
        }
        const nowIso = new Date().toISOString();
        await saveDraft({
          key: draftKey,
          sessionId: session.id,
          module: "yiguirro",
          title: session.title,
          path: session.path,
          updatedAt: nowIso,
          content: markdown,
          contentFormat: "markdown",
          wordCount,
          paperState: paperConfigRef.current,
        });
        lastSavedContentRef.current = markdown;
        setAutosaveState("saved", session.id, nowIso);
      } catch {
        setAutosaveState("error");
      }
    },
    [autosaveEnabled, draftKey, session.id, session.path, session.title, setAutosaveState],
  );

  const handleEngineReady = useCallback(
    (readySessionId: string) => {
      if (readySessionId !== session.id) return;
      setEngineReady(true);

      const bridge = getEmbeddedBridge(session.id);
      if (bridge) {
        // Keep native 100% zoom (instead of giant pageWidth) so single-threaded WASM vello_cpu
        // rasterizes ~4x fewer pixels per keystroke and typing stays responsive.
        if (paperConfigRef.current.presetId !== "editorial-white") {
          void applyPaperConfigToWordcraft(bridge, paperConfigRef.current, { syncInk: false }).catch(
            () => {},
          );
        }
      }

      void (async () => {
        const exact = await loadDraft(draftKey);
        if (exact && exact.content.trim()) {
          setRecoverableDraft(exact);
          return;
        }
        if (!session.path) {
          const latest = await findLatestDraftForModule("yiguirro", draftKey);
          if (latest && latest.content.trim()) {
            setRecoverableDraft(latest);
          }
        }
      })();
    },
    [draftKey, session.id, session.path],
  );

  const handleDirtyChange = useCallback(
    (changedSessionId: string, dirty: boolean) => {
      if (changedSessionId !== session.id) return;
      if (!autosaveEnabled) return;
      if (!dirty) return;

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        const scheduleIdle = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
        if (typeof scheduleIdle === "function") {
          scheduleIdle(() => {
            void runSilentAutosave(false);
          }, { timeout: 2500 });
        } else {
          void runSilentAutosave(false);
        }
      }, 10000);
    },
    [autosaveEnabled, runSilentAutosave, session.id],
  );

  // Periodic background safety autosave (45s) + tab visibility change
  useEffect(() => {
    if (!engineReady || !autosaveEnabled) return;

    const interval = window.setInterval(() => {
      const current = useSuiteStore
        .getState()
        .sessions.find((s) => s.id === session.id);
      if (current?.dirty) {
        void runSilentAutosave(false);
      }
    }, 45000);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        void runSilentAutosave(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [autosaveEnabled, engineReady, runSilentAutosave, session.id]);

  const handlePaperChange = useCallback(
    (next: YiguirroPaperConfig, opts?: { syncInk?: boolean }) => {
      setPaperConfig(next);
      savePaperConfig(next);
      const bridge = getEmbeddedBridge(session.id);
      if (bridge) {
        void applyPaperConfigToWordcraft(bridge, next, opts).catch(() => {});
      }
    },
    [session.id],
  );

  const handleRestoreDraft = async () => {
    if (!recoverableDraft) return;
    const bridge = getEmbeddedBridge(session.id);
    if (bridge) {
      const isBinary = recoverableDraft.contentFormat === "binary-base64";
      const bytes = isBinary
        ? base64ToBytes(recoverableDraft.content)
        : new TextEncoder().encode(recoverableDraft.content);
      const safeName = isBinary
        ? recoverableDraft.fileName ||
          `${recoverableDraft.title.replace(/[\\/:*?"<>|]/g, "_") || "Borrador"}.docx`
        : `${recoverableDraft.title.replace(/[\\/:*?"<>|]/g, "_") || "Borrador"}.md`;
      bridge.sendOpen(safeName, bytes);
      if (!isBinary) {
        lastSavedContentRef.current = recoverableDraft.content;
      }
      if (recoverableDraft.paperState) {
        const restoredPaper: YiguirroPaperConfig = {
          ...paperConfig,
          ...recoverableDraft.paperState,
        } as YiguirroPaperConfig;
        handlePaperChange(restoredPaper, { syncInk: true });
      }
      setAutosaveState("saved", session.id, recoverableDraft.updatedAt);
    }
    setRecoverableDraft(null);
  };

  const handleDiscardDraft = () => {
    if (recoverableDraft) {
      void deleteDraft(recoverableDraft.key);
    }
    setRecoverableDraft(null);
  };

  const refreshVoiceCaps = useCallback(async () => {
    const caps = await getVoiceCapabilities();
    setVoiceCaps(caps);
  }, []);

  useEffect(() => {
    return () => {
      voiceRef.current?.abort();
    };
  }, []);

  const handleToggleDictation = useCallback(() => {
    const sessionVoice = voiceRef.current;
    if (!sessionVoice) return;
    const resolveBridge = () => getEmbeddedBridge(session.id) ?? null;

    const callbacks = {
      onStateChange: (nextState: VoiceState, detail?: string) => {
        setVoiceState(nextState);
        if (detail !== undefined) setVoiceDetail(detail);
      },
      onInterimText: (text: string) => setVoiceInterim(text),
      onCommittedText: (text: string) =>
        setVoiceHistory((prev) => [...prev.slice(-19), text]),
    };

    if (sessionVoice.isActive()) {
      void sessionVoice.stop(voiceLang, whisperModelId, resolveBridge, callbacks);
    } else {
      void sessionVoice.start(voiceLang, resolveBridge, callbacks, preferWhisper);
    }
  }, [preferWhisper, session.id, voiceLang, whisperModelId]);

  const handleHostAction = useCallback(
    (action: string) => {
      if (action === "dictate") {
        setActiveTab("voice");
        setDrawerOpen(true);
        handleToggleDictation();
      } else if (action === "translate") {
        setActiveTab("translate");
        setDrawerOpen(true);
      }
    },
    [handleToggleDictation],
  );

  const toggleToolTab = (tab: StudioTabId) => {
    if (drawerOpen && activeTab === tab) {
      setDrawerOpen(false);
    } else {
      setActiveTab(tab);
      setDrawerOpen(true);
    }
  };

  const preset = getPaperPreset(paperConfig.presetId);
  const sheetSpec = SHEET_FORMATS.find((f) => f.id === paperConfig.sheetFormat) ?? SHEET_FORMATS[0];
  const textureUri = useMemo(() => preset.buildTextureUri(), [preset]);
  const textureOpacity = Math.max(0, Math.min(0.65, (paperConfig.textureIntensity / 100) * 0.52));
  const savedIso = lastAutosaveAt[session.id];
  const savedClock = savedIso
    ? new Date(savedIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="ccr-yig-shell">
      <div className="ccr-yig-studio-bar">
        <div className="ccr-yig-bar-group">
          <button
            type="button"
            className="ccr-yig-pill"
            data-status={autosaveStatus}
            onClick={() => setAutosaveEnabled(!autosaveEnabled)}
            title="Activar o pausar autoguardado local continuo"
          >
            <SuiteIcon
              icon={autosaveEnabled ? "ph:cloud-check" : "ph:pause-circle"}
              size={13}
            />
            <span>
              {!autosaveEnabled
                ? "Autoguardado: Pausa"
                : autosaveStatus === "saving"
                  ? "Guardando borrador…"
                  : savedClock
                    ? `Autoguardado · ${savedClock}`
                    : "Autoguardado activo"}
            </span>
          </button>
          <button
            type="button"
            className="ccr-yig-pill"
            onClick={() => void runSilentAutosave(true)}
            disabled={!engineReady}
            title="Guardar instantánea local ahora (sin descarga)"
          >
            <SuiteIcon icon="ph:floppy-disk-back" size={13} />
            <span>Respaldar</span>
          </button>
        </div>

        <div className="ccr-yig-bar-group">
          <button
            type="button"
            className="ccr-yig-pill"
            data-active={drawerOpen && activeTab === "paper"}
            onClick={() => toggleToolTab("paper")}
          >
            <SuiteIcon icon="ph:file-text" size={13} />
            <span>
              {preset.name} · {sheetSpec.name}
            </span>
          </button>

          <button
            type="button"
            className="ccr-yig-pill"
            data-active={drawerOpen && activeTab === "fonts"}
            onClick={() => toggleToolTab("fonts")}
          >
            <SuiteIcon icon="ph:text-aa" size={13} />
            <span>Fuentes</span>
          </button>

          <button
            type="button"
            className="ccr-yig-pill"
            data-active={drawerOpen && activeTab === "spell"}
            onClick={() => toggleToolTab("spell")}
          >
            <SuiteIcon icon="ph:text-a-underline" size={13} />
            <span>Ortografía</span>
            {spellIssues.length > 0 ? (
              <span className="ccr-yig-badge">{spellIssues.length}</span>
            ) : null}
          </button>

          <button
            type="button"
            className="ccr-yig-pill"
            data-active={drawerOpen && activeTab === "translate"}
            onClick={() => toggleToolTab("translate")}
          >
            <SuiteIcon icon="ph:translate" size={13} />
            <span>Traducir</span>
          </button>

          <button
            type="button"
            className="ccr-yig-pill"
            data-active={(drawerOpen && activeTab === "voice") || voiceState === "listening"}
            data-listening={voiceState === "listening"}
            onClick={() => toggleToolTab("voice")}
          >
            <SuiteIcon icon="ph:microphone" size={13} />
            <span>{voiceState === "listening" ? "Dictando en vivo…" : "Dictado"}</span>
          </button>
        </div>
      </div>

      {recoverableDraft && draftNoticeEnabled ? (
        <div className="ccr-yig-recovery-banner" role="status">
          <div className="ccr-yig-recovery-text">
            <SuiteIcon icon="ph:clock-counter-clockwise" size={15} />
            <span>
              Borrador autoguardado disponible: <strong>{recoverableDraft.title}</strong> (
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
              onClick={() => void handleRestoreDraft()}
            >
              Restaurar borrador
            </button>
            <button type="button" className="ccr-keycap" onClick={handleDiscardDraft}>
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

      <div className="ccr-yig-workspace">
        <div className="ccr-yig-canvas-host" data-sheet-format={paperConfig.sheetFormat}>
          <EmbeddedCraftHost
            session={session}
            appId="wordcraft"
            mountPath="/apps/yiguirro/index.html"
            moduleTitle="Yigüirro"
            extraQuery="&chrome=notitlebar"
            enableBuiltInAutosave={false}
            getExtraDraftMeta={() => ({ paperState: paperConfigRef.current })}
            onReady={handleEngineReady}
            onDirtyChange={handleDirtyChange}
            onHostAction={handleHostAction}
          />
          {paperConfig.textureIntensity > 0 ? (
            <div
              className="ccr-yiguirro-paper-overlay"
              aria-hidden="true"
              style={{
                backgroundImage: `url("${textureUri}")`,
                opacity: textureOpacity,
                mixBlendMode: preset.blendMode,
              }}
            />
          ) : null}
        </div>

        {drawerOpen ? (
          <YiguirroStudioDrawer
            sessionId={session.id}
            sessionTitle={session.title}
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            onClose={() => setDrawerOpen(false)}
            paperConfig={paperConfig}
            onChangePaperConfig={handlePaperChange}
            spellIssues={spellIssues}
            onSpellIssuesChange={setSpellIssues}
            voiceState={voiceState}
            voiceDetail={voiceDetail}
            voiceInterim={voiceInterim}
            voiceHistory={voiceHistory}
            voiceLang={voiceLang}
            onVoiceLangChange={setVoiceLang}
            whisperModelId={whisperModelId}
            onWhisperModelIdChange={setWhisperModelId}
            preferWhisper={preferWhisper}
            onPreferWhisperChange={setPreferWhisper}
            voiceCaps={voiceCaps}
            onRefreshVoiceCaps={refreshVoiceCaps}
            onToggleDictation={handleToggleDictation}
          />
        ) : null}
      </div>
    </div>
  );
}
