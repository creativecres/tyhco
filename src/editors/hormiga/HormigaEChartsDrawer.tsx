import * as echarts from "echarts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getEmbeddedBridge } from "../../lib/embeddedRegistry";
import { SuiteIcon } from "../../lib/icons";
import { useSuiteStore } from "../../lib/store";
import type { ThemeMode } from "../../lib/types";

export type EChartKind =
  | "column"
  | "bar"
  | "line"
  | "area"
  | "pie"
  | "doughnut"
  | "scatter"
  | "radar"
  | "funnel"
  | "gauge";

interface ChartSeriesData {
  name: string;
  values: number[];
}

interface ParsedChartTable {
  categories: string[];
  series: ChartSeriesData[];
}

interface SavedEChartCard {
  id: string;
  title: string;
  kind: EChartKind;
  option: echarts.EChartsOption;
}

const CHART_TYPES: ReadonlyArray<{ id: EChartKind; label: string }> = [
  { id: "column", label: "Columnas" },
  { id: "bar", label: "Barras" },
  { id: "line", label: "Líneas" },
  { id: "area", label: "Área" },
  { id: "pie", label: "Pastel" },
  { id: "doughnut", label: "Dona" },
  { id: "scatter", label: "Dispersión" },
  { id: "radar", label: "Radar" },
  { id: "funnel", label: "Embudo" },
  { id: "gauge", label: "KPI Gauge" },
];

const PALETTES: Record<string, { label: string; colors: string[] }> = {
  tyhco: {
    label: "Tyhco Espectral",
    colors: ["#00E599", "#00A8FF", "#FFB000", "#FF5A36", "#8B5CF6", "#14B8A6"],
  },
  emerald: {
    label: "Esmeralda & Cielo",
    colors: ["#059669", "#0EA5E9", "#10B981", "#38BDF8", "#34D399", "#0284C7"],
  },
  warm: {
    label: "Editorial Cálido",
    colors: ["#D97706", "#DC2626", "#B45309", "#F59E0B", "#EF4444", "#78350F"],
  },
  mono: {
    label: "Monocromo",
    colors: ["#14171F", "#475569", "#64748B", "#94A3B8", "#334155", "#CBD5E1"],
  },
};

const SAMPLE_CSV = [
  "Trimestre,Ingresos,Costos,Utilidad",
  "Q1,12400,7800,4600",
  "Q2,15800,8900,6900",
  "Q3,19200,10400,8800",
  "Q4,24600,12100,12500",
].join("\n");

function unwrapCmdPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as Record<string, unknown>;
  if (obj.result && typeof obj.result === "object") {
    return obj.result as Record<string, unknown>;
  }
  if (obj.data && typeof obj.data === "object") {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

function toNumericValue(cell: unknown): number | null {
  if (typeof cell === "number" && Number.isFinite(cell)) return cell;
  if (typeof cell === "string") {
    const cleaned = cell.replace(/[₡$€%,\s]/g, "");
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function matrixToCsv(values: unknown[][]): string {
  return values
    .map((row) =>
      row
        .map((cell) => {
          if (cell === null || cell === undefined) return "";
          if (typeof cell === "object") return "";
          const text = String(cell);
          return text.includes(",") ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(","),
    )
    .filter((line) => line.replace(/,/g, "").trim().length > 0)
    .join("\n");
}

function parseCsvText(rawCsv: string, transpose: boolean): ParsedChartTable {
  const rows = rawCsv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, "")));

  if (rows.length === 0) {
    return { categories: [], series: [] };
  }

  let grid = rows;
  if (transpose) {
    const maxCols = Math.max(...rows.map((r) => r.length));
    grid = Array.from({ length: maxCols }, (_, colIdx) =>
      rows.map((r) => r[colIdx] ?? ""),
    );
  }

  const colCount = Math.max(...grid.map((r) => r.length));
  if (colCount === 1) {
    const hasHeader = toNumericValue(grid[0][0]) === null && grid.length > 1;
    const dataRows = hasHeader ? grid.slice(1) : grid;
    return {
      categories: dataRows.map((_, i) => `Fila ${i + 1}`),
      series: [
        {
          name: hasHeader ? grid[0][0] || "Valores" : "Valores",
          values: dataRows.map((r) => toNumericValue(r[0]) ?? 0),
        },
      ],
    };
  }

  // Detect header row if at least one value column header isn't numeric
  const firstRowNonCat = grid[0].slice(1);
  const hasHeader =
    grid.length > 1 && firstRowNonCat.some((cell) => cell !== "" && toNumericValue(cell) === null);
  const dataRows = hasHeader ? grid.slice(1) : grid;

  const categories = dataRows.map((r, idx) => r[0] || `Item ${idx + 1}`);
  const series: ChartSeriesData[] = [];
  for (let c = 1; c < colCount; c++) {
    const name = hasHeader ? grid[0][c] || `Serie ${c}` : `Serie ${c}`;
    const vals = dataRows.map((r) => toNumericValue(r[c]) ?? 0);
    series.push({ name, values: vals });
  }

  return { categories, series };
}

function buildEChartOption(params: {
  title: string;
  kind: EChartKind;
  table: ParsedChartTable;
  colors: string[];
  theme: ThemeMode;
  smooth: boolean;
  stacked: boolean;
  showLabels: boolean;
  enableZoom: boolean;
}): echarts.EChartsOption {
  const { title, kind, table, colors, theme, smooth, stacked, showLabels, enableZoom } = params;
  const isDark = theme === "nocturne";
  const textColor = isDark ? "#EFECE6" : "#14171F";
  const mutedColor = isDark ? "#93A1BA" : "#556075";
  const gridColor = isDark ? "rgba(239, 236, 230, 0.14)" : "rgba(20, 23, 31, 0.12)";
  const primarySeries = table.series[0] ?? { name: "Serie 1", values: [] };

  const baseTitle: echarts.TitleComponentOption | undefined = title.trim()
    ? {
        text: title.trim(),
        left: 4,
        top: 0,
        textStyle: {
          color: textColor,
          fontFamily: "Space Grotesk, Plus Jakarta Sans, sans-serif",
          fontSize: 13,
          fontWeight: 700,
        },
      }
    : undefined;

  if (kind === "pie" || kind === "doughnut") {
    return {
      backgroundColor: "transparent",
      color: colors,
      title: baseTitle,
      tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
      legend: { bottom: 0, textStyle: { color: mutedColor, fontSize: 10.5 } },
      series: [
        {
          name: primarySeries.name,
          type: "pie",
          radius: kind === "doughnut" ? ["42%", "70%"] : "68%",
          center: ["50%", "50%"],
          itemStyle: { borderRadius: 4, borderColor: isDark ? "#161B25" : "#FDFCFA", borderWidth: 1.5 },
          label: {
            show: showLabels,
            color: textColor,
            fontSize: 10.5,
            formatter: "{b}: {d}%",
          },
          data: table.categories.map((cat, idx) => ({
            name: cat,
            value: primarySeries.values[idx] ?? 0,
          })),
        },
      ],
    };
  }

  if (kind === "funnel") {
    return {
      backgroundColor: "transparent",
      color: colors,
      title: baseTitle,
      tooltip: { trigger: "item", formatter: "{b}: {c}" },
      legend: { bottom: 0, textStyle: { color: mutedColor, fontSize: 10.5 } },
      series: [
        {
          name: primarySeries.name,
          type: "funnel",
          left: "10%",
          top: title ? 36 : 16,
          bottom: 36,
          width: "80%",
          sort: "descending",
          gap: 3,
          label: { show: true, position: "inside", color: "#FFFFFF", fontSize: 11 },
          data: table.categories.map((cat, idx) => ({
            name: cat,
            value: primarySeries.values[idx] ?? 0,
          })),
        },
      ],
    };
  }

  if (kind === "radar") {
    const allNums = table.series.flatMap((s) => s.values);
    const maxVal = Math.max(10, ...allNums.map((v) => Math.abs(v))) * 1.15;
    return {
      backgroundColor: "transparent",
      color: colors,
      title: baseTitle,
      tooltip: { trigger: "item" },
      legend: { bottom: 0, textStyle: { color: mutedColor, fontSize: 10.5 } },
      radar: {
        indicator: table.categories.map((cat) => ({ name: cat, max: Math.ceil(maxVal) })),
        axisName: { color: textColor, fontSize: 10.5 },
        splitLine: { lineStyle: { color: gridColor } },
        splitArea: { areaStyle: { color: ["transparent", "rgba(0,229,153,0.03)"] } },
      },
      series: [
        {
          type: "radar",
          data: table.series.map((s) => ({
            name: s.name,
            value: s.values,
            areaStyle: { opacity: 0.16 },
          })),
        },
      ],
    };
  }

  if (kind === "gauge") {
    const vals = primarySeries.values;
    const latest = vals[vals.length - 1] ?? 0;
    const maxGauge = Math.max(100, ...vals.map((v) => Math.ceil(v * 1.25)));
    return {
      backgroundColor: "transparent",
      color: colors,
      title: baseTitle,
      tooltip: { formatter: "{b} : {c}" },
      series: [
        {
          name: primarySeries.name,
          type: "gauge",
          min: 0,
          max: maxGauge,
          progress: { show: true, width: 12, itemStyle: { color: colors[0] } },
          axisLine: { lineStyle: { width: 12, color: [[1, gridColor]] } },
          axisTick: { show: false },
          splitLine: { length: 8, lineStyle: { width: 1.5, color: mutedColor } },
          axisLabel: { distance: 16, color: mutedColor, fontSize: 10 },
          detail: {
            valueAnimation: true,
            fontSize: 22,
            fontWeight: 700,
            color: textColor,
            offsetCenter: [0, "62%"],
          },
          data: [
            {
              value: latest,
              name: table.categories[table.categories.length - 1] || primarySeries.name,
            },
          ],
        },
      ],
    };
  }

  const isHorizontal = kind === "bar";
  const isArea = kind === "area";
  const isLine = kind === "line" || isArea;
  const isScatter = kind === "scatter";

  return {
    backgroundColor: "transparent",
    color: colors,
    title: baseTitle,
    tooltip: { trigger: isScatter ? "item" : "axis" },
    legend: {
      top: title ? 26 : 0,
      textStyle: { color: mutedColor, fontFamily: "JetBrains Mono, monospace", fontSize: 10 },
    },
    grid: {
      left: 44,
      right: 16,
      top: title ? 60 : 34,
      bottom: enableZoom ? 46 : 28,
    },
    dataZoom: enableZoom
      ? [
          { type: "inside" },
          {
            type: "slider",
            height: 16,
            bottom: 6,
            borderColor: gridColor,
            textStyle: { color: mutedColor, fontSize: 9 },
          },
        ]
      : undefined,
    xAxis: isHorizontal
      ? {
          type: "value",
          axisLabel: { color: mutedColor, fontSize: 10 },
          splitLine: { lineStyle: { color: gridColor } },
        }
      : {
          type: "category",
          data: table.categories,
          axisLabel: { color: mutedColor, fontSize: 10 },
          axisLine: { lineStyle: { color: gridColor } },
        },
    yAxis: isHorizontal
      ? {
          type: "category",
          data: table.categories,
          axisLabel: { color: mutedColor, fontSize: 10 },
        }
      : {
          type: "value",
          axisLabel: { color: mutedColor, fontSize: 10 },
          splitLine: { lineStyle: { color: gridColor } },
        },
    series: table.series.map((s) => ({
      name: s.name,
      type: isScatter ? "scatter" : isLine ? "line" : "bar",
      smooth: isLine ? smooth : undefined,
      stack: stacked && !isScatter ? "total" : undefined,
      areaStyle: isArea ? { opacity: 0.24 } : undefined,
      symbolSize: isScatter ? 11 : 6,
      label: { show: showLabels, position: isHorizontal ? "right" : "top", color: textColor, fontSize: 9.5 },
      data: s.values,
    })),
  };
}

interface EChartPreviewProps {
  option: echarts.EChartsOption;
  height?: number;
  instanceRef?: React.MutableRefObject<echarts.ECharts | null>;
}

function EChartPreview({ option, height = 270, instanceRef }: EChartPreviewProps) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const inst = echarts.init(el);
    chartRef.current = inst;
    if (instanceRef) instanceRef.current = inst;

    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el);

    return () => {
      ro.disconnect();
      inst.dispose();
      chartRef.current = null;
      if (instanceRef) instanceRef.current = null;
    };
  }, [instanceRef]);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={elRef} style={{ width: "100%", height: `${height}px` }} />;
}

