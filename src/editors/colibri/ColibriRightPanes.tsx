import { useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import type {
  BiAggregation,
  BiFilterRule,
  BiTable,
  BiValueFormat,
  BiVisual,
  BiVisualKind,
  ColibriProject,
  CrossFilterState,
} from "./colibriTypes";

const VISUAL_CATALOG: ReadonlyArray<{ kind: BiVisualKind; label: string; icon: string }> = [
  { kind: "column", label: "Columnas", icon: "ph:chart-bar" },
  { kind: "bar", label: "Barras", icon: "ph:chart-bar-horizontal" },
  { kind: "line", label: "Líneas", icon: "ph:chart-line" },
  { kind: "area", label: "Áreas", icon: "ph:presentation-chart" },
  { kind: "pie", label: "Pastel", icon: "ph:chart-pie" },
  { kind: "donut", label: "Dona", icon: "ph:chart-donut" },
  { kind: "funnel", label: "Embudo", icon: "ph:funnel" },
  { kind: "scatter", label: "Dispersión", icon: "ph:chart-scatter" },
  { kind: "kpi", label: "Tarjeta KPI", icon: "ph:lightning" },
  { kind: "slicer", label: "Segmentador", icon: "ph:funnel-simple" },
  { kind: "table", label: "Tabla", icon: "ph:table" },
  { kind: "textbox", label: "Texto", icon: "ph:text-t" },
  { kind: "shape", label: "Forma", icon: "ph:shapes" },
];

interface ColibriRightPanesProps {
  project: ColibriProject;
  activePageId: string;
  selectedVisual: BiVisual | null;
  crossFilter: CrossFilterState | null;
  filtersOpen: boolean;
  vizOpen: boolean;
  dataOpen: boolean;
  onTogglePane: (pane: "filters" | "viz" | "data") => void;
  onSelectOrInsertKind: (kind: BiVisualKind) => void;
  onUpdateVisual: (visualId: string, patch: Partial<BiVisual>) => void;
  onAddFilter: (rule: Omit<BiFilterRule, "id">) => void;
  onToggleFilter: (filterId: string) => void;
  onDeleteFilter: (filterId: string) => void;
  onClearCrossFilter: () => void;
  onQuickAssignField: (tableId: string, colName: string, role: "category" | "value") => void;
  onQuickAssignMeasure: (measureId: string, tableId: string) => void;
}

export function ColibriRightPanes({
  project,
  activePageId,
  selectedVisual,
  crossFilter,
  filtersOpen,
  vizOpen,
  dataOpen,
  onTogglePane,
  onSelectOrInsertKind,
  onUpdateVisual,
  onAddFilter,
  onToggleFilter,
  onDeleteFilter,
  onClearCrossFilter,
  onQuickAssignField,
  onQuickAssignMeasure,
}: ColibriRightPanesProps) {
  const [vizSubTab, setVizSubTab] = useState<"build" | "format">("build");
  const [dataSearch, setDataSearch] = useState("");
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});

  // Quick filter creation state
  const firstTable: BiTable | undefined =
    project.tables.find((t) => t.id === selectedVisual?.tableId) ?? project.tables[0];
  const [fScope, setFScope] = useState<"page" | "report" | "visual">("page");
  const [fCol, setFCol] = useState(firstTable?.columns[0]?.name ?? "");
  const [fVal, setFVal] = useState("");
  const [fOp, setFOp] = useState<BiFilterRule["operator"]>("contains");

  const visualTable =
    project.tables.find((t) => t.id === selectedVisual?.tableId) ?? project.tables[0] ?? null;

  const visibleFilters = project.filters.filter(
    (f) =>
      f.scope === "report" ||
      (f.scope === "page" && f.pageId === activePageId) ||
      (f.scope === "visual" && f.visualId === selectedVisual?.id),
  );

  return (
    <div className="ccr-col-right-dock">
      {/* 1. Filtros Pane */}
      <div className="ccr-col-pane" data-open={filtersOpen}>
        {filtersOpen ? (
          <div className="ccr-col-pane-content" style={{ width: 228 }}>
            <div className="ccr-col-pane-head">
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <SuiteIcon icon="ph:funnel" size={14} />
                <strong>Filtros</strong>
              </div>
              <button
                type="button"
                className="ccr-col-icon-mini"
                onClick={() => onTogglePane("filters")}
                title="Contraer panel Filtros"
              >
                <SuiteIcon icon="ph:caret-right" size={13} />
              </button>
            </div>

            <div className="ccr-col-pane-scroll">
              {crossFilter ? (
                <div className="ccr-col-cf-banner">
                  <div>
                    <small>Filtrado cruzado vivo</small>
                    <strong>
                      {crossFilter.column} = {crossFilter.value}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="ccr-col-icon-mini"
                    onClick={onClearCrossFilter}
                    title="Limpiar filtro cruzado"
                  >
                    <SuiteIcon icon="ph:x" size={12} />
                  </button>
                </div>
              ) : null}

              {firstTable ? (
                <div className="ccr-yig-callout">
                  <div className="ccr-yig-section-header">
                    <span>Nuevo filtro</span>
                  </div>
                  <select
                    className="ccr-mini-select"
                    value={fScope}
                    onChange={(e) => setFScope(e.target.value as "page" | "report" | "visual")}
                  >
                    <option value="page">En esta página</option>
                    <option value="report">En todo el informe</option>
                    {selectedVisual ? <option value="visual">Solo este visual</option> : null}
                  </select>
                  <select
                    className="ccr-mini-select"
                    value={fCol || firstTable.columns[0]?.name || ""}
                    onChange={(e) => setFCol(e.target.value)}
                  >
                    {firstTable.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {firstTable.name}[{c.name}]
                      </option>
                    ))}
                  </select>
                  <select
                    className="ccr-mini-select"
                    value={fOp}
                    onChange={(e) => setFOp(e.target.value as BiFilterRule["operator"])}
                  >
                    <option value="contains">Contiene texto</option>
                    <option value="eq">Es igual a</option>
                    <option value="gt">Mayor que (&gt;)</option>
                    <option value="lt">Menor que (&lt;)</option>
                  </select>
                  <div style={{ display: "flex", gap: 4 }}>
                    <input
                      type="text"
                      className="ccr-mini-input"
                      style={{ flex: 1, minWidth: 0 }}
                      value={fVal}
                      onChange={(e) => setFVal(e.target.value)}
                      placeholder="Valor…"
                    />
                    <button
                      type="button"
                      className="ccr-keycap ccr-keycap--accent"
                      onClick={() => {
                        const targetCol = fCol || firstTable.columns[0]?.name;
                        if (!targetCol || !fVal.trim()) return;
                        onAddFilter({
                          scope: fScope,
                          pageId: fScope === "page" ? activePageId : undefined,
                          visualId: fScope === "visual" ? selectedVisual?.id : undefined,
                          tableId: firstTable.id,
                          column: targetCol,
                          operator: fOp,
                          values: [fVal.trim()],
                          numValue: Number.isFinite(Number(fVal)) ? Number(fVal) : undefined,
                          enabled: true,
                        });
                        setFVal("");
                      }}
                    >
                      <SuiteIcon icon="ph:plus" size={12} />
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="ccr-yig-section-header" style={{ marginTop: 4 }}>
                <span>Filtros activos ({visibleFilters.length})</span>
              </div>

              {visibleFilters.length === 0 ? (
                <small style={{ color: "var(--text-muted)", fontSize: 11.5 }}>
                  Haz clic en cualquier gráfico o usa el formulario de arriba para filtrar el lienzo.
                </small>
              ) : (
                visibleFilters.map((f) => (
                  <div key={f.id} className="ccr-col-filter-card" data-enabled={f.enabled}>
                    <div className="ccr-col-filter-card-top">
                      <label className="ccr-yig-check">
                        <input
                          type="checkbox"
                          checked={f.enabled}
                          onChange={() => onToggleFilter(f.id)}
                        />
                        <strong>{f.column}</strong>
                      </label>
                      <button
                        type="button"
                        className="ccr-col-icon-mini ccr-col-icon-mini--danger"
                        onClick={() => onDeleteFilter(f.id)}
                        title="Quitar filtro"
                      >
                        <SuiteIcon icon="ph:trash" size={11} />
                      </button>
                    </div>
                    <small>
                      {f.scope === "report" ? "Informe" : f.scope === "page" ? "Página" : "Visual"} ·{" "}
                      {f.operator === "gt"
                        ? `> ${f.numValue}`
                        : f.operator === "lt"
                          ? `< ${f.numValue}`
                          : f.values.join(", ")}
                    </small>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="ccr-col-pane-tab-collapsed"
            onClick={() => onTogglePane("filters")}
            title="Expandir Filtros"
          >
            <SuiteIcon icon="ph:caret-left" size={12} />
            <SuiteIcon icon="ph:funnel" size={14} />
            <span>Filtros</span>
          </button>
        )}
      </div>

      {/* 2. Visualizaciones Pane */}
      <div className="ccr-col-pane" data-open={vizOpen}>
        {vizOpen ? (
          <div className="ccr-col-pane-content" style={{ width: 256 }}>
            <div className="ccr-col-pane-head">
              <strong>Visualizaciones</strong>
              <button
                type="button"
                className="ccr-col-icon-mini"
                onClick={() => onTogglePane("viz")}
                title="Contraer panel Visualizaciones"
              >
                <SuiteIcon icon="ph:caret-right" size={13} />
              </button>
            </div>

            <div className="ccr-col-viz-mode-tabs">
              <button
                type="button"
                data-active={vizSubTab === "build"}
                onClick={() => setVizSubTab("build")}
              >
                <SuiteIcon icon="ph:chart-bar" size={13} />
                <span>Compilar visual</span>
              </button>
              <button
                type="button"
                data-active={vizSubTab === "format"}
                onClick={() => setVizSubTab("format")}
              >
                <SuiteIcon icon="ph:paint-bucket" size={13} />
                <span>Formato</span>
              </button>
            </div>

            <div className="ccr-col-pane-scroll">
              {vizSubTab === "build" ? (
                <>
                  <div className="ccr-col-viz-grid">
                    {VISUAL_CATALOG.map((item) => {
                      const active = selectedVisual?.kind === item.kind;
                      return (
                        <button
                          key={item.kind}
                          type="button"
                          className="ccr-col-viz-tile"
                          data-active={active}
                          onClick={() => onSelectOrInsertKind(item.kind)}
                          title={
                            selectedVisual
                              ? `Cambiar visual seleccionado a ${item.label}`
                              : `Insertar ${item.label}`
                          }
                        >
                          <SuiteIcon icon={item.icon} size={17} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {selectedVisual && visualTable ? (
                    <div className="ccr-col-wells">
                      <div className="ccr-yig-section-header">
                        <span>Campos del visual</span>
                      </div>

                      <label className="ccr-yig-field">
                        <span>Tabla de origen</span>
                        <select
                          value={selectedVisual.tableId}
                          onChange={(e) => {
                            const tbl = project.tables.find((t) => t.id === e.target.value);
                            onUpdateVisual(selectedVisual.id, {
                              tableId: e.target.value,
                              categoryCol: tbl?.columns.find((c) => c.type === "text")?.name ?? tbl?.columns[0]?.name,
                              valueCol: tbl?.columns.find((c) => c.type === "number")?.name ?? tbl?.columns[0]?.name,
                              measureId: undefined,
                            });
                          }}
                        >
                          {project.tables.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {selectedVisual.kind !== "textbox" && selectedVisual.kind !== "shape" ? (
                        <>
                          <label className="ccr-yig-field">
                            <span>{selectedVisual.kind === "scatter" ? "Eje X" : "Eje / Categoría"}</span>
                            <select
                              value={selectedVisual.categoryCol ?? ""}
                              onChange={(e) =>
                                onUpdateVisual(selectedVisual.id, {
                                  categoryCol: e.target.value || undefined,
                                })
                              }
                            >
                              <option value="">(Sin categoría)</option>
                              {visualTable.columns.map((c) => (
                                <option key={c.name} value={c.name}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="ccr-yig-field">
                            <span>Medida del modelo (opcional)</span>
                            <select
                              value={selectedVisual.measureId ?? ""}
                              onChange={(e) => {
                                const mId = e.target.value || undefined;
                                const mObj = project.measures.find((m) => m.id === mId);
                                onUpdateVisual(selectedVisual.id, {
                                  measureId: mId,
                                  format: mObj?.format ?? selectedVisual.format,
                                });
                              }}
                            >
                              <option value="">(Usar columna numérica)</option>
                              {project.measures.map((m) => (
                                <option key={m.id} value={m.id}>
                                  Σ {m.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          {!selectedVisual.measureId ? (
                            <>
                              <label className="ccr-yig-field">
                                <span>{selectedVisual.kind === "scatter" ? "Eje Y" : "Valor numérico"}</span>
                                <select
                                  value={selectedVisual.valueCol ?? ""}
                                  onChange={(e) =>
                                    onUpdateVisual(selectedVisual.id, {
                                      valueCol: e.target.value || undefined,
                                      valueCols: e.target.value ? [e.target.value] : undefined,
                                    })
                                  }
                                >
                                  <option value="">(Conteo de filas)</option>
                                  {visualTable.columns.map((c) => (
                                    <option key={c.name} value={c.name}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="ccr-yig-field">
                                <span>Agregación</span>
                                <select
                                  value={selectedVisual.aggregation}
                                  onChange={(e) =>
                                    onUpdateVisual(selectedVisual.id, {
                                      aggregation: e.target.value as BiAggregation,
                                    })
                                  }
                                >
                                  <option value="sum">Suma (SUM)</option>
                                  <option value="avg">Promedio (AVG)</option>
                                  <option value="count">Conteo (COUNT)</option>
                                  <option value="distinct">Distintos (DISTINCT)</option>
                                  <option value="min">Mínimo (MIN)</option>
                                  <option value="max">Máximo (MAX)</option>
                                </select>
                              </label>
                            </>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  ) : (
                    <div className="ccr-yig-status-note">
                      Selecciona un objeto visual del lienzo o haz clic en un ícono arriba para añadir uno nuevo.
                    </div>
                  )}
                </>
              ) : selectedVisual ? (
                <div className="ccr-yig-section-stack">
                  <label className="ccr-yig-field">
                    <span>Título del visual</span>
                    <input
                      type="text"
                      className="ccr-mini-input"
                      value={selectedVisual.title}
                      onChange={(e) => onUpdateVisual(selectedVisual.id, { title: e.target.value })}
                    />
                  </label>
                  <label className="ccr-yig-field">
                    <span>Subtítulo</span>
                    <input
                      type="text"
                      className="ccr-mini-input"
                      value={selectedVisual.subtitle ?? ""}
                      onChange={(e) => onUpdateVisual(selectedVisual.id, { subtitle: e.target.value })}
                    />
                  </label>
                  <label className="ccr-yig-field">
                    <span>Formato numérico</span>
                    <select
                      value={selectedVisual.format}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, { format: e.target.value as BiValueFormat })
                      }
                    >
                      <option value="number">Estándar</option>
                      <option value="currency">Moneda (₡)</option>
                      <option value="compact">Compacto (K / M)</option>
                      <option value="percent">Porcentaje (%)</option>
                    </select>
                  </label>
                  <div className="ccr-hor-two-col">
                    <label className="ccr-yig-field">
                      <span>Ancho (3–12 cols)</span>
                      <input
                        type="number"
                        className="ccr-mini-input"
                        min={3}
                        max={12}
                        value={selectedVisual.colSpan}
                        onChange={(e) =>
                          onUpdateVisual(selectedVisual.id, {
                            colSpan: Math.max(3, Math.min(12, Number(e.target.value) || 6)),
                          })
                        }
                      />
                    </label>
                    <label className="ccr-yig-field">
                      <span>Alto (1–3 filas)</span>
                      <input
                        type="number"
                        className="ccr-mini-input"
                        min={1}
                        max={3}
                        value={selectedVisual.rowSpan}
                        onChange={(e) =>
                          onUpdateVisual(selectedVisual.id, {
                            rowSpan: Math.max(1, Math.min(3, Number(e.target.value) || 2)),
                          })
                        }
                      />
                    </label>
                  </div>

                  <label className="ccr-yig-check">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedVisual.showLabels)}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, { showLabels: e.target.checked })
                      }
                    />
                    <span>Etiquetas de datos</span>
                  </label>
                  <label className="ccr-yig-check">
                    <input
                      type="checkbox"
                      checked={selectedVisual.smooth ?? true}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, { smooth: e.target.checked })
                      }
                    />
                    <span>Curva suavizada</span>
                  </label>
                  <label className="ccr-yig-check">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedVisual.stacked)}
                      onChange={(e) =>
                        onUpdateVisual(selectedVisual.id, { stacked: e.target.checked })
                      }
                    />
                    <span>Apilar series</span>
                  </label>
                </div>
              ) : (
                <div className="ccr-yig-status-note">Selecciona un visual para ajustar su formato.</div>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="ccr-col-pane-tab-collapsed"
            onClick={() => onTogglePane("viz")}
            title="Expandir Visualizaciones"
          >
            <SuiteIcon icon="ph:caret-left" size={12} />
            <SuiteIcon icon="ph:chart-bar" size={14} />
            <span>Visualizaciones</span>
          </button>
        )}
      </div>

      {/* 3. Datos Pane */}
      <div className="ccr-col-pane" data-open={dataOpen}>
        {dataOpen ? (
          <div className="ccr-col-pane-content" style={{ width: 224 }}>
            <div className="ccr-col-pane-head">
              <strong>Datos</strong>
              <button
                type="button"
                className="ccr-col-icon-mini"
                onClick={() => onTogglePane("data")}
                title="Contraer panel Datos"
              >
                <SuiteIcon icon="ph:caret-right" size={13} />
              </button>
            </div>

            <div className="ccr-col-pane-scroll">
              <div className="ccr-yig-search-row">
                <SuiteIcon icon="ph:magnifying-glass" size={13} />
                <input
                  type="search"
                  value={dataSearch}
                  onChange={(e) => setDataSearch(e.target.value)}
                  placeholder="Buscar campo o medida…"
                />
              </div>

              {project.tables.length === 0 ? (
                <div className="ccr-yig-status-note" style={{ marginTop: 8 }}>
                  Aún no hay tablas cargadas. Usa “Obtener datos” en la cinta superior.
                </div>
              ) : (
                <div className="ccr-col-tree">
                  {project.tables.map((tbl) => {
                    const isExpanded = expandedTables[tbl.id] ?? true;
                    const q = dataSearch.trim().toLowerCase();
                    const cols = q
                      ? tbl.columns.filter((c) => c.name.toLowerCase().includes(q))
                      : tbl.columns;
                    const tblMeasures = project.measures.filter(
                      (m) => m.tableId === tbl.id && (!q || m.name.toLowerCase().includes(q)),
                    );

                    return (
                      <div key={tbl.id} className="ccr-col-tree-table">
                        <button
                          type="button"
                          className="ccr-col-tree-table-btn"
                          onClick={() =>
                            setExpandedTables((prev) => ({ ...prev, [tbl.id]: !isExpanded }))
                          }
                        >
                          <SuiteIcon icon={isExpanded ? "ph:caret-down" : "ph:caret-right"} size={12} />
                          <SuiteIcon icon="ph:table" size={13} />
                          <span>{tbl.name}</span>
                        </button>

                        {isExpanded ? (
                          <div className="ccr-col-tree-fields">
                            {tblMeasures.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                className="ccr-col-tree-field"
                                data-measure="true"
                                title={`Asignar medida Σ ${m.name} al visual activo`}
                                onClick={() => onQuickAssignMeasure(m.id, tbl.id)}
                              >
                                <SuiteIcon icon="ph:calculator" size={12} />
                                <span>{m.name}</span>
                              </button>
                            ))}
                            {cols.map((col) => (
                              <button
                                key={col.name}
                                type="button"
                                className="ccr-col-tree-field"
                                title={`Asignar ${tbl.name}[${col.name}] al visual activo`}
                                onClick={() =>
                                  onQuickAssignField(
                                    tbl.id,
                                    col.name,
                                    col.type === "number" ? "value" : "category",
                                  )
                                }
                              >
                                <span className="ccr-col-tree-sym">
                                  {col.type === "number" ? "Σ" : col.calculatedExpr ? "fx" : "·"}
                                </span>
                                <span>{col.name}</span>
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="ccr-col-pane-tab-collapsed"
            onClick={() => onTogglePane("data")}
            title="Expandir Datos"
          >
            <SuiteIcon icon="ph:caret-left" size={12} />
            <SuiteIcon icon="ph:database" size={14} />
            <span>Datos</span>
          </button>
        )}
      </div>
    </div>
  );
}
