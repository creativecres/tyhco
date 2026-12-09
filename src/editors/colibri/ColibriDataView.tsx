import { useMemo, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import { formatBiValue } from "./colibriEngine";
import type { BiColumn, BiMeasure, BiTable, BiValueFormat } from "./colibriTypes";

interface ColibriDataViewProps {
  tables: BiTable[];
  measures: BiMeasure[];
  selectedTableId: string;
  onSelectTable: (tableId: string) => void;
  onAddCalculatedColumn: (tableId: string, colName: string, expression: string) => string | null;
  onAddMeasure: (tableId: string, name: string, expression: string, format: BiValueFormat) => string | null;
  onOpenImport: () => void;
}

function colTypeCode(col: BiColumn): string {
  if (col.calculatedExpr) return "fx";
  if (col.type === "number") return "123";
  if (col.type === "date") return "FEC";
  if (col.type === "boolean") return "V/F";
  return "ABC";
}

export function ColibriDataView({
  tables,
  measures,
  selectedTableId,
  onSelectTable,
  onAddCalculatedColumn,
  onAddMeasure,
  onOpenImport,
}: ColibriDataViewProps) {
  const activeTable = tables.find((t) => t.id === selectedTableId) ?? tables[0] ?? null;

  const [exprMode, setExprMode] = useState<"column" | "measure">("column");
  const [exprName, setExprName] = useState("IngresoNeto");
  const [exprFormula, setExprFormula] = useState("ROUND([IngresoCRC] * ([MargenPct] / 100), 0)");
  const [measureFormat, setMeasureFormat] = useState<BiValueFormat>("number");
  const [exprStatus, setExprStatus] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const filteredRows = useMemo(() => {
    if (!activeTable) return [];
    const q = searchText.trim().toLowerCase();
    let rows = activeTable.rows;
    if (q) {
      rows = rows.filter((r) =>
        activeTable.columns.some((c) => String(r[c.name] ?? "").toLowerCase().includes(q)),
      );
    }
    if (sortCol) {
      rows = [...rows].sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        const na = typeof va === "number" ? va : Number(va);
        const nb = typeof vb === "number" ? vb : Number(vb);
        const cmp =
          Number.isFinite(na) && Number.isFinite(nb)
            ? na - nb
            : String(va ?? "").localeCompare(String(vb ?? ""));
        return sortAsc ? cmp : -cmp;
      });
    }
    return rows;
  }, [activeTable, searchText, sortAsc, sortCol]);

  const handleCommitFormula = () => {
    if (!activeTable) return;
    const name = exprName.trim();
    const formula = exprFormula.trim();
    if (!name || !formula) {
      setExprStatus("Escribe nombre y expresión antes de aplicar.");
      return;
    }
    const err =
      exprMode === "column"
        ? onAddCalculatedColumn(activeTable.id, name, formula)
        : onAddMeasure(activeTable.id, name, formula, measureFormat);
    if (err) {
      setExprStatus(`Error: ${err}`);
    } else {
      setExprStatus(
        exprMode === "column"
          ? `Columna calculada '${name}' añadida a ${activeTable.name}.`
          : `Medida determinista '${name}' registrada en ${activeTable.name}.`,
      );
    }
  };

  if (!activeTable) {
    return (
      <div className="ccr-col-empty-stage">
        <SuiteIcon icon="ph:table" size={34} />
        <h3>Sin tablas en el modelo de datos</h3>
        <p>Importa un archivo CSV, JSON o una tabla viva desde Hormiga para inspeccionar filas y crear fórmulas.</p>
        <button type="button" className="ccr-keycap ccr-keycap--accent" onClick={onOpenImport}>
          <SuiteIcon icon="ph:database" size={14} />
          <span>Obtener datos</span>
        </button>
      </div>
    );
  }

  return (
    <div className="ccr-col-data-view">
      <div className="ccr-col-formula-bar">
        <div className="ccr-col-formula-controls">
          <select
            className="ccr-mini-select"
            value={exprMode}
            onChange={(e) => {
              const next = e.target.value as "column" | "measure";
              setExprMode(next);
              if (next === "measure") {
                setExprName("MargenPromedio");
                setExprFormula("AVG(Ventas[MargenPct])");
              } else {
                setExprName("IngresoNeto");
                setExprFormula("ROUND([IngresoCRC] * ([MargenPct] / 100), 0)");
              }
            }}
            aria-label="Tipo de cálculo"
          >
            <option value="column">Nueva columna (fx)</option>
            <option value="measure">Nueva medida (Σ)</option>
          </select>

          <input
            type="text"
            className="ccr-mini-input"
            style={{ width: 155 }}
            value={exprName}
            onChange={(e) => setExprName(e.target.value)}
            placeholder="Nombre"
          />

          {exprMode === "measure" ? (
            <select
              className="ccr-mini-select"
              value={measureFormat}
              onChange={(e) => setMeasureFormat(e.target.value as BiValueFormat)}
              aria-label="Formato de medida"
            >
              <option value="number">Número</option>
              <option value="currency">Moneda (₡)</option>
              <option value="percent">Porcentaje (%)</option>
              <option value="compact">Compacto</option>
            </select>
          ) : null}

          <span className="ccr-col-eq">=</span>

          <input
            type="text"
            className="ccr-mini-input ccr-col-formula-input"
            value={exprFormula}
            onChange={(e) => setExprFormula(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCommitFormula();
            }}
            placeholder="Ej: [IngresoCRC] / [Unidades]  o  SUM(Ventas[IngresoCRC])"
          />

          <button
            type="button"
            className="ccr-keycap ccr-keycap--accent"
            onClick={handleCommitFormula}
            title="Aplicar expresión determinista al modelo"
          >
            <SuiteIcon icon="ph:check" size={14} />
            <span>Aplicar</span>
          </button>
        </div>
        {exprStatus ? <div className="ccr-col-formula-status">{exprStatus}</div> : null}
      </div>

      <div className="ccr-col-data-subbar">
        <div className="ccr-col-table-pills" role="tablist" aria-label="Tablas del modelo">
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              className="ccr-yig-pill"
              data-active={t.id === activeTable.id}
              onClick={() => {
                onSelectTable(t.id);
                setSortCol(null);
              }}
            >
              <SuiteIcon icon="ph:table" size={13} />
              <span>{t.name}</span>
              <span className="ccr-col-count-chip">{t.rows.length}</span>
            </button>
          ))}
        </div>

        <div className="ccr-yig-bar-group">
          <div className="ccr-yig-search-row" style={{ width: 220 }}>
            <SuiteIcon icon="ph:magnifying-glass" size={13} />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Buscar en filas…"
            />
          </div>
          <span className="ccr-col-mono-tag">
            {filteredRows.length} / {activeTable.rows.length} filas · {activeTable.columns.length} cols
          </span>
        </div>
      </div>

      <div className="ccr-col-grid-scroll">
        <table className="ccr-col-grid-table">
          <thead>
            <tr>
              <th className="ccr-col-row-idx">#</th>
              {activeTable.columns.map((col) => (
                <th key={col.name}>
                  <button
                    type="button"
                    className="ccr-col-th-btn"
                    onClick={() => {
                      if (sortCol === col.name) {
                        setSortAsc((v) => !v);
                      } else {
                        setSortCol(col.name);
                        setSortAsc(true);
                      }
                    }}
                  >
                    <span className="ccr-col-type-pill" data-fx={Boolean(col.calculatedExpr)}>
                      {colTypeCode(col)}
                    </span>
                    <span>{col.name}</span>
                    {sortCol === col.name ? (
                      <SuiteIcon icon={sortAsc ? "ph:arrow-up" : "ph:arrow-down"} size={11} />
                    ) : null}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row, idx) => (
              <tr key={idx}>
                <td className="ccr-col-row-idx">{idx + 1}</td>
                {activeTable.columns.map((col) => {
                  const raw = row[col.name];
                  const isNum = typeof raw === "number";
                  return (
                    <td key={col.name} data-num={isNum}>
                      {isNum
                        ? formatBiValue(raw, col.name.toLowerCase().includes("pct") ? "percent" : "number")
                        : raw === null || raw === undefined
                          ? "—"
                          : String(raw)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {measures.filter((m) => m.tableId === activeTable.id).length > 0 ? (
        <div className="ccr-col-measures-strip">
          <span>Medidas de {activeTable.name}:</span>
          {measures
            .filter((m) => m.tableId === activeTable.id)
            .map((m) => (
              <span key={m.id} className="ccr-col-measure-badge" title={m.expression}>
                <SuiteIcon icon="ph:sigma" size={12} />
                <strong>{m.name}</strong>
                <code>{m.expression}</code>
              </span>
            ))}
        </div>
      ) : null}
    </div>
  );
}
