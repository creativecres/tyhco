import { useMemo, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import { formatBiValue, runColibriQuery, type QueryExecutionResult } from "./colibriEngine";
import type { BiQueryTab, BiTable, ColibriProject } from "./colibriTypes";

interface ColibriQueryViewProps {
  project: ColibriProject;
  onUpdateQueryCode: (queryId: string, code: string) => void;
  onAddQueryTab: () => void;
  onMaterializeTable: (tableName: string, cols: string[], rows: BiTable["rows"]) => void;
}

export function ColibriQueryView({
  project,
  onUpdateQueryCode,
  onAddQueryTab,
  onMaterializeTable,
}: ColibriQueryViewProps) {
  const [activeQueryId, setActiveQueryId] = useState<string>(project.queries[0]?.id ?? "");
  const [result, setResult] = useState<QueryExecutionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeQuery: BiQueryTab | null =
    project.queries.find((q) => q.id === activeQueryId) ?? project.queries[0] ?? null;

  const lineCount = useMemo(() => {
    const lines = (activeQuery?.code ?? "").split(/\r?\n/).length;
    return Math.max(8, lines);
  }, [activeQuery?.code]);

  const handleRun = () => {
    if (!activeQuery) return;
    try {
      const res = runColibriQuery(project, activeQuery.code);
      setResult(res);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const applySnippet = (snippet: string) => {
    if (!activeQuery) return;
    onUpdateQueryCode(activeQuery.id, snippet);
    setErrorMsg(null);
  };

  const defaultTableName = project.tables[0]?.name ?? "Ventas";
  const firstTextCol =
    project.tables[0]?.columns.find((c) => c.type === "text")?.name ??
    project.tables[0]?.columns[0]?.name ??
    "Categoria";
  const firstNumCol =
    project.tables[0]?.columns.find((c) => c.type === "number")?.name ??
    project.tables[0]?.columns[0]?.name ??
    "Unidades";

  const handleExportCsv = () => {
    if (!result) return;
    const header = result.columns.join(",");
    const body = result.rows
      .map((r) =>
        result.columns
          .map((c) => {
            const v = String(r[c] ?? "");
            return v.includes(",") ? `"${v.replace(/"/g, '""')}"` : v;
          })
          .join(","),
      )
      .join("\n");
    const blob = new Blob([`${header}\n${body}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(activeQuery?.name ?? "consulta").replace(/[^a-zA-Z0-9_-]/g, "_")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="ccr-col-query-view">
      <div className="ccr-col-query-notice">
        <SuiteIcon icon="ph:code" size={14} />
        <span>
          Motor local determinista de consultas sobre el modelo en memoria. Las consultas se guardan dentro del proyecto{" "}
          <code>.ccrbi.json</code>.
        </span>
      </div>

      <div className="ccr-col-query-toolbar">
        <div className="ccr-yig-bar-group">
          <button
            type="button"
            className="ccr-keycap ccr-keycap--accent"
            style={{ "--accent-active": "#9D4EDD" } as React.CSSProperties}
            onClick={handleRun}
          >
            <SuiteIcon icon="ph:play" size={14} />
            <span>Ejecutar (Ctrl+Enter)</span>
          </button>

          <button
            type="button"
            className="ccr-keycap"
            onClick={() =>
              applySnippet(
                `// Agrupación determinista por columna\nEVALUATE SUMMARIZE(\n  ${defaultTableName},\n  [${firstTextCol}],\n  "Total", SUM([${firstNumCol}]),\n  "Promedio", AVG([${firstNumCol}])\n)`,
              )
            }
          >
            <span>SUMMARIZE</span>
          </button>
          <button
            type="button"
            className="ccr-keycap"
            onClick={() =>
              applySnippet(
                `// Top 10 filas ordenadas\nEVALUATE TOPN(10, ${defaultTableName}, [${firstNumCol}], DESC)`,
              )
            }
          >
            <span>TOPN</span>
          </button>
          <button
            type="button"
            className="ccr-keycap"
            onClick={() =>
              applySnippet(
                `// Filtrado tabular determinista\nEVALUATE FILTER(${defaultTableName}, [${firstNumCol}] > 0)`,
              )
            }
          >
            <span>FILTER</span>
          </button>
          <button
            type="button"
            className="ccr-keycap"
            onClick={() => applySnippet(`// Evaluar todas las medidas del modelo\nEVALUATE MEASURES`)}
          >
            <span>MEASURES</span>
          </button>
        </div>

        <div className="ccr-yig-bar-group">
          {result ? (
            <>
              <button
                type="button"
                className="ccr-keycap"
                onClick={() =>
                  onMaterializeTable(
                    `Consulta_${project.queries.length}`,
                    result.columns,
                    result.rows.map((r) => {
                      const clean: BiTable["rows"][number] = {};
                      for (const col of result.columns) {
                        clean[col] = r[col] ?? null;
                      }
                      return clean;
                    }),
                  )
                }
              >
                <SuiteIcon icon="ph:table" size={14} />
                <span>Guardar como tabla</span>
              </button>
              <button type="button" className="ccr-keycap" onClick={handleExportCsv}>
                <SuiteIcon icon="ph:file-csv" size={14} />
                <span>CSV</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="ccr-col-query-editor-wrap">
        <div className="ccr-col-query-gutter" aria-hidden="true">
          {Array.from({ length: lineCount }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <textarea
          className="ccr-col-query-textarea"
          value={activeQuery?.code ?? ""}
          onChange={(e) => {
            if (activeQuery) onUpdateQueryCode(activeQuery.id, e.target.value);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              handleRun();
            }
          }}
          spellCheck={false}
          aria-label="Editor de consultas deterministas Colibrí"
        />
      </div>

      <div className="ccr-col-query-results">
        <div className="ccr-col-query-results-head">
          <strong>Resultados</strong>
          {result ? (
            <span className="ccr-col-mono-tag">
              {result.summary} · {result.durationMs} ms
            </span>
          ) : null}
        </div>

        {errorMsg ? (
          <div className="ccr-col-query-error">
            <SuiteIcon icon="ph:warning-circle" size={16} />
            <span>{errorMsg}</span>
          </div>
        ) : !result ? (
          <div className="ccr-col-empty-note">
            <SuiteIcon icon="ph:table" size={28} />
            <p>Los resultados de la consulta se mostrarán aquí al pulsar Ejecutar.</p>
          </div>
        ) : (
          <div className="ccr-col-grid-scroll">
            <table className="ccr-col-grid-table">
              <thead>
                <tr>
                  <th className="ccr-col-row-idx">#</th>
                  {result.columns.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td className="ccr-col-row-idx">{rIdx + 1}</td>
                    {result.columns.map((col) => {
                      const raw = row[col];
                      const isNum = typeof raw === "number";
                      return (
                        <td key={col} data-num={isNum}>
                          {isNum ? formatBiValue(raw, "number") : String(raw ?? "—")}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="ccr-col-query-tabs">
        {project.queries.map((q) => (
          <button
            key={q.id}
            type="button"
            className="ccr-col-page-tab"
            data-active={q.id === activeQuery?.id}
            onClick={() => setActiveQueryId(q.id)}
          >
            {q.name}
          </button>
        ))}
        <button
          type="button"
          className="ccr-col-page-add"
          onClick={onAddQueryTab}
          title="Nueva pestaña de consulta"
        >
          <SuiteIcon icon="ph:plus" size={13} />
        </button>
      </div>
    </div>
  );
}
