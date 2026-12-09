import { useEffect, useMemo, useState } from "react";
import { getEmbeddedBridge } from "../../lib/embeddedRegistry";
import {
  applyFontToYiguirro,
  loadSystemFontCatalog,
  TYHCO_OFL_FONTS,
  type CatalogFontEntry,
} from "../../lib/fontsCatalog";
import { SuiteIcon } from "../../lib/icons";
import { isTauriRuntime, type TranslatorStatusDto, type VoiceStatusDto } from "../../lib/ipc";
import {
  addToPersonalDictionary,
  checkDocumentSpelling,
  getPersonalDictionary,
  removeFromPersonalDictionary,
  type SpellIssue,
  type SpellLanguage,
} from "../../lib/spellcheck/symspell";
import {
  applyQuickTranslationToYiguirro,
  checkTranslatorHealth,
  extractQuickContext,
  loadTranslatorConfig,
  runQuickTranslation,
  saveTranslatorConfig,
  SUPPORTED_LANGUAGES,
  TRANSLATOR_PROVIDER_PRESETS,
  translateFullDocumentToNewTab,
  type FullDocProgress,
  type QuickTranslationContext,
  type TranslatorConfig,
  type TranslatorProvider,
} from "../../lib/translator";
import {
  DICTATION_LANGUAGES,
  installWhisperModel,
  type DictationLang,
  type VoiceState,
} from "../../lib/voice";
import {
  DEFAULT_PAPER_CONFIG,
  PAPER_PRESETS,
  SHEET_BORDERS,
  SHEET_FORMATS,
  getPaperPreset,
  type PaperPresetId,
  type SheetBorderId,
  type SheetFormatId,
  type YiguirroPaperConfig,
} from "./paperPresets";

export type StudioTabId = "paper" | "fonts" | "spell" | "translate" | "voice";

interface YiguirroStudioDrawerProps {
  sessionId: string;
  sessionTitle: string;
  activeTab: StudioTabId;
  onSelectTab: (tab: StudioTabId) => void;
  onClose: () => void;
  paperConfig: YiguirroPaperConfig;
  onChangePaperConfig: (next: YiguirroPaperConfig, opts?: { syncInk?: boolean }) => void;
  spellIssues: SpellIssue[];
  onSpellIssuesChange: (issues: SpellIssue[]) => void;
  voiceState: VoiceState;
  voiceDetail: string;
  voiceInterim: string;
  voiceHistory: string[];
  voiceLang: DictationLang;
  onVoiceLangChange: (lang: DictationLang) => void;
  whisperModelId: string;
  onWhisperModelIdChange: (id: string) => void;
  preferWhisper: boolean;
  onPreferWhisperChange: (val: boolean) => void;
  voiceCaps: VoiceStatusDto | null;
  onRefreshVoiceCaps: () => Promise<void>;
  onToggleDictation: () => void;
}

