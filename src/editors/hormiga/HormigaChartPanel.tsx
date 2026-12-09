import * as echarts from "echarts";
import { useEffect, useRef, useState } from "react";
import type { EChartsChartDto, ThemeMode } from "../../lib/types";

interface SingleChartProps {
  chart: EChartsChartDto;
  theme: ThemeMode;
}

function EChartCanvas({ chart, theme }: SingleChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el);
    const isDark = theme === "nocturne";
    const textColor = isDark ? "#EFECE6" : "#14171F";
    const gridColor = isDark ? "rgba(239, 236, 230, 0.14)" : "rgba(20, 23, 31, 0.14)";
    const kindLower = chart.kind.toLowerCase();

    const isPie = kindLower.includes("pie") || kindLower.includes("doughnut");
    const isBarHorizontal = kindLower.startsWith("bar");
    const isArea = kindLower.includes("area");
    const isLine = kindLower.includes("line") || isArea;
    const isScatter = kindLower.includes("scatter");

    const option: echarts.EChartsOption = isPie
      ? {
          backgroundColor: "transparent",
          tooltip: { trigger: "item" },
          legend: { bottom: 0, textStyle: { color: textColor, fontSize: 10 } },
          series: [
            {
              name: chart.series[0]?.name ?? chart.title,
              type: "pie",
              radius: kindLower.includes("doughnut") ? ["42%", "70%"] : "68%",
              data: chart.categories.map((cat, idx) => ({
                name: cat,
                value: chart.series[0]?.values[idx] ?? 0,
              })),
              color: ["#00E599", "#00A8FF", "#FFB000", "#FF5A36", "#8B5CF6"],
            },
          ],
        }
      : {
          backgroundColor: "transparent",
          tooltip: { trigger: isScatter ? "item" : "axis" },
          legend: {
            top: 0,
            textStyle: { color: textColor, fontFamily: "JetBrains Mono", fontSize: 10 },
          },
          grid: { left: 38, right: 14, top: 32, bottom: 26 },
          xAxis: isBarHorizontal
            ? {
                type: "value",
                axisLabel: { color: textColor, fontSize: 10 },
                splitLine: { lineStyle: { color: gridColor } },
              }
            : {
                type: "category",
                data: chart.categories,
                axisLabel: { color: textColor, fontSize: 10 },
                axisLine: { lineStyle: { color: textColor } },
              },
          yAxis: isBarHorizontal
            ? {
                type: "category",
                data: chart.categories,
                axisLabel: { color: textColor, fontSize: 10 },
              }
            : {
                type: "value",
                axisLabel: { color: textColor, fontSize: 10 },
                splitLine: { lineStyle: { color: gridColor } },
              },
          series: chart.series.map((s) => {
            const seriesType = isScatter ? "scatter" : isLine ? "line" : "bar";
            return {
              name: s.name,
              type: seriesType,
              smooth: s.smooth,
              data:
                isScatter && s.x
                  ? s.values.map((v, i) => [s.x?.[i] ?? i, v ?? 0])
                  : s.values,
              itemStyle: { color: s.colorHex },
              areaStyle: isArea ? { opacity: 0.22 } : undefined,
            };
          }),
        };

    instance.setOption(option);

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      instance.dispose();
    };
  }, [chart, theme]);

  return <div ref={containerRef} style={{ width: "100%", height: "200px" }} />;
}

interface HormigaChartPanelProps {
  charts: EChartsChartDto[];
  theme: ThemeMode;
  defaultRange?: string;
  onInsertChart: (range: string, type: string, title: string) => Promise<void>;
}

export function HormigaChartPanel({
  charts,
  theme,
  defaultRange = "A1:C5",
  onInsertChart,
}: HormigaChartPanelProps) {
  const [range, setRange] = useState(defaultRange);
  const [chartType, setChartType] = useState("column");
  const [title, setTitle] = useState("Análisis ECharts");

  useEffect(() => {
    if (defaultRange.includes(":")) {
      setRange(defaultRange);
    }
  }, [defaultRange]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <div className="ccr-rack-block">
        <div className="ccr-section-label">Nuevo Gráfico Apache ECharts</div>
        <div className="ccr-rack-grid">
          <input
            className="ccr-mini-input"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            placeholder="A1:C5"
            aria-label="Rango de datos"
          />
          <select
            className="ccr-mini-input"
            value={chartType}
            onChange={(e) => setChartType(e.target.value)}
            aria-label="Tipo de gráfico"
          >
            <option value="column">Columnas</option>
            <option value="bar">Barras</option>
            <option value="line">Líneas</option>
            <option value="area">Área</option>
            <option value="pie">Pastel</option>
            <option value="scatter">Dispersión</option>
          </select>
        </div>
        <div style={{ display: "flex", gap: "6px" }}>
          <input
            className="ccr-mini-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título del gráfico"
            aria-label="Título del gráfico"
          />
          <button
            type="button"
            className="ccr-keycap ccr-keycap--accent"
            onClick={() => void onInsertChart(range, chartType, title)}
          >
            + Gráfico
          </button>
        </div>
      </div>

      {charts.length === 0 ? (
        <div style={{ fontSize: "12px", color: "var(--text-muted)" }}>
          No hay gráficos en esta hoja. Selecciona un rango de datos (p. ej. A1:C5) y pulsa + Gráfico.
        </div>
      ) : (
        charts.map((chart) => (
          <div
            key={chart.id}
            style={{
              padding: "8px",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-ink)",
              borderTop: "3px solid var(--accent-hormiga)",
              borderRadius: "var(--radius-bezel)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
              <strong style={{ fontSize: "12px" }}>{chart.title}</strong>
              <span className="ccr-kbd">{chart.kind}</span>
            </div>
            <EChartCanvas chart={chart} theme={theme} />
          </div>
        ))
      )}
    </div>
  );
}
