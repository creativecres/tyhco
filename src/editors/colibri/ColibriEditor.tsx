import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildDraftKey, getAutosaveEnabled, saveDraft } from "../../lib/autosave";
import { getEmbeddedBridge, waitForEmbeddedBridge } from "../../lib/embeddedRegistry";
import {
  exportCompatibilityCopy,
  type CompatibilityTable,
} from "../../lib/compatibilityExport";
import {
  extractFromJsonDocument,
  extractWorkspaceFile,
  WORKSPACE_OPEN_ACCEPT,
  type WorkspaceFileExtract,
} from "../../lib/fileImport";
import { SuiteIcon } from "../../lib/icons";
import {
  formatIpcError,
  getColibriProjectForSession,
  isTauriRuntime,
  pickOpenFilePath,
  readTextFileLocal,
  setColibriProjectForSession,
  touchColibriSession,
} from "../../lib/ipc";
import { useSuiteStore } from "../../lib/store";
import { SaveAsMenu } from "../../components/SaveAsMenu";
import type { SessionSummary } from "../../lib/types";
import { ColibriDataView } from "./ColibriDataView";
import { ColibriModelView } from "./ColibriModelView";
import { ColibriQueryView } from "./ColibriQueryView";
import { ColibriRightPanes } from "./ColibriRightPanes";
import { ColibriStartScreen } from "./ColibriStartScreen";
import { ColibriVisualCard } from "./ColibriVisualCard";
import { biTablesFromExtract } from "./colibriImport";
import { insertColibriSlides, prepareColibriSlides } from "./colibriTucan";
import {
  BI_THEMES,
  buildExecutiveMarkdown,
  createBlankColibriProject,
  createSampleColibriProject,
  evaluateRowExpression,
  loadColibriRecentProject,
  loadColibriRecents,
  parseCsvToTable,
  parseMatrixToTable,
  saveColibriRecent,
  uid,
} from "./colibriEngine";
import type {
  BiFilterRule,
  BiRelationship,
  BiTable,
  BiValueFormat,
  BiVisual,
  BiVisualKind,
  ColibriProject,
  ColibriRecentMeta,
  ColibriRibbonTab,
  ColibriViewMode,
  CrossFilterState,
} from "./colibriTypes";

interface ColibriEditorProps {
  session: SessionSummary;
}

const SAMPLE_PASTE_CSV = `Departamento,Mes,Ingresos,Gastos,Proyectos
Ingeniería,2026-06,2450000,1380000,9
Diseño,2026-06,1680000,910000,12
Analítica BI,2026-06,2980000,1420000,14
Operaciones,2026-06,1540000,890000,7`;

function createDefaultVisual(
  project: ColibriProject,
  kind: BiVisualKind,
  preferredTableId?: string,
): BiVisual {
  const table =
    project.tables.find((t) => t.id === preferredTableId) ?? project.tables[0] ?? null;
  const firstText =
    table?.columns.find((c) => c.type === "text")?.name ?? table?.columns[0]?.name;
  const firstNum =
    table?.columns.find((c) => c.type === "number")?.name ?? table?.columns[0]?.name;
  const measure = project.measures.find((m) => m.tableId === table?.id) ?? project.measures[0];

  const titles: Record<BiVisualKind, string> = {
    kpi: measure?.name ?? (firstNum ? `Total ${firstNum}` : "Indicador KPI"),
    column: firstText && firstNum ? `${firstNum} por ${firstText}` : "Gráfico de columnas",
    bar: firstText && firstNum ? `Ranking ${firstNum}` : "Gráfico de barras",
    line: "Tendencia lineal",
    area: "Serie de área",
    pie: "Distribución porcentual",
    donut: "Participación por segmento",
    funnel: "Embudo comparativo",
    scatter: "Análisis de dispersión",
    table: table ? `Tabla · ${table.name}` : "Tabla resumen",
    slicer: firstText ? `Filtro · ${firstText}` : "Segmentador",
    textbox: "Nota analítica",
    shape: "Indicador destacado",
  };

  return {
    id: uid("vis"),
    kind,
    title: titles[kind],
    tableId: table?.id ?? "",
    categoryCol: firstText,
    valueCol: firstNum,
    measureId: kind === "kpi" ? measure?.id : undefined,
    aggregation: "sum",
    format: measure?.format ?? "number",
    colSpan: kind === "kpi" ? 4 : kind === "slicer" ? 12 : 6,
    rowSpan: kind === "kpi" || kind === "slicer" || kind === "textbox" || kind === "shape" ? 1 : 2,
    smooth: true,
    showSparkline: kind === "kpi",
    showLabels: kind === "column" || kind === "bar" || kind === "donut" || kind === "funnel",
    textContent: kind === "textbox" ? "Observación clave del modelo local TYHCO:" : undefined,
  };
}