interface HormigaEChartsDrawerProps {
  sessionId: string;
  onClose: () => void;
}

export function HormigaEChartsDrawer({ sessionId, onClose }: HormigaEChartsDrawerProps) {
  const theme = useSuiteStore((s) => s.theme);
  const chartInstanceRef = useRef<echarts.ECharts | null>(null);

  const [rangeInput, setRangeInput] = useState("A1:D5");
  const [activeSheetName, setActiveSheetName] = useState("Hoja activa");
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [title, setTitle] = useState("Análisis Apache ECharts");
  const [kind, setKind] = useState<EChartKind>("column");
  const [paletteId, setPaletteId] = useState<keyof typeof PALETTES>("tyhco");
  const [smooth, setSmooth] = useState(true);
  const [stacked, setStacked] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [transpose, setTranspose] = useState(false);
  const [enableZoom, setEnableZoom] = useState(false);
  const [statusMsg, setStatusMsg] = useState("Listo · Puedes leer celdas reales de la hoja o editar la tabla abajo.");
  const [busy, setBusy] = useState(false);
  const [gallery, setGallery] = useState<SavedEChartCard[]>([]);

  const parsedTable = useMemo(() => parseCsvText(csvText, transpose), [csvText, transpose]);
  const option = useMemo(
    () =>
      buildEChartOption({
        title,
        kind,
        table: parsedTable,
        colors: PALETTES[paletteId]?.colors ?? PALETTES.tyhco.colors,
        theme,
        smooth,
        stacked,
        showLabels,
        enableZoom,
      }),
    [enableZoom, kind, paletteId, parsedTable, showLabels, smooth, stacked, theme, title],
  );

  const readFromSheet = useCallback(
    async (preferSelection: boolean) => {
      const bridge = getEmbeddedBridge(sessionId);
      if (!bridge) {
        setStatusMsg("Espera a que el motor Hormiga esté listo.");
        return;
      }
      setBusy(true);
      try {
        const inspectRaw = await bridge.runPageCommand("document.inspect", {});
        const inspected = unwrapCmdPayload(inspectRaw);
        const sheetName = typeof inspected.activeSheet === "string" ? inspected.activeSheet : "Hoja";
        setActiveSheetName(sheetName);

        const selRange = typeof inspected.selection === "string" ? inspected.selection : "";
        const sheetsArr = Array.isArray(inspected.sheets)
          ? (inspected.sheets as Array<Record<string, unknown>>)
          : [];
        const currentSheet = sheetsArr.find((sh) => sh.name === sheetName) ?? sheetsArr[0];
        const usedRange = typeof currentSheet?.usedRange === "string" ? currentSheet.usedRange : "";

        const chosenRange =
          preferSelection && selRange.includes(":")
            ? selRange
            : usedRange || (selRange.includes(":") ? selRange : rangeInput.trim());

        const readRaw = await bridge.runPageCommand(
          "sheet.read",
          chosenRange ? { range: chosenRange, formatted: false } : {},
        );
        const readData = unwrapCmdPayload(readRaw);
        const values = Array.isArray(readData.values) ? (readData.values as unknown[][]) : [];
        const actualRange = typeof readData.range === "string" ? readData.range : chosenRange;
        if (actualRange) setRangeInput(actualRange);

        const nextCsv = matrixToCsv(values);
        if (!nextCsv) {
          setStatusMsg(
            `La hoja "${sheetName}" aún no tiene celdas con datos en ${actualRange || "el rango usado"}. Puedes cargar el ejemplo o escribir valores en Hormiga.`,
          );
          return;
        }
        setCsvText(nextCsv);
        setStatusMsg(`Sincronizado desde ${sheetName}${actualRange ? ` (${actualRange})` : ""} · ${values.length} filas.`);
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [rangeInput, sessionId],
  );

  const handleExportPng = () => {
    const inst = chartInstanceRef.current;
    if (!inst) return;
    const url = inst.getDataURL({
      type: "png",
      pixelRatio: 2,
      backgroundColor: theme === "nocturne" ? "#161B25" : "#FDFCFA",
    });
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title || "hormiga-echarts").replace(/[^a-zA-Z0-9-_]+/g, "_")}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleSaveToGallery = () => {
    setGallery((prev) => [
      {
        id: `${Date.now()}`,
        title: title.trim() || `Gráfico ${prev.length + 1}`,
        kind,
        option,
      },
      ...prev.slice(0, 7),
    ]);
  };

  return (
    <aside className="ccr-yig-drawer ccr-hor-echarts-drawer" aria-label="Estudio Apache ECharts para Hormiga">
      <div className="ccr-yig-drawer-head">
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <SuiteIcon icon="ph:chart-bar" size={16} />
          <strong>Apache ECharts 5 · Hormiga</strong>
        </div>
        <button
          type="button"
          className="ccr-yig-icon-btn"
          onClick={onClose}
          title="Cerrar Estudio Apache ECharts"
        >
          <SuiteIcon icon="ph:x" size={14} />
        </button>
      </div>

      <div className="ccr-yig-drawer-body">
        <div className="ccr-yig-section-stack">
          <div className="ccr-hor-sync-row">
            <input
              type="text"
              className="ccr-mini-input"
              value={rangeInput}
              onChange={(e) => setRangeInput(e.target.value)}
              placeholder="A1:D5"
              aria-label="Rango de hoja Hormiga"
            />
            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              onClick={() => void readFromSheet(true)}
              disabled={busy}
            >
              <SuiteIcon icon="ph:arrows-clockwise" size={13} />
              <span>{busy ? "Leyendo…" : "Leer hoja"}</span>
            </button>
            <button
              type="button"
              className="ccr-keycap"
              onClick={() => {
                setCsvText(SAMPLE_CSV);
                setStatusMsg("Datos de ejemplo Q1–Q4 cargados.");
              }}
            >
              <span>Ejemplo</span>
            </button>
          </div>

          <div className="ccr-yig-status-note">
            <strong>{activeSheetName}:</strong> {statusMsg}
          </div>

          <div className="ccr-hor-chart-frame">
            <EChartPreview option={option} height={260} instanceRef={chartInstanceRef} />
          </div>

          <div className="ccr-yig-field">
            <div className="ccr-yig-field-row">
              <span>Tipo de gráfico Apache ECharts (10)</span>
            </div>
            <div className="ccr-hor-type-grid">
              {CHART_TYPES.map((ct) => (
                <button
                  key={ct.id}
                  type="button"
                  className="ccr-yig-pill"
                  data-active={kind === ct.id}
                  onClick={() => setKind(ct.id)}
                >
                  <span>{ct.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="ccr-hor-two-col">
            <label className="ccr-yig-field">
              <span>Título del gráfico</span>
              <input
                type="text"
                className="ccr-mini-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="ccr-yig-field">
              <span>Paleta</span>
              <select
                className="ccr-mini-input"
                value={paletteId}
                onChange={(e) => setPaletteId(e.target.value as keyof typeof PALETTES)}
              >
                {Object.entries(PALETTES).map(([id, pal]) => (
                  <option key={id} value={id}>
                    {pal.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ccr-hor-toggles">
            <label className="ccr-yig-check">
              <input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} />
              <span>Curvas suaves</span>
            </label>
            <label className="ccr-yig-check">
              <input type="checkbox" checked={stacked} onChange={(e) => setStacked(e.target.checked)} />
              <span>Apilado</span>
            </label>
            <label className="ccr-yig-check">
              <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
              <span>Etiquetas</span>
            </label>
            <label className="ccr-yig-check">
              <input type="checkbox" checked={transpose} onChange={(e) => setTranspose(e.target.checked)} />
              <span>Transponer</span>
            </label>
            <label className="ccr-yig-check">
              <input type="checkbox" checked={enableZoom} onChange={(e) => setEnableZoom(e.target.checked)} />
              <span>Zoom ejes</span>
            </label>
          </div>

          <label className="ccr-yig-field">
            <div className="ccr-yig-field-row">
              <span>Tabla rápida CSV (sincronizada o editable)</span>
              <small>{parsedTable.categories.length} cat · {parsedTable.series.length} series</small>
            </div>
            <textarea
              className="ccr-mini-input ccr-hor-csv-area"
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              spellCheck={false}
            />
          </label>

          <div className="ccr-hor-action-row">
            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              onClick={handleSaveToGallery}
            >
              <SuiteIcon icon="ph:plus" size={14} />
              <span>Guardar en tablero</span>
            </button>
            <button type="button" className="ccr-keycap" onClick={handleExportPng}>
              <SuiteIcon icon="ph:download-simple" size={14} />
              <span>Exportar PNG 2×</span>
            </button>
          </div>

          {gallery.length > 0 ? (
            <div className="ccr-yig-section-stack" style={{ marginTop: 6 }}>
              <div className="ccr-yig-section-header">
                <span>Tablero de gráficos guardados ({gallery.length})</span>
                <button
                  type="button"
                  className="ccr-yig-link-btn"
                  onClick={() => setGallery([])}
                >
                  Limpiar
                </button>
              </div>
              {gallery.map((card) => (
                <div key={card.id} className="ccr-hor-chart-frame">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <strong style={{ fontSize: 12 }}>{card.title}</strong>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <span className="ccr-kbd">{card.kind}</span>
                      <button
                        type="button"
                        className="ccr-yig-icon-btn"
                        onClick={() => setGallery((prev) => prev.filter((x) => x.id !== card.id))}
                        title="Quitar gráfico"
                      >
                        <SuiteIcon icon="ph:x" size={12} />
                      </button>
                    </div>
                  </div>
                  <EChartPreview option={card.option} height={210} />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
