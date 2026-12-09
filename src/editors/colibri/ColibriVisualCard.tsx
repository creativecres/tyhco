import * as echarts from "echarts";
import { useEffect, useMemo, useRef, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import type { ThemeMode } from "../../lib/types";
import { buildColibriEChartOption, buildSparklineOption } from "./colibriCharts";
import { aggregateVisualData, formatBiValue, getBiTheme } from "./colibriEngine";
import type { BiVisual, ColibriProject, CrossFilterState } from "./colibriTypes";

interface ColibriVisualCardProps {
  project: ColibriProject;
  pageId: string;
  visual: BiVisual;
  theme: ThemeMode;
  crossFilter: CrossFilterState | null;
  activeSlicerValues: string[];
  selected: boolean;
  focused: boolean;
  onSelect: () => void;
  onToggleFocus: () => void;
  onCrossFilter: (visual: BiVisual, categoryValue: string) => void;
  onToggleSlicerValue: (visual: BiVisual, value: string | null) => void;
  onChangeSpan: (visualId: string, deltaCol: number) => void;
  onMoveOrder: (visualId: string, dir: -1 | 1) => void;
  onDelete: (visualId: string) => void;
  onExportPng: (title: string, dataUrl: string) => void;
  onEditText?: (visualId: string, text: string) => void;
}

export function ColibriVisualCard({
  project,
  pageId,
  visual,
  theme,
  crossFilter,
  activeSlicerValues,
  selected,
  focused,
  onSelect,
  onToggleFocus,
  onCrossFilter,
  onToggleSlicerValue,
  onChangeSpan,
  onMoveOrder,
  onDelete,
  onExportPng,
  onEditText,
}: ColibriVisualCardProps) {
  const chartElRef = useRef<HTMLDivElement | null>(null);
  const chartInstRef = useRef<echarts.ECharts | null>(null);
  const sparkElRef = useRef<HTMLDivElement | null>(null);
  const sparkInstRef = useRef<echarts.ECharts | null>(null);

  const [tableSortCol, setTableSortCol] = useState<string | null>(null);
  const [tableSortAsc, setTableSortAsc] = useState(false);

  const biTheme = useMemo(() => getBiTheme(project.themeId), [project.themeId]);
  const agg = useMemo(
    () => aggregateVisualData(project, pageId, visual, crossFilter),
    [crossFilter, pageId, project, visual],
  );

  const isEChartVisual =
    visual.kind === "column" ||
    visual.kind === "bar" ||
    visual.kind === "line" ||
    visual.kind === "area" ||
    visual.kind === "pie" ||
    visual.kind === "donut" ||
    visual.kind === "funnel" ||
    visual.kind === "scatter";

  const chartOption = useMemo(() => {
    if (!isEChartVisual) return null;
    return buildColibriEChartOption(visual, agg, biTheme.colors, theme);
  }, [agg, biTheme.colors, isEChartVisual, theme, visual]);

  useEffect(() => {
    if (!isEChartVisual || !chartElRef.current) return;
    const inst = echarts.init(chartElRef.current);
    chartInstRef.current = inst;

    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(chartElRef.current);

    return () => {
      ro.disconnect();
      inst.dispose();
      chartInstRef.current = null;
    };
  }, [isEChartVisual]);

  useEffect(() => {
    const inst = chartInstRef.current;
    if (!inst || !chartOption) return;
    inst.setOption(chartOption, { notMerge: true });
    inst.off("click");
    inst.on("click", (params: { name?: string }) => {
      if (typeof params.name === "string" && params.name.trim()) {
        onCrossFilter(visual, params.name.trim());
      }
    });
  }, [chartOption, onCrossFilter, visual]);

  // Sparkline lifecycle for KPI cards
  useEffect(() => {
    if (visual.kind !== "kpi" || !(visual.showSparkline ?? true) || !sparkElRef.current) return;
    const inst = echarts.init(sparkElRef.current);
    sparkInstRef.current = inst;
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(sparkElRef.current);
    return () => {
      ro.disconnect();
      inst.dispose();
      sparkInstRef.current = null;
    };
  }, [visual.kind, visual.showSparkline]);

  useEffect(() => {
    if (visual.kind !== "kpi" || !(visual.showSparkline ?? true)) return;
    sparkInstRef.current?.setOption(
      buildSparklineOption(agg.sparkline, visual.accentColor || "#9D4EDD"),
      { notMerge: true },
    );
  }, [agg.sparkline, visual.accentColor, visual.kind, visual.showSparkline]);

  const sortedTableRows = useMemo(() => {
    if (visual.kind !== "table") return [];
    const col = tableSortCol ?? visual.valueCol ?? agg.tableColumns[0];
    if (!col) return agg.tableRows;
    return [...agg.tableRows].sort((a, b) => {
      const va = a[col];
      const vb = b[col];
      const na = typeof va === "number" ? va : Number(va);
      const nb = typeof vb === "number" ? vb : Number(vb);
      const cmp =
        Number.isFinite(na) && Number.isFinite(nb)
          ? na - nb
          : String(va ?? "").localeCompare(String(vb ?? ""));
      return tableSortAsc ? cmp : -cmp;
    });
  }, [agg.tableColumns, agg.tableRows, tableSortAsc, tableSortCol, visual.kind, visual.valueCol]);

  const tableMaxVal = useMemo(() => {
    const col = visual.valueCol;
    if (!col) return 0;
    return Math.max(0, ...sortedTableRows.map((r) => Number(r[col]) || 0));
  }, [sortedTableRows, visual.valueCol]);

  const isSourceOfCrossFilter = Boolean(crossFilter && crossFilter.visualId === visual.id);

  const handlePngClick = () => {
    const inst = chartInstRef.current;
    if (!inst) return;
    const dataUrl = inst.getDataURL({
      type: "png",
      pixelRatio: 2,
      backgroundColor: theme === "nocturne" ? "#161B25" : "#FDFCFA",
    });
    onExportPng(visual.title, dataUrl);
  };

  return (
    <article
      className="ccr-col-card"
      data-selected={selected}
      data-kind={visual.kind}
      data-crossfiltered={isSourceOfCrossFilter}
      style={{
        gridColumn: focused || project.mobileLayout ? "1 / -1" : `span ${visual.colSpan}`,
        gridRow: focused ? "span 3" : `span ${visual.rowSpan}`,
        borderTopColor: visual.accentColor || (selected ? "#9D4EDD" : undefined),
      }}
      onClick={(ev) => {
        ev.stopPropagation();
        onSelect();
      }}
    >
      <header className="ccr-col-card-head">
        <div className="ccr-col-card-title-wrap">
          <h3 className="ccr-col-card-title">{visual.title}</h3>
          {visual.subtitle ? <span className="ccr-col-card-sub">{visual.subtitle}</span> : null}
        </div>

        <div className="ccr-col-card-actions" onClick={(e) => e.stopPropagation()}>
          {isSourceOfCrossFilter ? (
            <button
              type="button"
              className="ccr-col-card-chip"
              title="Limpiar selección activa"
              onClick={() => onCrossFilter(visual, crossFilter!.value)}
            >
              <SuiteIcon icon="ph:funnel-simple" size={12} />
              <span>{crossFilter?.value}</span>
              <SuiteIcon icon="ph:x" size={11} />
            </button>
          ) : null}

          {isEChartVisual ? (
            <button
              type="button"
              className="ccr-col-icon-mini"
              title="Exportar gráfico como PNG 2×"
              onClick={handlePngClick}
            >
              <SuiteIcon icon="ph:file-png" size={13} />
            </button>
          ) : null}

          {!project.lockObjects && !focused && !project.mobileLayout ? (
            <>
              <button
                type="button"
                className="ccr-col-icon-mini"
                title="Mover arriba"
                onClick={() => onMoveOrder(visual.id, -1)}
              >
                <SuiteIcon icon="ph:caret-left" size={12} />
              </button>
              <button
                type="button"
                className="ccr-col-icon-mini"
                title="Reducir ancho"
                disabled={visual.colSpan <= 3}
                onClick={() => onChangeSpan(visual.id, -1)}
              >
                <SuiteIcon icon="ph:minus" size={12} />
              </button>
              <button
                type="button"
                className="ccr-col-icon-mini"
                title="Ampliar ancho"
                disabled={visual.colSpan >= 12}
                onClick={() => onChangeSpan(visual.id, 1)}
              >
                <SuiteIcon icon="ph:plus" size={12} />
              </button>
            </>
          ) : null}

          <button
            type="button"
            className="ccr-col-icon-mini"
            title={focused ? "Salir de modo enfoque" : "Modo enfoque"}
            onClick={onToggleFocus}
          >
            <SuiteIcon icon={focused ? "ph:corners-in" : "ph:corners-out"} size={13} />
          </button>

          {!project.lockObjects ? (
            <button
              type="button"
              className="ccr-col-icon-mini ccr-col-icon-mini--danger"
              title="Eliminar objeto visual"
              onClick={() => onDelete(visual.id)}
            >
              <SuiteIcon icon="ph:trash" size={13} />
            </button>
          ) : null}
        </div>
      </header>

      <div className="ccr-col-card-body">
        {visual.kind === "kpi" ? (
          <div className="ccr-col-kpi">
            <div className="ccr-col-kpi-main">
              <div
                className="ccr-col-kpi-val"
                style={{ color: visual.accentColor || "var(--accent-colibri)" }}
              >
                {formatBiValue(agg.kpiValue, visual.format)}
              </div>
              <div className="ccr-col-kpi-meta">
                <span>{agg.rowCount} registros activos</span>
                {crossFilter ? <span className="ccr-col-kpi-tag">Filtrado</span> : null}
              </div>
            </div>
            {(visual.showSparkline ?? true) && agg.sparkline.length > 1 ? (
              <div ref={sparkElRef} className="ccr-col-sparkline" />
            ) : null}
          </div>
        ) : visual.kind === "slicer" ? (
          <div className="ccr-col-slicer" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="ccr-col-slicer-chip"
              data-active={activeSlicerValues.length === 0}
              onClick={() => onToggleSlicerValue(visual, null)}
            >
              Todos ({agg.categories.length})
            </button>
            {agg.categories.map((cat) => {
              const isSelected = activeSlicerValues.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  className="ccr-col-slicer-chip"
                  data-active={isSelected}
                  onClick={() => onToggleSlicerValue(visual, cat)}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        ) : visual.kind === "table" ? (
          <div className="ccr-col-table-wrap">
            <table className="ccr-col-table">
              <thead>
                <tr>
                  {agg.tableColumns.map((col) => (
                    <th key={col}>
                      <button
                        type="button"
                        className="ccr-col-th-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (tableSortCol === col) {
                            setTableSortAsc((v) => !v);
                          } else {
                            setTableSortCol(col);
                            setTableSortAsc(false);
                          }
                        }}
                      >
                        <span>{col}</span>
                        {tableSortCol === col ? (
                          <SuiteIcon icon={tableSortAsc ? "ph:arrow-up" : "ph:arrow-down"} size={11} />
                        ) : null}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedTableRows.slice(0, 60).map((row, rIdx) => {
                  const clickCol = visual.categoryCol || agg.tableColumns[0];
                  const clickVal = clickCol ? String(row[clickCol] ?? "") : "";
                  const isRowActive = Boolean(
                    crossFilter &&
                      crossFilter.visualId === visual.id &&
                      clickCol &&
                      crossFilter.value === clickVal,
                  );
                  return (
                    <tr
                      key={rIdx}
                      data-active={isRowActive}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (clickCol && clickVal) onCrossFilter(visual, clickVal);
                      }}
                    >
                      {agg.tableColumns.map((col) => {
                        const raw = row[col];
                        const isNum = typeof raw === "number";
                        const isBarCol = col === visual.valueCol && isNum && tableMaxVal > 0;
                        return (
                          <td key={col} data-num={isNum}>
                            {isBarCol ? (
                              <div className="ccr-col-td-bar">
                                <span
                                  className="ccr-col-td-bar-fill"
                                  style={{ width: `${Math.min(100, (Number(raw) / tableMaxVal) * 100)}%` }}
                                />
                                <span>{formatBiValue(raw, visual.format)}</span>
                              </div>
                            ) : isNum ? (
                              formatBiValue(raw, col.toLowerCase().includes("pct") ? "percent" : "number")
                            ) : (
                              String(raw ?? "—")
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : visual.kind === "textbox" ? (
          <textarea
            className="ccr-col-textbox"
            value={visual.textContent ?? ""}
            placeholder="Escribe notas o contexto operativo del informe…"
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onEditText?.(visual.id, e.target.value)}
          />
        ) : visual.kind === "shape" ? (
          <div
            className="ccr-col-shape"
            style={{
              borderColor: visual.accentColor || "#9D4EDD",
              background: "var(--accent-colibri-soft)",
            }}
          >
            <SuiteIcon icon="ph:shapes" size={20} />
            <span>{visual.textContent || visual.title}</span>
          </div>
        ) : (
          <div
            ref={chartElRef}
            className="ccr-col-echart-host"
            onClick={(e) => e.stopPropagation()}
          />
        )}
      </div>
    </article>
  );
}