export function ColibriEditor({ session }: ColibriEditorProps) {
  const theme = useSuiteStore((s) => s.theme);
  const sessions = useSuiteStore((s) => s.sessions);
  const openFileDialog = useSuiteStore((s) => s.openFileDialog);
  const extractLocalFile = useSuiteStore((s) => s.extractLocalFile);
  const saveActiveSession = useSuiteStore((s) => s.saveActiveSession);
  const openMarkdownInYiguirro = useSuiteStore((s) => s.openMarkdownInYiguirro);
  const createSession = useSuiteStore((s) => s.createSession);
  const shellRef = useRef<HTMLDivElement>(null);
  const transferRef = useRef<AbortController | null>(null);
  const [sendingToTucan, setSendingToTucan] = useState(false);
  const [compact, setCompact] = useState(false);

  const [project, setProject] = useState<ColibriProject>(() => {
    const existing = getColibriProjectForSession(session.id) as ColibriProject | null;
    if (existing && Array.isArray(existing.tables) && Array.isArray(existing.pages)) {
      return existing;
    }
    const sample = createSampleColibriProject(session.title);
    setColibriProjectForSession(session.id, sample);
    return sample;
  });

  const [backstageOpen, setBackstageOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ColibriViewMode>("report");
  const [ribbonTab, setRibbonTab] = useState<ColibriRibbonTab>("inicio");
  const [activePageId, setActivePageId] = useState<string>(project.pages[0]?.id ?? "");
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(
    project.pages[0]?.visuals[0]?.id ?? null,
  );
  const [focusedVisualId, setFocusedVisualId] = useState<string | null>(null);
  const [crossFilter, setCrossFilter] = useState<CrossFilterState | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [dataTableId, setDataTableId] = useState<string>(project.tables[0]?.id ?? "");

  // Right panes visibility
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [vizOpen, setVizOpen] = useState(true);
  const [dataOpen, setDataOpen] = useState(true);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let wasCompact = false;
    const observer = new ResizeObserver(([entry]) => {
      // Hidden channels have zero width; don't discard panel choices on tab switches.
      if (!entry || entry.contentRect.width === 0) return;
      const next = entry.contentRect.width < 1100;
      setCompact(next);
      if (next && !wasCompact) {
        setFiltersOpen(false);
        setVizOpen(false);
        setDataOpen(false);
      }
      wasCompact = next;
    });
    observer.observe(shell);
    return () => observer.disconnect();
  }, [backstageOpen]);

  useEffect(() => () => transferRef.current?.abort(), []);

  const togglePane = (pane: "filters" | "viz" | "data") => {
    setFiltersOpen((open) => pane === "filters" ? !open : compact ? false : open);
    setVizOpen((open) => pane === "viz" ? !open : compact ? false : open);
    setDataOpen((open) => pane === "data" ? !open : compact ? false : open);
  };

  // Recents & Modals
  const [recents, setRecents] = useState<ColibriRecentMeta[]>(() => loadColibriRecents());
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importTableName, setImportTableName] = useState("Datos_Locales");
  const [importCsvText, setImportCsvText] = useState(SAMPLE_PASTE_CSV);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const [calcModal, setCalcModal] = useState<"measure" | "column" | null>(null);
  const [calcTableId, setCalcTableId] = useState(project.tables[0]?.id ?? "");
  const [calcName, setCalcName] = useState("MargenTotal");
  const [calcExpr, setCalcExpr] = useState("SUM(Ventas[IngresoCRC]) - SUM(Ventas[MetaCRC])");
  const [calcFormat, setCalcFormat] = useState<BiValueFormat>("currency");
  const [calcError, setCalcError] = useState<string | null>(null);

  const [noticeText, setNoticeText] = useState<string | null>(null);

  // Persist changes to store registry + local recents
  useEffect(() => {
    setColibriProjectForSession(session.id, project);
    saveColibriRecent(project, session.id);
    setRecents(loadColibriRecents());
  }, [project, session.id]);

  // Autosave draft & version snapshots for Colibrí BI (same pipeline as Yigüirro/Hormiga/Tucán/Tablero)
  useEffect(() => {
    if (!getAutosaveEnabled()) return;
    const draftKey = buildDraftKey("colibri", session.id, session.path);
    const timer = window.setTimeout(() => {
      void saveDraft({
        key: draftKey,
        sessionId: session.id,
        module: "colibri",
        title: project.title || session.title,
        path: session.path ?? null,
        updatedAt: new Date().toISOString(),
        content: JSON.stringify(project),
        contentFormat: "text",
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [project, session.id, session.path, session.title]);

  // Listen for version restores triggered from McpDrawer -> VersionHistoryPane
  useEffect(() => {
    const onRestore = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId: string; project: ColibriProject }>).detail;
      if (!detail || detail.sessionId !== session.id || !detail.project) return;
      const restored = detail.project;
      setProject(restored);
      setActivePageId(restored.pages[0]?.id ?? "");
      setSelectedVisualId(restored.pages[0]?.visuals[0]?.id ?? null);
      setDataTableId(restored.tables[0]?.id ?? "");
      setCrossFilter(null);
      setColibriProjectForSession(session.id, restored);
      touchColibriSession(session.id, true);
    };
    window.addEventListener("tyhco:colibri-restore", onRestore);
    return () => window.removeEventListener("tyhco:colibri-restore", onRestore);
  }, [session.id]);

  const mutateProject = useCallback(
    (updater: (prev: ColibriProject) => ColibriProject, markDirty = true) => {
      setProject((prev) => ({
        ...updater(prev),
        updatedAt: new Date().toISOString(),
      }));
      if (markDirty) {
        touchColibriSession(session.id, true);
      }
    },
    [session.id],
  );

  // MobileAppBar Aa tool sheet actions for Colibrí BI
  useEffect(() => {
    const onAction = (ev: Event) => {
      const detail = (ev as CustomEvent<{ sessionId: string; action: string; kind?: BiVisualKind }>).detail;
      if (!detail || detail.sessionId !== session.id) return;
      switch (detail.action) {
        case "addVisual":
          if (detail.kind) {
            const page = project.pages.find((p) => p.id === activePageId) ?? project.pages[0];
            if (page) {
              const vis = createDefaultVisual(project, detail.kind);
              mutateProject((prev) => ({
                ...prev,
                pages: prev.pages.map((p) =>
                  p.id === page.id ? { ...p, visuals: [...p.visuals, vis] } : p,
                ),
              }));
              setSelectedVisualId(vis.id);
              setViewMode("report");
            }
          }
          break;
        case "importCsv":
          setImportModalOpen(true);
          break;
        case "viewReport":
          setViewMode("report");
          break;
        case "viewData":
          setViewMode("data");
          break;
        case "viewModel":
          setViewMode("model");
          break;
        case "viewQuery":
          setViewMode("query");
          break;
        case "toggleFilters":
          setFiltersOpen((v) => !v);
          break;
        case "toggleData":
          setDataOpen((v) => !v);
          break;
      }
    };
    window.addEventListener("tyhco:colibri-action", onAction);
    return () => window.removeEventListener("tyhco:colibri-action", onAction);
  }, [activePageId, mutateProject, project, session.id]);

  const activePage = useMemo(
    () => project.pages.find((p) => p.id === activePageId) ?? project.pages[0] ?? null,
    [activePageId, project.pages],
  );

  const selectedVisual = useMemo(
    () => activePage?.visuals.find((v) => v.id === selectedVisualId) ?? null,
    [activePage, selectedVisualId],
  );

  const hormigaSessions = useMemo(
    () => sessions.filter((s) => s.module === "hormiga"),
    [sessions],
  );

  const notify = (msg: string) => {
    setNoticeText(msg);
    useSuiteStore.setState({ statusMessage: `Colibrí: ${msg}` });
  };

  // --- Visual & Page Actions ---
  const handleAddVisual = (kind: BiVisualKind) => {
    if (!activePage) return;
    const vis = createDefaultVisual(project, kind);
    mutateProject((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id ? { ...p, visuals: [...p.visuals, vis] } : p,
      ),
    }));
    setSelectedVisualId(vis.id);
    setViewMode("report");
  };

  const handleSelectOrInsertKind = (kind: BiVisualKind) => {
    if (selectedVisual && activePage) {
      mutateProject((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                visuals: p.visuals.map((v) =>
                  v.id === selectedVisual.id ? { ...v, kind } : v,
                ),
              }
            : p,
        ),
      }));
    } else {
      handleAddVisual(kind);
    }
  };

  const handleUpdateVisual = (visualId: string, patch: Partial<BiVisual>) => {
    if (!activePage) return;
    mutateProject((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id === activePage.id
          ? {
              ...p,
              visuals: p.visuals.map((v) => (v.id === visualId ? { ...v, ...patch } : v)),
            }
          : p,
      ),
    }));
  };

  const handleCrossFilter = useCallback((visual: BiVisual, categoryValue: string) => {
    if (!visual.categoryCol) return;
    setCrossFilter((prev) => {
      if (prev && prev.visualId === visual.id && prev.value === categoryValue) {
        return null;
      }
      return {
        visualId: visual.id,
        tableId: visual.tableId,
        column: visual.categoryCol!,
        value: categoryValue,
      };
    });
  }, []);

  const handleToggleSlicerValue = (visual: BiVisual, value: string | null) => {
    if (!activePage || !visual.categoryCol) return;
    mutateProject((prev) => {
      const existing = prev.filters.find(
        (f) => f.scope === "page" && f.pageId === activePage.id && f.visualId === visual.id,
      );
      if (value === null) {
        return {
          ...prev,
          filters: prev.filters.filter((f) => f.id !== existing?.id),
        };
      }
      if (!existing) {
        const rule: BiFilterRule = {
          id: uid("flt"),
          scope: "page",
          pageId: activePage.id,
          visualId: visual.id,
          tableId: visual.tableId,
          column: visual.categoryCol!,
          operator: "in",
          values: [value],
          enabled: true,
        };
        return { ...prev, filters: [...prev.filters, rule] };
      }
      const nextValues = existing.values.includes(value)
        ? existing.values.filter((v) => v !== value)
        : [...existing.values, value];
      if (nextValues.length === 0) {
        return { ...prev, filters: prev.filters.filter((f) => f.id !== existing.id) };
      }
      return {
        ...prev,
        filters: prev.filters.map((f) =>
          f.id === existing.id ? { ...f, values: nextValues, enabled: true } : f,
        ),
      };
    });
  };

  const handleAddPage = () => {
    const newPage = {
      id: uid("page"),
      name: `Página ${project.pages.length + 1}`,
      visuals: [],
    };
    mutateProject((prev) => ({ ...prev, pages: [...prev.pages, newPage] }));
    setActivePageId(newPage.id);
    setSelectedVisualId(null);
    setCrossFilter(null);
  };

  // --- Model Calculations ---
  const handleAddCalculatedColumn = (
    tableId: string,
    colName: string,
    expression: string,
  ): string | null => {
    const tbl = project.tables.find((t) => t.id === tableId);
    if (!tbl) return "Tabla no encontrada.";
    try {
      const computedRows = tbl.rows.map((r) => ({
        ...r,
        [colName]: evaluateRowExpression(expression, r),
      }));
      const firstVal = computedRows.find((r) => r[colName] !== null)?.[colName];
      const colType = typeof firstVal === "number" ? "number" : "text";
      mutateProject((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                columns: [
                  ...t.columns.filter((c) => c.name !== colName),
                  { name: colName, type: colType, calculatedExpr: expression },
                ],
                rows: computedRows,
              }
            : t,
        ),
      }));
      notify(`Columna '${colName}' calculada en ${tbl.name}.`);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  };

  const handleAddMeasure = (
    tableId: string,
    name: string,
    expression: string,
    format: BiValueFormat,
  ): string | null => {
    if (!name.trim() || !expression.trim()) return "Nombre y expresión son obligatorios.";
    mutateProject((prev) => ({
      ...prev,
      measures: [
        ...prev.measures,
        { id: uid("m"), name: name.trim(), tableId, expression: expression.trim(), format },
      ],
    }));
    notify(`Medida '${name.trim()}' añadida al modelo.`);
    return null;
  };

  // --- Importers ---
  const appendTablesAndSelect = (newTables: BiTable[]) => {
    if (newTables.length === 0) throw new Error("El archivo no produjo tablas de datos.");
    mutateProject((prev) => {
      const nextTables = [...prev.tables, ...newTables];
      const nextPages = prev.pages.map((p, idx) => {
        if (idx === 0 && p.visuals.length === 0 && prev.tables.length === 0) {
          const first = newTables[0];
          return {
            ...p,
            visuals: [
              createDefaultVisual({ ...prev, tables: nextTables }, "kpi", first.id),
              createDefaultVisual({ ...prev, tables: nextTables }, "column", first.id),
              createDefaultVisual({ ...prev, tables: nextTables }, "table", first.id),
            ],
          };
        }
        return p;
      });
      return { ...prev, tables: nextTables, pages: nextPages };
    });
    const last = newTables[newTables.length - 1];
    setDataTableId(last.id);
    setCalcTableId(last.id);
    setImportModalOpen(false);
    setBackstageOpen(false);
    notify(
      newTables.length === 1
        ? `Tabla '${last.name}' cargada (${last.rows.length} filas).`
        : `${newTables.length} tablas cargadas desde archivo.`,
    );
  };

  const appendTableAndSelect = (newTable: BiTable) => appendTablesAndSelect([newTable]);

  const importWorkspaceExtract = (extract: WorkspaceFileExtract) => {
    const tables = biTablesFromExtract(extract, project.tables.length);
    appendTablesAndSelect(tables);
  };

  const extractFromWorkspacePath = async (path: string): Promise<WorkspaceFileExtract> => {
    const lower = path.toLowerCase();
    const fileName = path.split(/[\\/]/).pop() || "archivo";
    if (lower.endsWith(".json") || lower.endsWith(".ccrbi") || lower.endsWith(".ccrboard")) {
      const text = await readTextFileLocal(path);
      return extractFromJsonDocument(fileName, text, JSON.parse(text), path);
    }
    return extractWorkspaceFile(path);
  };

  const handleUploadDataFile = () => {
    if (isTauriRuntime()) {
      void (async () => {
        try {
          const path = await pickOpenFilePath();
          if (!path) return;
          const extract = await extractFromWorkspacePath(path);
          importWorkspaceExtract(extract);
        } catch (err) {
          setImportStatus(err instanceof Error ? err.message : String(err));
        }
      })();
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.accept = WORKSPACE_OPEN_ACCEPT;
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void (async () => {
        try {
          const extract = await extractLocalFile(file);
          importWorkspaceExtract(extract);
        } catch (err) {
          setImportStatus(err instanceof Error ? err.message : String(err));
        }
      })();
    };
    input.click();
  };

  const handleImportFromHormiga = async () => {
    if (hormigaSessions.length === 0) {
      setImportStatus(
        "Abre primero una hoja en Hormiga con datos (o carga una tabla CSV/JSON aquí mismo).",
      );
      setImportModalOpen(true);
      return;
    }
    const targetSession = hormigaSessions[0];
    const bridge = getEmbeddedBridge(targetSession.id);
    if (!bridge) {
      setImportStatus("El motor Hormiga aún está inicializando.");
      setImportModalOpen(true);
      return;
    }
    try {
      const inspectRaw = (await bridge.runPageCommand("document.inspect", {})) as Record<
        string,
        unknown
      >;
      const payload = (inspectRaw?.result ?? inspectRaw?.data ?? inspectRaw) as Record<
        string,
        unknown
      >;
      const sheetName =
        typeof payload?.activeSheet === "string" ? payload.activeSheet : targetSession.title;
      const sheets = Array.isArray(payload?.sheets)
        ? (payload.sheets as Array<Record<string, unknown>>)
        : [];
      const curSheet = sheets.find((s) => s.name === sheetName) ?? sheets[0];
      const usedRange = typeof curSheet?.usedRange === "string" ? curSheet.usedRange : "A1:F30";

      const readRaw = (await bridge.runPageCommand("sheet.read", {
        range: usedRange,
        formatted: false,
      })) as Record<string, unknown>;
      const readData = (readRaw?.result ?? readRaw?.data ?? readRaw) as Record<string, unknown>;
      const values = Array.isArray(readData?.values) ? (readData.values as unknown[][]) : [];
      const tbl = parseMatrixToTable(
        sheetName.replace(/\s+/g, "_"),
        values,
        `Hormiga · ${targetSession.title}`,
        project.tables.length,
      );
      appendTableAndSelect(tbl);
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : String(err));
      setImportModalOpen(true);
    }
  };

  // --- Export Interoperability ---
  const handleExportPngUrl = (title: string, dataUrl: string) => {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${title.replace(/[^a-zA-Z0-9_-]/g, "_")}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify(`Imagen PNG 2× descargada: ${title}`);
  };

  const handleExportToYiguirro = () => {
    const md = buildExecutiveMarkdown(project, activePage?.id ?? "", crossFilter);
    void openMarkdownInYiguirro(`${project.title} (BI)`, md);
    notify("Resumen ejecutivo enviado a Yigüirro.");
  };

  const handleExportCompatible = async (preferredExt?: string) => {
    try {
      const markdown = buildExecutiveMarkdown(project, activePage?.id ?? "", crossFilter);
      // Data/text formats don't need slide rendering — skip it for robustness and speed.
      const needsVisuals = !preferredExt || !["csv", "md", "json"].includes(preferredExt);
      const slides =
        needsVisuals && activePage?.visuals.length
          ? await prepareColibriSlides(project, activePage, crossFilter, theme).catch(() => [])
          : [];
      const tables: CompatibilityTable[] = project.tables.map((table) => ({
        name: table.name,
        columns: table.columns.map((column) => ({ name: column.name })),
        rows: table.rows,
      }));
      const written = await exportCompatibilityCopy(
        {
          title: project.title || session.title,
          sourceModule: "colibri",
          markdown,
          tables,
          items: slides,
          original: project,
          png: slides.find((slide) => slide.png)?.png,
        },
        preferredExt,
      );
      if (written.length) {
        notify(`Copia compatible exportada: ${written.map((path) => path.split(/[\\/]/).pop()).join(", ")}`);
      }
    } catch (err) {
      useSuiteStore.setState({ lastError: formatIpcError(err) });
    }
  };

  const handleExportToTucan = async () => {
    if (transferRef.current || !activePage?.visuals.length) return;
    const controller = new AbortController();
    transferRef.current = controller;
    setSendingToTucan(true);
    try {
      notify("Preparando los visuales de la página activa…");
      const slides = await prepareColibriSlides(project, activePage, crossFilter, theme);
      if (controller.signal.aborted) return;
      const created = await createSession("tucan", `${project.title} · ${activePage.name}`);
      if (!created) throw new Error("No se pudo abrir el canal de Tucán.");
      notify("Cargando Tucán para insertar las diapositivas…");
      const bridge = await waitForEmbeddedBridge(created.id, controller.signal);
      await insertColibriSlides(bridge, slides, (done, total) => {
        notify(`Enviando a Tucán: ${done}/${total} diapositivas…`);
      }, controller.signal);
      useSuiteStore.getState().setSessionDirty(created.id, true);
      notify(`${slides.length} diapositivas insertadas en Tucán. Los gráficos son instantáneas de los filtros actuales.`);
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : String(error);
        useSuiteStore.setState({ lastError: `No se completó el envío a Tucán: ${message}` });
        notify("Envío incompleto. El informe original se conserva en Colibrí.");
      }
    } finally {
      transferRef.current = null;
      setSendingToTucan(false);
    }
  };

  if (backstageOpen) {
    return (
      <div ref={shellRef} className="ccr-col-shell" data-compact={compact}>
        <ColibriStartScreen
          projectTitle={project.title}
          hasData={project.tables.length > 0}
          recents={recents}
          onResumeReport={() => setBackstageOpen(false)}
          onCreateBlank={() => {
            const blank = createBlankColibriProject("Informe en blanco");
            setProject(blank);
            setActivePageId(blank.pages[0].id);
            setSelectedVisualId(null);
            setCrossFilter(null);
            setBackstageOpen(false);
          }}
          onLoadSample={() => {
            const sample = createSampleColibriProject("Informe Comercial TYHCO");
            setProject(sample);
            setActivePageId(sample.pages[0].id);
            setDataTableId(sample.tables[0]?.id ?? "");
            setSelectedVisualId(sample.pages[0].visuals[0]?.id ?? null);
            setCrossFilter(null);
            setBackstageOpen(false);
          }}
          onOpenProjectFile={() => {
            setBackstageOpen(false);
            void openFileDialog();
          }}
          onSaveProject={(saveAs) => void saveActiveSession(saveAs)}
          onOpenImportModal={() => {
            setBackstageOpen(false);
            setImportModalOpen(true);
          }}
          onImportFromHormiga={() => void handleImportFromHormiga()}
          onExportYiguirro={handleExportToYiguirro}
          onExportCompatible={() => void handleExportCompatible()}
          onOpenRecent={(id) => {
            const loaded = loadColibriRecentProject(id);
            if (loaded) {
              setProject(loaded);
              setActivePageId(loaded.pages[0]?.id ?? "");
              setDataTableId(loaded.tables[0]?.id ?? "");
              setSelectedVisualId(loaded.pages[0]?.visuals[0]?.id ?? null);
              setCrossFilter(null);
              setBackstageOpen(false);
              notify(`Proyecto reciente cargado: ${loaded.title}`);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div ref={shellRef} className="ccr-col-shell" data-compact={compact}>
      {/* Top Sober TYHCO BI Ribbon (Zero AI / Zero Copilot) */}
      <header className="ccr-col-ribbon">
        <div className="ccr-col-ribbon-tabs" role="tablist" aria-label="Cinta de Colibrí">
          <div className="ccr-col-ribbon-tab-row">
            <button
              type="button"
              className="ccr-col-tab-btn ccr-col-tab-btn--file"
              onClick={() => setBackstageOpen(true)}
            >
              Archivo
            </button>
            {(
              [
                ["inicio", "Inicio"],
                ["insertar", "Insertar"],
                ["modelado", "Modelado"],
                ["ver", "Ver"],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={ribbonTab === tabId}
                className="ccr-col-tab-btn"
                data-active={ribbonTab === tabId}
                onClick={() => setRibbonTab(tabId)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ccr-col-ribbon-meta">
            {noticeText ? <span className="ccr-col-notice-pill">{noticeText}</span> : null}
            <button
              type="button"
              className="ccr-yig-pill"
              onClick={() => void saveActiveSession(false)}
              title="Guardar proyecto Colibrí (.ccrbi.json)"
            >
              <SuiteIcon icon="ph:floppy-disk" size={13} />
              <span>Guardar</span>
            </button>
            <SaveAsMenu
              nativeLabel="Proyecto Colibrí (.ccrbi.json)"
              onNative={() => void saveActiveSession(true)}
              onFormat={(ext) => void handleExportCompatible(ext)}
              buttonClassName="ccr-yig-pill"
              compact
            />
          </div>
        </div>

        <div className="ccr-col-ribbon-strip">
          {ribbonTab === "inicio" ? (
            <>
              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => setImportModalOpen(true)}
                >
                  <SuiteIcon icon="ph:database" size={18} />
                  <span>Obtener datos</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => void handleImportFromHormiga()}
                >
                  <SuiteIcon icon="tyhco:hormiga" size={18} />
                  <span>Hormiga</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => {
                    setCrossFilter(null);
                    notify("Modelo actualizado localmente.");
                  }}
                >
                  <SuiteIcon icon="ph:arrows-clockwise" size={18} />
                  <span>Actualizar</span>
                </button>
              </div>

              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => handleAddVisual("column")}
                >
                  <SuiteIcon icon="ph:chart-bar" size={18} />
                  <span>Nuevo visual</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => handleAddVisual("kpi")}
                >
                  <SuiteIcon icon="ph:lightning" size={18} />
                  <span>Tarjeta KPI</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => handleAddVisual("slicer")}
                >
                  <SuiteIcon icon="ph:funnel-simple" size={18} />
                  <span>Segmentador</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => handleAddVisual("textbox")}
                >
                  <SuiteIcon icon="ph:text-t" size={18} />
                  <span>Cuadro texto</span>
                </button>
              </div>

              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  disabled={project.tables.length === 0}
                  onClick={() => {
                    setCalcModal("measure");
                    setCalcTableId(project.tables[0]?.id ?? "");
                    setCalcName("NuevaMedida");
                    setCalcExpr("SUM(Ventas[IngresoCRC])");
                    setCalcError(null);
                  }}
                >
                  <SuiteIcon icon="ph:calculator" size={18} />
                  <span>Nueva medida</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  disabled={project.tables.length === 0}
                  onClick={() => {
                    setCalcModal("column");
                    setCalcTableId(project.tables[0]?.id ?? "");
                    setCalcName("ValorCalculado");
                    setCalcExpr("ROUND([IngresoCRC] * 0.13, 0)");
                    setCalcError(null);
                  }}
                >
                  <SuiteIcon icon="ph:function" size={18} />
                  <span>Nueva columna</span>
                </button>
              </div>

              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  disabled={project.tables.length === 0}
                  onClick={handleExportToYiguirro}
                >
                  <SuiteIcon icon="tyhco:yiguirro" size={18} />
                  <span>A Yigüirro</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                    disabled={sendingToTucan || !activePage?.visuals.length}
                    onClick={() => void handleExportToTucan()}
                    title="Enviar la página activa a Tucán: gráficos como imágenes y textos editables"
                >
                  <SuiteIcon icon="tyhco:tucan" size={18} />
                    <span>{sendingToTucan ? "Enviando…" : "A Tucán"}</span>
                </button>
              </div>
            </>
          ) : ribbonTab === "insertar" ? (
            <>
              <div className="ccr-col-ribbon-group">
                <button type="button" className="ccr-col-tool-btn" onClick={handleAddPage}>
                  <SuiteIcon icon="ph:plus" size={18} />
                  <span>Nueva página</span>
                </button>
              </div>
              <div className="ccr-col-ribbon-group">
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("column")}>
                  <SuiteIcon icon="ph:chart-bar" size={18} />
                  <span>Columnas</span>
                </button>
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("bar")}>
                  <SuiteIcon icon="ph:chart-bar-horizontal" size={18} />
                  <span>Barras</span>
                </button>
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("line")}>
                  <SuiteIcon icon="ph:chart-line" size={18} />
                  <span>Líneas</span>
                </button>
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("donut")}>
                  <SuiteIcon icon="ph:chart-donut" size={18} />
                  <span>Dona</span>
                </button>
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("funnel")}>
                  <SuiteIcon icon="ph:funnel" size={18} />
                  <span>Embudo</span>
                </button>
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("table")}>
                  <SuiteIcon icon="ph:table" size={18} />
                  <span>Tabla</span>
                </button>
              </div>
              <div className="ccr-col-ribbon-group">
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("textbox")}>
                  <SuiteIcon icon="ph:text-t" size={18} />
                  <span>Cuadro texto</span>
                </button>
                <button type="button" className="ccr-col-tool-btn" onClick={() => handleAddVisual("shape")}>
                  <SuiteIcon icon="ph:shapes" size={18} />
                  <span>Forma TYHCO</span>
                </button>
              </div>
            </>
          ) : ribbonTab === "modelado" ? (
            <>
              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => setViewMode("model")}
                >
                  <SuiteIcon icon="ph:link" size={18} />
                  <span>Relaciones</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  onClick={() => setViewMode("query")}
                >
                  <SuiteIcon icon="ph:code" size={18} />
                  <span>Consultas</span>
                </button>
              </div>
              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  disabled={project.tables.length === 0}
                  onClick={() => {
                    setCalcModal("measure");
                    setCalcTableId(project.tables[0]?.id ?? "");
                    setCalcError(null);
                  }}
                >
                  <SuiteIcon icon="ph:calculator" size={18} />
                  <span>Nueva medida</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  disabled={project.tables.length === 0}
                  onClick={() => {
                    setCalcModal("column");
                    setCalcTableId(project.tables[0]?.id ?? "");
                    setCalcError(null);
                  }}
                >
                  <SuiteIcon icon="ph:function" size={18} />
                  <span>Columna calculada</span>
                </button>
              </div>
              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  disabled={!crossFilter}
                  onClick={() => setCrossFilter(null)}
                >
                  <SuiteIcon icon="ph:broom" size={18} />
                  <span>Limpiar filtros</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="ccr-col-ribbon-group">
                <div className="ccr-col-theme-swatches" role="group" aria-label="Temas cromáticos Colibrí">
                  {BI_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="ccr-col-theme-chip"
                      data-active={project.themeId === t.id}
                      onClick={() => mutateProject((p) => ({ ...p, themeId: t.id }))}
                      title={`Tema: ${t.name}`}
                    >
                      <span className="ccr-col-swatch-dots">
                        {t.colors.slice(0, 4).map((hex, i) => (
                          <i key={i} style={{ backgroundColor: hex }} />
                        ))}
                      </span>
                      <small>{t.name.split(" ")[0]}</small>
                    </button>
                  ))}
                </div>
              </div>

              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  data-active={project.mobileLayout}
                  onClick={() => mutateProject((p) => ({ ...p, mobileLayout: !p.mobileLayout }))}
                >
                  <SuiteIcon icon={project.mobileLayout ? "ph:device-mobile" : "ph:desktop"} size={18} />
                  <span>{project.mobileLayout ? "Vista Móvil" : "Escritorio"}</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  data-active={project.showGridlines}
                  onClick={() => mutateProject((p) => ({ ...p, showGridlines: !p.showGridlines }))}
                >
                  <SuiteIcon icon="ph:grid-four" size={18} />
                  <span>Cuadrícula</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  data-active={project.lockObjects}
                  onClick={() => mutateProject((p) => ({ ...p, lockObjects: !p.lockObjects }))}
                >
                  <SuiteIcon icon="ph:lock-simple" size={18} />
                  <span>Bloquear</span>
                </button>
              </div>

              <div className="ccr-col-ribbon-group">
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  data-active={filtersOpen}
                  onClick={() => togglePane("filters")}
                >
                  <SuiteIcon icon="ph:funnel" size={18} />
                  <span>Filtros</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  data-active={vizOpen}
                  onClick={() => togglePane("viz")}
                >
                  <SuiteIcon icon="ph:chart-bar" size={18} />
                  <span>Visuales</span>
                </button>
                <button
                  type="button"
                  className="ccr-col-tool-btn"
                  data-active={dataOpen}
                  onClick={() => togglePane("data")}
                >
                  <SuiteIcon icon="ph:database" size={18} />
                  <span>Datos</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* Main 4-View Workspace */}
      <div className="ccr-col-body">
        {/* Left 4-Mode View Rail */}
        <aside className="ccr-col-view-rail" aria-label="Vistas de Colibrí BI">
          {(
            [
              { id: "report", label: "Informe", icon: "ph:chart-bar" },
              { id: "data", label: "Datos", icon: "ph:table" },
              { id: "model", label: "Modelo", icon: "ph:graph" },
              { id: "query", label: "Consultas", icon: "ph:code" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className="ccr-col-view-btn"
              data-active={viewMode === item.id}
              onClick={() => setViewMode(item.id)}
              title={`Vista ${item.label}`}
            >
              <SuiteIcon icon={item.icon} size={20} />
              <span>{item.label}</span>
            </button>
          ))}
        </aside>

        {/* Center Stage */}
        <div className="ccr-col-stage">
          {viewMode === "report" ? (
            <>
              {crossFilter ? (
                <div className="ccr-col-cf-strip">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <SuiteIcon icon="ph:funnel-simple" size={14} />
                    <span>
                      <strong>Filtrado cruzado activo:</strong> {crossFilter.column} ={" "}
                      <code>{crossFilter.value}</code>
                    </span>
                  </div>
                  <button
                    type="button"
                    className="ccr-keycap"
                    onClick={() => setCrossFilter(null)}
                  >
                    <SuiteIcon icon="ph:x" size={12} />
                    <span>Limpiar filtro cruzado</span>
                  </button>
                </div>
              ) : null}

              <div
                className="ccr-col-canvas-scroll"
                data-grid={project.showGridlines}
                onClick={() => setSelectedVisualId(null)}
              >
                <div
                  className="ccr-col-canvas-page"
                  data-mobile={project.mobileLayout}
                  style={{
                    transform: zoomPct !== 100 ? `scale(${zoomPct / 100})` : undefined,
                    transformOrigin: "top center",
                  }}
                >
                  {project.tables.length === 0 && (activePage?.visuals.length ?? 0) === 0 ? (
                    <div className="ccr-col-onboard">
                      <h3>Agregar datos al informe de Colibrí</h3>
                      <p>
                        Una vez cargadas tus tablas locales, aparecerán en el árbol de Datos a la derecha para construir visuales interactivos.
                      </p>
                      <div className="ccr-col-onboard-cards">
                        <button
                          type="button"
                          className="ccr-col-bs-tile"
                          onClick={() => setImportModalOpen(true)}
                        >
                          <SuiteIcon icon="ph:file-csv" size={26} />
                          <strong>Importar archivo de datos</strong>
                          <small>Documentos, hojas, presentaciones, CSV, JSON o .ccrbi</small>
                        </button>
                        <button
                          type="button"
                          className="ccr-col-bs-tile"
                          onClick={() => void handleImportFromHormiga()}
                        >
                          <SuiteIcon icon="tyhco:hormiga" size={26} />
                          <strong>Traer tabla de Hormiga</strong>
                          <small>Sincroniza celdas vivas desde Hormiga</small>
                        </button>
                        <button
                          type="button"
                          className="ccr-col-bs-tile"
                          onClick={() => {
                            const sample = createSampleColibriProject(project.title);
                            setProject(sample);
                            setActivePageId(sample.pages[0].id);
                            setDataTableId(sample.tables[0]?.id ?? "");
                            setSelectedVisualId(sample.pages[0].visuals[0]?.id ?? null);
                          }}
                        >
                          <SuiteIcon icon="ph:lightning" size={26} />
                          <strong>Usar datos de muestra</strong>
                          <small>Explora 3 tablas relacionadas ahora mismo</small>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ccr-col-grid">
                      {(activePage?.visuals ?? [])
                        .filter((vis) => !focusedVisualId || vis.id === focusedVisualId)
                        .map((vis) => {
                          const slicerRule = project.filters.find(
                            (f) =>
                              f.scope === "page" &&
                              f.pageId === activePage?.id &&
                              f.visualId === vis.id &&
                              f.enabled,
                          );
                          return (
                            <ColibriVisualCard
                              key={vis.id}
                              project={project}
                              pageId={activePage?.id ?? ""}
                              visual={vis}
                              theme={theme}
                              crossFilter={crossFilter}
                              activeSlicerValues={slicerRule?.values ?? []}
                              selected={selectedVisualId === vis.id}
                              focused={focusedVisualId === vis.id}
                              onSelect={() => setSelectedVisualId(vis.id)}
                              onToggleFocus={() =>
                                setFocusedVisualId((prev) => (prev === vis.id ? null : vis.id))
                              }
                              onCrossFilter={handleCrossFilter}
                              onToggleSlicerValue={handleToggleSlicerValue}
                              onChangeSpan={(id, delta) =>
                                handleUpdateVisual(id, {
                                  colSpan: Math.max(3, Math.min(12, vis.colSpan + delta)),
                                })
                              }
                              onMoveOrder={(id, dir) => {
                                if (!activePage) return;
                                mutateProject((prev) => ({
                                  ...prev,
                                  pages: prev.pages.map((p) => {
                                    if (p.id !== activePage.id) return p;
                                    const arr = [...p.visuals];
                                    const idx = arr.findIndex((x) => x.id === id);
                                    const nextIdx = idx + dir;
                                    if (idx < 0 || nextIdx < 0 || nextIdx >= arr.length) return p;
                                    const [moved] = arr.splice(idx, 1);
                                    arr.splice(nextIdx, 0, moved);
                                    return { ...p, visuals: arr };
                                  }),
                                }));
                              }}
                              onDelete={(id) => {
                                if (!activePage) return;
                                if (crossFilter?.visualId === id) setCrossFilter(null);
                                if (focusedVisualId === id) setFocusedVisualId(null);
                                mutateProject((prev) => ({
                                  ...prev,
                                  pages: prev.pages.map((p) =>
                                    p.id === activePage.id
                                      ? { ...p, visuals: p.visuals.filter((v) => v.id !== id) }
                                      : p,
                                  ),
                                }));
                              }}
                              onExportPng={handleExportPngUrl}
                              onEditText={(id, textContent) => handleUpdateVisual(id, { textContent })}
                            />
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Page Tabs & Zoom Controls */}
              <footer className="ccr-col-footer-bar">
                <div className="ccr-col-page-tabs">
                  <button
                    type="button"
                    className="ccr-col-icon-mini"
                    data-active={!project.mobileLayout}
                    title="Vista escritorio"
                    onClick={() => mutateProject((p) => ({ ...p, mobileLayout: false }))}
                  >
                    <SuiteIcon icon="ph:desktop" size={14} />
                  </button>
                  <button
                    type="button"
                    className="ccr-col-icon-mini"
                    data-active={project.mobileLayout}
                    title="Vista móvil"
                    onClick={() => mutateProject((p) => ({ ...p, mobileLayout: true }))}
                  >
                    <SuiteIcon icon="ph:device-mobile" size={14} />
                  </button>

                  {project.pages.map((pg, idx) => (
                    <button
                      key={pg.id}
                      type="button"
                      className="ccr-col-page-tab"
                      data-active={pg.id === activePage?.id}
                      onClick={() => {
                        setActivePageId(pg.id);
                        setFocusedVisualId(null);
                        setCrossFilter(null);
                      }}
                    >
                      <span>{pg.name || `Página ${idx + 1}`}</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    className="ccr-col-page-add"
                    onClick={handleAddPage}
                    title="Agregar página de informe"
                  >
                    <SuiteIcon icon="ph:plus" size={13} />
                  </button>
                </div>

                <div className="ccr-col-zoom-cluster">
                  <button
                    type="button"
                    className="ccr-col-icon-mini"
                    onClick={() => setZoomPct((z) => Math.max(60, z - 10))}
                    title="Alejar"
                  >
                    <SuiteIcon icon="ph:minus" size={12} />
                  </button>
                  <input
                    type="range"
                    min={60}
                    max={130}
                    step={5}
                    value={zoomPct}
                    onChange={(e) => setZoomPct(Number(e.target.value))}
                    aria-label="Zoom de página"
                  />
                  <button
                    type="button"
                    className="ccr-col-icon-mini"
                    onClick={() => setZoomPct((z) => Math.min(130, z + 10))}
                    title="Acercar"
                  >
                    <SuiteIcon icon="ph:plus" size={12} />
                  </button>
                  <span className="ccr-col-mono-tag">{zoomPct}%</span>
                </div>
              </footer>
            </>
          ) : viewMode === "data" ? (
            <ColibriDataView
              tables={project.tables}
              measures={project.measures}
              selectedTableId={dataTableId}
              onSelectTable={setDataTableId}
              onAddCalculatedColumn={handleAddCalculatedColumn}
              onAddMeasure={handleAddMeasure}
              onOpenImport={() => setImportModalOpen(true)}
            />
          ) : viewMode === "model" ? (
            <ColibriModelView
              tables={project.tables}
              measures={project.measures}
              relationships={project.relationships}
              onMoveTable={(tableId, x, y) =>
                mutateProject(
                  (prev) => ({
                    ...prev,
                    tables: prev.tables.map((t) =>
                      t.id === tableId ? { ...t, modelPos: { x, y } } : t,
                    ),
                  }),
                  false,
                )
              }
              onAddRelationship={(rel: Omit<BiRelationship, "id">) =>
                mutateProject((prev) => ({
                  ...prev,
                  relationships: [...prev.relationships, { ...rel, id: uid("rel") }],
                }))
              }
              onToggleRelationship={(relId) =>
                mutateProject((prev) => ({
                  ...prev,
                  relationships: prev.relationships.map((r) =>
                    r.id === relId ? { ...r, active: !r.active } : r,
                  ),
                }))
              }
              onDeleteRelationship={(relId) =>
                mutateProject((prev) => ({
                  ...prev,
                  relationships: prev.relationships.filter((r) => r.id !== relId),
                }))
              }
              onOpenImport={() => setImportModalOpen(true)}
            />
          ) : (
            <ColibriQueryView
              project={project}
              onUpdateQueryCode={(queryId, code) =>
                mutateProject((prev) => ({
                  ...prev,
                  queries: prev.queries.map((q) => (q.id === queryId ? { ...q, code } : q)),
                }))
              }
              onAddQueryTab={() =>
                mutateProject((prev) => ({
                  ...prev,
                  queries: [
                    ...prev.queries,
                    {
                      id: uid("q"),
                      name: `Consulta ${prev.queries.length + 1}`,
                      code: `EVALUATE MEASURES`,
                    },
                  ],
                }))
              }
              onMaterializeTable={(tableName, cols, rows) => {
                const newTbl: BiTable = {
                  id: uid("tbl"),
                  name: tableName,
                  sourceLabel: "Consulta Colibrí",
                  columns: cols.map((c) => ({
                    name: c,
                    type: typeof rows[0]?.[c] === "number" ? "number" : "text",
                  })),
                  rows,
                  modelPos: {
                    x: 48 + (project.tables.length % 3) * 280,
                    y: 48 + Math.floor(project.tables.length / 3) * 220,
                  },
                };
                appendTableAndSelect(newTbl);
              }}
            />
          )}
        </div>

        {/* Collapsible Right Panes (Filtros | Visualizaciones | Datos) */}
        {viewMode === "report" ? (
          <ColibriRightPanes
            project={project}
            activePageId={activePage?.id ?? ""}
            selectedVisual={selectedVisual}
            crossFilter={crossFilter}
            filtersOpen={filtersOpen}
            vizOpen={vizOpen}
            dataOpen={dataOpen}
            onTogglePane={togglePane}
            onSelectOrInsertKind={handleSelectOrInsertKind}
            onUpdateVisual={handleUpdateVisual}
            onAddFilter={(rule) =>
              mutateProject((prev) => ({
                ...prev,
                filters: [...prev.filters, { ...rule, id: uid("flt") }],
              }))
            }
            onToggleFilter={(id) =>
              mutateProject((prev) => ({
                ...prev,
                filters: prev.filters.map((f) => (f.id === id ? { ...f, enabled: !f.enabled } : f)),
              }))
            }
            onDeleteFilter={(id) =>
              mutateProject((prev) => ({
                ...prev,
                filters: prev.filters.filter((f) => f.id !== id),
              }))
            }
            onClearCrossFilter={() => setCrossFilter(null)}
            onQuickAssignField={(tableId, colName, role) => {
              if (selectedVisual) {
                handleUpdateVisual(
                  selectedVisual.id,
                  role === "value"
                    ? { tableId, valueCol: colName, measureId: undefined }
                    : { tableId, categoryCol: colName },
                );
              } else {
                const vis = createDefaultVisual(project, "column", tableId);
                vis.categoryCol = role === "category" ? colName : vis.categoryCol;
                vis.valueCol = role === "value" ? colName : vis.valueCol;
                if (activePage) {
                  mutateProject((prev) => ({
                    ...prev,
                    pages: prev.pages.map((p) =>
                      p.id === activePage.id ? { ...p, visuals: [...p.visuals, vis] } : p,
                    ),
                  }));
                  setSelectedVisualId(vis.id);
                }
              }
            }}
            onQuickAssignMeasure={(measureId, tableId) => {
              const m = project.measures.find((item) => item.id === measureId);
              if (selectedVisual) {
                handleUpdateVisual(selectedVisual.id, {
                  tableId,
                  measureId,
                  format: m?.format ?? selectedVisual.format,
                });
              } else if (activePage) {
                const vis = createDefaultVisual(project, "kpi", tableId);
                vis.measureId = measureId;
                vis.title = m?.name ?? vis.title;
                vis.format = m?.format ?? "number";
                mutateProject((prev) => ({
                  ...prev,
                  pages: prev.pages.map((p) =>
                    p.id === activePage.id ? { ...p, visuals: [...p.visuals, vis] } : p,
                  ),
                }));
                setSelectedVisualId(vis.id);
              }
            }}
          />
        ) : null}
      </div>

      {/* Import Data Modal */}
      {importModalOpen ? (
        <div className="ccr-col-modal-backdrop" onClick={() => setImportModalOpen(false)}>
          <div className="ccr-col-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ccr-panel-header">
              <span>Obtener datos locales para Colibrí</span>
              <button
                type="button"
                className="ccr-col-icon-mini"
                onClick={() => setImportModalOpen(false)}
              >
                <SuiteIcon icon="ph:x" size={14} />
              </button>
            </div>
            <div className="ccr-col-modal-body">
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="ccr-keycap ccr-keycap--accent"
                  onClick={handleUploadDataFile}
                >
                  <SuiteIcon icon="ph:folder-open" size={14} />
                  <span>Cargar archivo de cualquier módulo…</span>
                </button>
                <button
                  type="button"
                  className="ccr-keycap"
                  onClick={() => void handleImportFromHormiga()}
                >
                  <SuiteIcon icon="tyhco:hormiga" size={14} />
                  <span>Importar desde hoja activa de Hormiga</span>
                </button>
              </div>

              <label className="ccr-yig-field">
                <span>O pegar tabla CSV directamente · Nombre de tabla:</span>
                <input
                  type="text"
                  className="ccr-mini-input"
                  value={importTableName}
                  onChange={(e) => setImportTableName(e.target.value)}
                />
              </label>

              <textarea
                rows={6}
                className="ccr-mini-input ccr-hor-csv-area"
                value={importCsvText}
                onChange={(e) => setImportCsvText(e.target.value)}
              />

              {importStatus ? (
                <div className="ccr-yig-status-note">{importStatus}</div>
              ) : null}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="ccr-keycap"
                  onClick={() => setImportModalOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="ccr-keycap ccr-keycap--accent"
                  onClick={() => {
                    try {
                      const tbl = parseCsvToTable(
                        importTableName,
                        importCsvText,
                        project.tables.length,
                      );
                      appendTableAndSelect(tbl);
                    } catch (err) {
                      setImportStatus(err instanceof Error ? err.message : String(err));
                    }
                  }}
                >
                  <SuiteIcon icon="ph:check" size={14} />
                  <span>Crear tabla desde CSV</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* New Measure / Calculated Column Modal */}
      {calcModal ? (
        <div className="ccr-col-modal-backdrop" onClick={() => setCalcModal(null)}>
          <div className="ccr-col-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ccr-panel-header">
              <span>
                {calcModal === "measure" ? "Nueva medida determinista (Σ)" : "Nueva columna calculada (fx)"}
              </span>
              <button
                type="button"
                className="ccr-col-icon-mini"
                onClick={() => setCalcModal(null)}
              >
                <SuiteIcon icon="ph:x" size={14} />
              </button>
            </div>
            <div className="ccr-col-modal-body">
              <label className="ccr-yig-field">
                <span>Tabla destino</span>
                <select
                  value={calcTableId}
                  onChange={(e) => setCalcTableId(e.target.value)}
                >
                  {project.tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ccr-yig-field">
                <span>Nombre</span>
                <input
                  type="text"
                  className="ccr-mini-input"
                  value={calcName}
                  onChange={(e) => setCalcName(e.target.value)}
                />
              </label>

              {calcModal === "measure" ? (
                <label className="ccr-yig-field">
                  <span>Formato</span>
                  <select
                    value={calcFormat}
                    onChange={(e) => setCalcFormat(e.target.value as BiValueFormat)}
                  >
                    <option value="currency">Moneda (₡)</option>
                    <option value="number">Número</option>
                    <option value="percent">Porcentaje (%)</option>
                    <option value="compact">Compacto</option>
                  </select>
                </label>
              ) : null}

              <label className="ccr-yig-field">
                <span>Expresión</span>
                <input
                  type="text"
                  className="ccr-mini-input"
                  value={calcExpr}
                  onChange={(e) => setCalcExpr(e.target.value)}
                />
              </label>

              {calcError ? <div className="ccr-yig-status-note">{calcError}</div> : null}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="ccr-keycap" onClick={() => setCalcModal(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="ccr-keycap ccr-keycap--accent"
                  onClick={() => {
                    const err =
                      calcModal === "measure"
                        ? handleAddMeasure(calcTableId, calcName, calcExpr, calcFormat)
                        : handleAddCalculatedColumn(calcTableId, calcName, calcExpr);
                    if (err) {
                      setCalcError(err);
                    } else {
                      setCalcModal(null);
                    }
                  }}
                >
                  <SuiteIcon icon="ph:check" size={14} />
                  <span>Guardar cálculo</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