export function YiguirroStudioDrawer({
  sessionId,
  sessionTitle,
  activeTab,
  onSelectTab,
  onClose,
  paperConfig,
  onChangePaperConfig,
  spellIssues,
  onSpellIssuesChange,
  voiceState,
  voiceDetail,
  voiceInterim,
  voiceHistory,
  voiceLang,
  onVoiceLangChange,
  whisperModelId,
  onWhisperModelIdChange,
  preferWhisper,
  onPreferWhisperChange,
  voiceCaps,
  onRefreshVoiceCaps,
  onToggleDictation,
}: YiguirroStudioDrawerProps) {
  // --- Fonts state ---
  const [fontQuery, setFontQuery] = useState("");
  const [fontCategory, setFontCategory] = useState<"all" | "Sans" | "Serif" | "Mono">("all");
  const [systemFonts, setSystemFonts] = useState<CatalogFontEntry[]>([]);
  const [fontsLoading, setFontsLoading] = useState(false);
  const [activeFontFamily, setActiveFontFamily] = useState<string>("Plus Jakarta Sans");
  const [fontStatus, setFontStatus] = useState<string>("");

  // --- Spellcheck state ---
  const [spellLang, setSpellLang] = useState<SpellLanguage>("es+en");
  const [spellBusy, setSpellBusy] = useState(false);
  const [spellError, setSpellError] = useState<string>("");
  const [ignoredWords, setIgnoredWords] = useState<Set<string>>(() => new Set());
  const [personalWords, setPersonalWords] = useState<string[]>(() => getPersonalDictionary());
  const [showPersonalDict, setShowPersonalDict] = useState(false);

  // --- Translator state ---
  const [transConfig, setTransConfig] = useState<TranslatorConfig>(() => loadTranslatorConfig());
  const [transStatus, setTransStatus] = useState<TranslatorStatusDto | null>(null);
  const [transChecking, setTransChecking] = useState(false);
  const [quickCtx, setQuickCtx] = useState<QuickTranslationContext | null>(null);
  const [quickResult, setQuickResult] = useState("");
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickMsg, setQuickMsg] = useState("");
  const [fullProgress, setFullProgress] = useState<FullDocProgress | null>(null);
  const [fullBusy, setFullBusy] = useState(false);

  // --- Voice model download state ---
  const [downloadingModel, setDownloadingModel] = useState<string | null>(null);
  const [modelMsg, setModelMsg] = useState("");

  useEffect(() => {
    if (activeTab === "fonts" && systemFonts.length === 0 && !fontsLoading) {
      setFontsLoading(true);
      void loadSystemFontCatalog()
        .then(setSystemFonts)
        .catch(() => {})
        .finally(() => setFontsLoading(false));
    }
  }, [activeTab, fontsLoading, systemFonts.length]);

  useEffect(() => {
    if (activeTab === "translate" && !transStatus && !transChecking) {
      setTransChecking(true);
      void checkTranslatorHealth(transConfig)
        .then(setTransStatus)
        .catch(() => {})
        .finally(() => setTransChecking(false));
    }
  }, [activeTab, transChecking, transConfig, transStatus]);

  useEffect(() => {
    if (activeTab === "voice") {
      void onRefreshVoiceCaps();
    }
  }, [activeTab, onRefreshVoiceCaps]);

  const filteredTyhcoFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    return TYHCO_OFL_FONTS.filter((f) => {
      if (fontCategory !== "all" && f.category !== fontCategory) return false;
      if (!q) return true;
      return f.family.toLowerCase().includes(q) || f.category.toLowerCase().includes(q);
    });
  }, [fontCategory, fontQuery]);

  const filteredSystemFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    const list = q
      ? systemFonts.filter((f) => f.family.toLowerCase().includes(q))
      : systemFonts;
    return list.slice(0, 80);
  }, [fontQuery, systemFonts]);

  const handleApplyFont = async (font: CatalogFontEntry) => {
    const bridge = getEmbeddedBridge(sessionId);
    if (!bridge) {
      setFontStatus("Espera a que el motor de Yigüirro esté listo.");
      return;
    }
    setFontStatus(`Aplicando ${font.family}…`);
    try {
      const { embedded } = await applyFontToYiguirro(bridge, font);
      setActiveFontFamily(font.family);
      setFontStatus(
        embedded
          ? `${font.family} aplicada e incrustada en el documento.`
          : `${font.family} seleccionada para el formato activo.`,
      );
    } catch (err) {
      setFontStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const runSpellcheck = async () => {
    const bridge = getEmbeddedBridge(sessionId);
    if (!bridge) {
      setSpellError("Motor de Yigüirro aún inicializando.");
      return;
    }
    setSpellBusy(true);
    setSpellError("");
    try {
      const inspected = await bridge.docInspect();
      const found = await checkDocumentSpelling(inspected, spellLang, ignoredWords);
      onSpellIssuesChange(found);
    } catch (err) {
      setSpellError(err instanceof Error ? err.message : String(err));
    } finally {
      setSpellBusy(false);
    }
  };

  const handleSpellReplace = async (issue: SpellIssue, replacement: string) => {
    const bridge = getEmbeddedBridge(sessionId);
    if (!bridge) return;
    try {
      await bridge.runPageCommand("edit.replace", {
        text: issue.word,
        with: replacement,
      });
      onSpellIssuesChange(spellIssues.filter((i) => i.normalized !== issue.normalized));
    } catch {
      try {
        await bridge.runPageCommand("select.text", { text: issue.word });
        await bridge.runPageCommand("text.insert", { text: replacement });
        onSpellIssuesChange(spellIssues.filter((i) => i.normalized !== issue.normalized));
      } catch (err) {
        setSpellError(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleIgnoreIssue = (issue: SpellIssue) => {
    const next = new Set(ignoredWords);
    next.add(issue.normalized);
    setIgnoredWords(next);
    onSpellIssuesChange(spellIssues.filter((i) => i.normalized !== issue.normalized));
  };

  const handleAddPersonal = (issue: SpellIssue) => {
    const nextList = addToPersonalDictionary(issue.normalized);
    setPersonalWords(nextList);
    onSpellIssuesChange(spellIssues.filter((i) => i.normalized !== issue.normalized));
  };

  const updateTransConfig = (patch: Partial<TranslatorConfig>) => {
    const next = { ...transConfig, ...patch };
    setTransConfig(next);
    saveTranslatorConfig(next);
    setTransStatus(null);
  };

  const handleCheckTranslator = async () => {
    setTransChecking(true);
    try {
      const status = await checkTranslatorHealth(transConfig);
      setTransStatus(status);
    } finally {
      setTransChecking(false);
    }
  };

  const handleQuickTranslate = async () => {
    const bridge = getEmbeddedBridge(sessionId);
    if (!bridge) return;
    setQuickBusy(true);
    setQuickMsg("");
    try {
      const ctx = await extractQuickContext(bridge);
      setQuickCtx(ctx);
      if (ctx.mode === "empty" || !ctx.sourceText.trim()) {
        setQuickResult("");
        setQuickMsg("Coloca el cursor en un párrafo con texto o selecciona un fragmento.");
        return;
      }
      const out = await runQuickTranslation(transConfig, ctx.sourceText);
      setQuickResult(out);
    } catch (err) {
      setQuickMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setQuickBusy(false);
    }
  };

  const handleApplyQuick = async (action: "replace" | "insert-below") => {
    const bridge = getEmbeddedBridge(sessionId);
    if (!bridge || !quickCtx || !quickResult.trim()) return;
    try {
      await applyQuickTranslationToYiguirro(bridge, quickCtx, quickResult, action);
      setQuickMsg(action === "replace" ? "Texto reemplazado en Yigüirro." : "Traducción insertada debajo.");
    } catch (err) {
      setQuickMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFullTranslate = async () => {
    const bridge = getEmbeddedBridge(sessionId);
    if (!bridge) return;
    setFullBusy(true);
    setQuickMsg("");
    setFullProgress({ completed: 0, total: 1, percent: 0, label: "Leyendo estructura del documento…" });
    try {
      const res = await translateFullDocumentToNewTab(
        bridge,
        sessionTitle,
        transConfig,
        setFullProgress,
      );
      setQuickMsg(`Documento completo traducido en nueva pestaña: ${res.targetTitle}`);
    } catch (err) {
      setQuickMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setFullBusy(false);
    }
  };

  const currentPreset = getPaperPreset(paperConfig.presetId);
  const isExportColored =
    currentPreset.isDark ||
    (paperConfig.exportPaperColor && currentPreset.id !== "editorial-white");

  return (
    <aside className="ccr-yig-drawer" aria-label="Herramientas editoriales de Yigüirro">
      <div className="ccr-yig-drawer-head">
        <div className="ccr-yig-drawer-tabs" role="tablist">
          {(
            [
              { id: "paper", label: "Papel", icon: "ph:file-text" },
              { id: "fonts", label: "Fuentes", icon: "ph:text-aa" },
              { id: "spell", label: "Ortografía", icon: "ph:text-a-underline" },
              { id: "translate", label: "Traducir", icon: "ph:translate" },
              { id: "voice", label: "Dictar", icon: "ph:microphone" },
            ] as Array<{ id: StudioTabId; label: string; icon: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className="ccr-yig-drawer-tab"
              data-active={activeTab === t.id}
              onClick={() => onSelectTab(t.id)}
            >
              <SuiteIcon icon={t.icon} size={13} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ccr-yig-close-btn"
          onClick={onClose}
          title="Cerrar panel lateral"
          aria-label="Cerrar panel lateral"
        >
          <SuiteIcon icon="ph:x" size={14} />
        </button>
      </div>

      <div className="ccr-yig-drawer-body">
        {activeTab === "paper" ? (
          <div className="ccr-yig-section-stack">
            <div className="ccr-yig-section-header">
              <span>Tipos de papel y textura</span>
              <button
                type="button"
                className="ccr-yig-link-btn"
                onClick={() => onChangePaperConfig({ ...DEFAULT_PAPER_CONFIG }, { syncInk: true })}
              >
                Restaurar estándar
              </button>
            </div>

            <div className="ccr-yig-paper-grid">
              {PAPER_PRESETS.map((preset) => {
                const selected = paperConfig.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className="ccr-yig-paper-card"
                    data-active={selected}
                    onClick={() =>
                      onChangePaperConfig(
                        {
                          ...paperConfig,
                          presetId: preset.id as PaperPresetId,
                          textureIntensity: preset.defaultIntensity,
                        },
                        { syncInk: true },
                      )
                    }
                  >
                    <span
                      className="ccr-yig-paper-swatch"
                      style={{
                        backgroundColor: `#${preset.pageHex}`,
                        backgroundImage: `url("${preset.buildTextureUri()}")`,
                        color: `#${preset.inkHex}`,
                      }}
                    >
                      Aa
                    </span>
                    <span className="ccr-yig-paper-meta">
                      <strong>{preset.name}</strong>
                      <small>{preset.subtitle}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <label className="ccr-yig-field">
              <div className="ccr-yig-field-row">
                <span>Intensidad de textura SVG</span>
                <code>{paperConfig.textureIntensity}%</code>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={paperConfig.textureIntensity}
                onChange={(e) =>
                  onChangePaperConfig(
                    { ...paperConfig, textureIntensity: Number(e.target.value) },
                    { syncInk: false },
                  )
                }
              />
            </label>

            <div className="ccr-yig-field">
              <div className="ccr-yig-field-row">
                <span>Formato de hoja</span>
              </div>
              <div className="ccr-yig-segmented">
                {SHEET_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    data-active={paperConfig.sheetFormat === fmt.id}
                    onClick={() =>
                      onChangePaperConfig(
                        { ...paperConfig, sheetFormat: fmt.id as SheetFormatId },
                        { syncInk: false },
                      )
                    }
                  >
                    <strong>{fmt.name}</strong>
                    <small>{fmt.dimensionsLabel}</small>
                  </button>
                ))}
              </div>
            </div>

            <div className="ccr-yig-field">
              <div className="ccr-yig-field-row">
                <span>Estilo de borde de hoja</span>
              </div>
              <div className="ccr-yig-segmented">
                {SHEET_BORDERS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    data-active={paperConfig.borderStyle === b.id}
                    onClick={() =>
                      onChangePaperConfig(
                        { ...paperConfig, borderStyle: b.id as SheetBorderId },
                        { syncInk: false },
                      )
                    }
                    title={b.description}
                  >
                    <strong>{b.name}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="ccr-yig-callout">
              <div className="ccr-yig-callout-badge">
                <SuiteIcon icon={isExportColored ? "ph:export" : "ph:eye"} size={13} />
                <span>
                  {isExportColored
                    ? "Exportación con fondo de papel aplicado"
                    : "Solo vista visual en Yigüirro (exportación limpia en blanco)"}
                </span>
              </div>
              <label className="ccr-yig-check">
                <input
                  type="checkbox"
                  checked={paperConfig.exportPaperColor}
                  onChange={(e) =>
                    onChangePaperConfig(
                      { ...paperConfig, exportPaperColor: e.target.checked },
                      { syncInk: true },
                    )
                  }
                />
                <span>Incluir color de papel al exportar (.docx / .pdf)</span>
              </label>
              <label className="ccr-yig-check">
                <input
                  type="checkbox"
                  checked={paperConfig.autoInkContrast}
                  onChange={(e) =>
                    onChangePaperConfig(
                      { ...paperConfig, autoInkContrast: e.target.checked },
                      { syncInk: true },
                    )
                  }
                />
                <span>Ajustar contraste automático de tinta ({currentPreset.isDark ? "tinta clara" : "tinta oscura"})</span>
              </label>
            </div>
          </div>
        ) : null}

        {activeTab === "fonts" ? (
          <div className="ccr-yig-section-stack">
            <div className="ccr-yig-search-row">
              <SuiteIcon icon="ph:magnifying-glass" size={14} />
              <input
                type="search"
                placeholder="Buscar fuente TYHCO o del sistema…"
                value={fontQuery}
                onChange={(e) => setFontQuery(e.target.value)}
              />
              <button
                type="button"
                className="ccr-yig-icon-btn"
                title="Actualizar fuentes del sistema"
                onClick={() => {
                  setFontsLoading(true);
                  void loadSystemFontCatalog()
                    .then(setSystemFonts)
                    .finally(() => setFontsLoading(false));
                }}
              >
                <SuiteIcon icon="ph:arrows-clockwise" size={13} />
              </button>
            </div>

            <div className="ccr-yig-segmented" role="group" aria-label="Filtrar Google Fonts por categoría">
              {(
                [
                  ["all", "Todas"],
                  ["Sans", "Sans"],
                  ["Serif", "Serif"],
                  ["Mono", "Mono"],
                ] as const
              ).map(([catId, catLabel]) => (
                <button
                  key={catId}
                  type="button"
                  data-active={fontCategory === catId}
                  onClick={() => setFontCategory(catId)}
                >
                  <strong>{catLabel}</strong>
                </button>
              ))}
            </div>

            {fontStatus ? <div className="ccr-yig-status-note">{fontStatus}</div> : null}

            <div className="ccr-yig-section-header">
              <span>Google Fonts (SIL OFL 1.1 · Local) · {filteredTyhcoFonts.length}</span>
              <small>100 % offline</small>
            </div>
            <div className="ccr-yig-font-list">
              {filteredTyhcoFonts.map((font) => (
                <button
                  key={font.family}
                  type="button"
                  className="ccr-yig-font-item"
                  data-active={activeFontFamily === font.family}
                  onClick={() => void handleApplyFont(font)}
                >
                  <div className="ccr-yig-font-top">
                    <span className="ccr-yig-font-name">{font.family}</span>
                    <span className="ccr-yig-font-tag">{font.category}</span>
                  </div>
                  <div
                    className="ccr-yig-font-preview"
                    style={{ fontFamily: `"${font.family}", sans-serif` }}
                  >
                    Aa Bb · El yigüirro canta al alba 123
                  </div>
                </button>
              ))}
            </div>

            <div className="ccr-yig-section-header">
              <span>Fuentes del Sistema ({systemFonts.length})</span>
              <small>{isTauriRuntime() ? "fontdb nativo" : "Web Local"}</small>
            </div>
            {fontsLoading ? (
              <div className="ccr-yig-status-note">Explorando tipografías instaladas…</div>
            ) : filteredSystemFonts.length === 0 ? (
              <div className="ccr-yig-status-note">
                {isTauriRuntime()
                  ? "No hay coincidencias en fuentes del sistema."
                  : "En navegador web puedes usar las Fuentes TYHCO (OFL) arriba o autorizar acceso a fuentes locales en Chromium; en Escritorio Tauri se enumeran todas vía fontdb."}
              </div>
            ) : (
              <div className="ccr-yig-font-list">
                {filteredSystemFonts.map((font) => (
                  <button
                    key={font.family}
                    type="button"
                    className="ccr-yig-font-item"
                    data-active={activeFontFamily === font.family}
                    onClick={() => void handleApplyFont(font)}
                  >
                    <div className="ccr-yig-font-top">
                      <span className="ccr-yig-font-name">{font.family}</span>
                      <span className="ccr-yig-font-tag">OS</span>
                    </div>
                    <div
                      className="ccr-yig-font-preview"
                      style={{ fontFamily: `"${font.family}", sans-serif` }}
                    >
                      Aa Bb · Tipografía del sistema 123
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {activeTab === "spell" ? (
          <div className="ccr-yig-section-stack">
            <div className="ccr-yig-field">
              <div className="ccr-yig-field-row">
                <span>Idioma de revisión (SymSpell)</span>
              </div>
              <div className="ccr-yig-segmented">
                {(
                  [
                    { id: "es", label: "Español" },
                    { id: "en", label: "English" },
                    { id: "es+en", label: "ES + EN" },
                  ] as Array<{ id: SpellLanguage; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-active={spellLang === item.id}
                    onClick={() => setSpellLang(item.id)}
                  >
                    <strong>{item.label}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="ccr-yig-action-row">
              <button
                type="button"
                className="ccr-keycap ccr-keycap--accent"
                disabled={spellBusy}
                onClick={() => void runSpellcheck()}
              >
                <SuiteIcon icon="ph:magnifying-glass" size={14} />
                <span>{spellBusy ? "Analizando…" : "Revisar documento"}</span>
              </button>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() => setShowPersonalDict((v) => !v)}
              >
                <span>Diccionario ({personalWords.length})</span>
              </button>
            </div>

            {spellError ? <div className="ccr-yig-status-note ccr-yig-status-err">{spellError}</div> : null}

            {showPersonalDict ? (
              <div className="ccr-yig-callout">
                <div className="ccr-yig-section-header">
                  <span>Diccionario personal local</span>
                </div>
                {personalWords.length === 0 ? (
                  <small>No has agregado términos personales todavía.</small>
                ) : (
                  <div className="ccr-yig-chip-wrap">
                    {personalWords.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className="ccr-yig-chip"
                        title="Eliminar del diccionario personal"
                        onClick={() => setPersonalWords(removeFromPersonalDictionary(w))}
                      >
                        <span>{w}</span>
                        <SuiteIcon icon="ph:x" size={10} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}

            {spellIssues.length === 0 ? (
              <div className="ccr-yig-status-note">
                Pulsa “Revisar documento” para analizar el texto actual con diccionarios locales ES/EN sin frenar tu escritura.
              </div>
            ) : (
              <div className="ccr-yig-issue-list">
                {spellIssues.map((issue) => (
                  <div key={issue.normalized} className="ccr-yig-issue-card">
                    <div className="ccr-yig-issue-head">
                      <strong>{issue.word}</strong>
                      <small>{issue.occurrences}× · “…{issue.context}…”</small>
                    </div>
                    {issue.suggestions.length > 0 ? (
                      <div className="ccr-yig-chip-wrap">
                        {issue.suggestions.map((s) => (
                          <button
                            key={s.term}
                            type="button"
                            className="ccr-yig-chip ccr-yig-chip--suggest"
                            onClick={() => void handleSpellReplace(issue, s.term)}
                            title="Aplicar corrección en el documento"
                          >
                            {s.term}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <small style={{ color: "var(--text-muted)" }}>Sin sugerencias cercanas</small>
                    )}
                    <div className="ccr-yig-issue-actions">
                      <button
                        type="button"
                        className="ccr-yig-link-btn"
                        onClick={() => handleIgnoreIssue(issue)}
                      >
                        Ignorar
                      </button>
                      <button
                        type="button"
                        className="ccr-yig-link-btn"
                        onClick={() => handleAddPersonal(issue)}
                      >
                        + Diccionario
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {activeTab === "translate" ? (
          <div className="ccr-yig-section-stack">
            <div className="ccr-yig-callout">
              <div className="ccr-yig-section-header">
                <span>Motor local de traducción</span>
                <button
                  type="button"
                  className="ccr-yig-link-btn"
                  disabled={transChecking}
                  onClick={() => void handleCheckTranslator()}
                >
                  {transChecking ? "Comprobando…" : "Comprobar"}
                </button>
              </div>
              <div className="ccr-yig-engine-status" data-ok={Boolean(transStatus?.available)}>
                <span className="ccr-yig-dot" />
                <span>
                  {transStatus
                    ? transStatus.message
                    : "Comprobando servicio local (Argos / Opus-MT / MADLAD)…"}
                </span>
              </div>
            </div>

            <label className="ccr-yig-field">
              <span>Motor compatible</span>
              <select
                value={transConfig.provider}
                onChange={(e) => {
                  const prov = e.target.value as TranslatorProvider;
                  const preset = TRANSLATOR_PROVIDER_PRESETS.find((p) => p.id === prov);
                  updateTransConfig({
                    provider: prov,
                    endpoint: preset?.defaultEndpoint ?? transConfig.endpoint,
                  });
                }}
              >
                {TRANSLATOR_PROVIDER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            {transConfig.provider !== "argos-cli" ? (
              <label className="ccr-yig-field">
                <span>Endpoint local</span>
                <input
                  type="text"
                  value={transConfig.endpoint}
                  onChange={(e) => updateTransConfig({ endpoint: e.target.value })}
                />
              </label>
            ) : null}

            <div className="ccr-yig-lang-pair">
              <label className="ccr-yig-field">
                <span>Origen</span>
                <select
                  value={transConfig.sourceLang}
                  onChange={(e) => updateTransConfig({ sourceLang: e.target.value })}
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="ccr-yig-icon-btn"
                title="Intercambiar idiomas"
                onClick={() =>
                  updateTransConfig({
                    sourceLang: transConfig.targetLang,
                    targetLang: transConfig.sourceLang,
                  })
                }
              >
                <SuiteIcon icon="ph:arrows-left-right" size={14} />
              </button>
              <label className="ccr-yig-field">
                <span>Destino</span>
                <select
                  value={transConfig.targetLang}
                  onChange={(e) => updateTransConfig({ targetLang: e.target.value })}
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="ccr-yig-section-header">
              <span>Modo rápido (Selección o párrafo activo)</span>
            </div>
            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              disabled={quickBusy}
              onClick={() => void handleQuickTranslate()}
            >
              <SuiteIcon icon="ph:translate" size={14} />
              <span>{quickBusy ? "Traduciendo…" : "Traducir selección / párrafo"}</span>
            </button>

            {quickCtx && quickCtx.sourceText ? (
              <div className="ccr-yig-parallel">
                <div className="ccr-yig-parallel-box">
                  <small>{quickCtx.mode === "selection" ? "Selección" : "Párrafo activo"}</small>
                  <p>{quickCtx.sourceText}</p>
                </div>
                {quickResult ? (
                  <div className="ccr-yig-parallel-box">
                    <small>Traducción ({transConfig.targetLang.toUpperCase()})</small>
                    <textarea
                      rows={4}
                      value={quickResult}
                      onChange={(e) => setQuickResult(e.target.value)}
                    />
                    <div className="ccr-yig-action-row">
                      <button
                        type="button"
                        className="ccr-keycap"
                        onClick={() => void handleApplyQuick("replace")}
                      >
                        Reemplazar
                      </button>
                      <button
                        type="button"
                        className="ccr-keycap"
                        onClick={() => void handleApplyQuick("insert-below")}
                      >
                        Insertar debajo
                      </button>
                      <button
                        type="button"
                        className="ccr-keycap"
                        onClick={() => {
                          void navigator.clipboard?.writeText(quickResult);
                          setQuickMsg("Traducción copiada al portapapeles.");
                        }}
                      >
                        Copiar
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="ccr-yig-section-header" style={{ marginTop: 6 }}>
              <span>Modo documento completo</span>
            </div>
            <button
              type="button"
              className="ccr-keycap"
              disabled={fullBusy}
              onClick={() => void handleFullTranslate()}
            >
              <SuiteIcon icon="ph:files" size={14} />
              <span>
                {fullBusy
                  ? "Traduciendo documento…"
                  : `Crear copia "${sessionTitle} (${transConfig.sourceLang.toUpperCase()} → ${transConfig.targetLang.toUpperCase()})"`}
              </span>
            </button>
            {fullProgress ? (
              <div className="ccr-yig-progress">
                <div className="ccr-yig-progress-bar">
                  <div style={{ width: `${fullProgress.percent}%` }} />
                </div>
                <small>{fullProgress.label} ({fullProgress.percent}%)</small>
              </div>
            ) : null}
            {quickMsg ? <div className="ccr-yig-status-note">{quickMsg}</div> : null}
          </div>
        ) : null}

        {activeTab === "voice" ? (
          <div className="ccr-yig-section-stack">
            <label className="ccr-yig-field">
              <span>Idioma de dictado</span>
              <select
                value={voiceLang}
                onChange={(e) => onVoiceLangChange(e.target.value as DictationLang)}
                disabled={voiceState === "listening" || voiceState === "processing"}
              >
                {DICTATION_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="ccr-yig-voice-status" data-state={voiceState}>
              <span className="ccr-yig-voice-led" />
              <div>
                <strong>
                  {voiceState === "listening"
                    ? "Escuchando"
                    : voiceState === "processing"
                      ? "Procesando audio…"
                      : voiceState === "no-mic"
                        ? "Sin micrófono detectado"
                        : voiceState === "denied"
                          ? "Permiso de micrófono denegado"
                          : voiceState === "unsupported"
                            ? "SpeechRecognition no compatible"
                            : voiceState === "error"
                              ? "Aviso de dictado"
                              : "Listo para dictar"}
                </strong>
                <small>
                  {voiceDetail || "Escribe en vivo directamente en la hoja conforme vas hablando."}
                </small>
              </div>
            </div>

            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              disabled={voiceState === "processing"}
              onClick={onToggleDictation}
            >
              <SuiteIcon
                icon={voiceState === "listening" ? "ph:stop-circle" : "ph:microphone"}
                size={15}
              />
              <span>
                {voiceState === "listening" ? "Detener dictado" : "Iniciar dictado en vivo"}
              </span>
            </button>

            <div className="ccr-yig-status-note">
              Comandos de voz: di <strong>“nuevo párrafo”</strong>, <strong>“punto y aparte”</strong> o{" "}
              <strong>“salto de línea”</strong>.
            </div>

            {voiceInterim ? (
              <div className="ccr-yig-callout">
                <small>Escribiendo en la hoja:</small>
                <p style={{ margin: "4px 0 0", fontSize: 12 }}>{voiceInterim}</p>
              </div>
            ) : null}

            {isTauriRuntime() && voiceCaps ? (
              <div className="ccr-yig-callout">
                <div className="ccr-yig-section-header">
                  <span>Motor Escritorio (cpal + Whisper)</span>
                </div>
                <small>
                  Micrófono: {voiceCaps.hasMic ? voiceCaps.micName || "Activo" : "No detectado"}
                </small>
                <label className="ccr-yig-check">
                  <input
                    type="checkbox"
                    checked={preferWhisper}
                    onChange={(e) => onPreferWhisperChange(e.target.checked)}
                  />
                  <span>Usar captura local cpal + Whisper offline</span>
                </label>

                <div className="ccr-yig-model-list">
                  {voiceCaps.models.map((m) => (
                    <div key={m.id} className="ccr-yig-model-row">
                      <div>
                        <strong>{m.label}</strong>
                        <small>{m.installed ? "Instalado en TYHCO" : `Descarga bajo demanda (${m.sizeMb} MB)`}</small>
                      </div>
                      {m.installed ? (
                        <button
                          type="button"
                          className="ccr-keycap"
                          data-active={whisperModelId === m.id}
                          onClick={() => onWhisperModelIdChange(m.id)}
                        >
                          {whisperModelId === m.id ? "Activo" : "Usar"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ccr-keycap"
                          disabled={downloadingModel !== null}
                          onClick={() => {
                            setDownloadingModel(m.id);
                            setModelMsg(`Descargando modelo ${m.id} en el almacenamiento local…`);
                            void installWhisperModel(m.id)
                              .then(async () => {
                                setModelMsg(`Modelo ${m.id} descargado correctamente.`);
                                onWhisperModelIdChange(m.id);
                                await onRefreshVoiceCaps();
                              })
                              .catch((err) => {
                                setModelMsg(err instanceof Error ? err.message : String(err));
                              })
                              .finally(() => setDownloadingModel(null));
                          }}
                        >
                          {downloadingModel === m.id ? "Bajando…" : "Descargar"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {modelMsg ? <small style={{ display: "block", marginTop: 6 }}>{modelMsg}</small> : null}
              </div>
            ) : null}

            {voiceHistory.length > 0 ? (
              <div className="ccr-yig-section-stack">
                <div className="ccr-yig-section-header">
                  <span>Últimos fragmentos dictados</span>
                </div>
                <div className="ccr-yig-status-note">
                  {voiceHistory.slice(-4).map((line, i) => (
                    <div key={`${i}-${line.slice(0, 8)}`} style={{ marginBottom: 4 }}>
                      • {line}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
