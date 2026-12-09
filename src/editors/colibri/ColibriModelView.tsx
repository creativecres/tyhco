import { useMemo, useRef, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import type { BiMeasure, BiRelationship, BiTable } from "./colibriTypes";

interface ColibriModelViewProps {
  tables: BiTable[];
  measures: BiMeasure[];
  relationships: BiRelationship[];
  onMoveTable: (tableId: string, x: number, y: number) => void;
  onAddRelationship: (rel: Omit<BiRelationship, "id">) => void;
  onToggleRelationship: (relId: string) => void;
  onDeleteRelationship: (relId: string) => void;
  onOpenImport: () => void;
}

export function ColibriModelView({
  tables,
  measures,
  relationships,
  onMoveTable,
  onAddRelationship,
  onToggleRelationship,
  onDeleteRelationship,
  onOpenImport,
}: ColibriModelViewProps) {
  const [selectedTableId, setSelectedTableId] = useState<string>(tables[0]?.id ?? "");
  const [selectedRelId, setSelectedRelId] = useState<string>(relationships[0]?.id ?? "");
  const [showNewRel, setShowNewRel] = useState(false);

  const [fromTableId, setFromTableId] = useState(tables[2]?.id ?? tables[0]?.id ?? "");
  const [fromColumn, setFromColumn] = useState(tables[2]?.columns[0]?.name ?? tables[0]?.columns[0]?.name ?? "");
  const [toTableId, setToTableId] = useState(tables[0]?.id ?? "");
  const [toColumn, setToColumn] = useState(tables[0]?.columns[0]?.name ?? "");
  const [cardinality, setCardinality] = useState<BiRelationship["cardinality"]>("many-to-one");

  const dragRef = useRef<{
    tableId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? tables[0] ?? null;
  const selectedRel = relationships.find((r) => r.id === selectedRelId) ?? null;

  const fromTblObj = tables.find((t) => t.id === fromTableId) ?? tables[0];
  const toTblObj = tables.find((t) => t.id === toTableId) ?? tables[1] ?? tables[0];

  const relPaths = useMemo(() => {
    return relationships.map((rel) => {
      const fromTbl = tables.find((t) => t.id === rel.fromTableId);
      const toTbl = tables.find((t) => t.id === rel.toTableId);
      if (!fromTbl || !toTbl) return null;
      const x1 = fromTbl.modelPos.x + 115;
      const y1 = fromTbl.modelPos.y + 72;
      const x2 = toTbl.modelPos.x + 115;
      const y2 = toTbl.modelPos.y + 72;
      const mx = (x1 + x2) / 2;
      const path = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const badge =
        rel.cardinality === "many-to-one"
          ? "* : 1"
          : rel.cardinality === "one-to-many"
            ? "1 : *"
            : "1 : 1";
      return { rel, fromTbl, toTbl, path, midX, midY, badge };
    });
  }, [relationships, tables]);

  const handlePointerDown = (table: BiTable, ev: React.PointerEvent<HTMLDivElement>) => {
    ev.stopPropagation();
    setSelectedTableId(table.id);
    dragRef.current = {
      tableId: table.id,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: table.modelPos.x,
      origY: table.modelPos.y,
    };
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = ev.clientX - drag.startX;
    const dy = ev.clientY - drag.startY;
    onMoveTable(drag.tableId, Math.max(16, drag.origX + dx), Math.max(16, drag.origY + dy));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  if (tables.length === 0) {
    return (
      <div className="ccr-col-empty-stage">
        <SuiteIcon icon="ph:graph" size={34} />
        <h3>Sin tablas en el modelo relacional</h3>
        <p>Importa al menos dos tablas para conectar claves primarias y activar el filtrado cruzado relacional.</p>
        <button type="button" className="ccr-keycap ccr-keycap--accent" onClick={onOpenImport}>
          <SuiteIcon icon="ph:database" size={14} />
          <span>Importar datos</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="ccr-col-model-layout"
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      <div className="ccr-col-model-canvas">
        <div className="ccr-col-model-toolbar">
          <span className="ccr-col-mono-tag">
            {tables.length} tablas · {relationships.filter((r) => r.active).length} relaciones activas
          </span>
          <button
            type="button"
            className="ccr-keycap ccr-keycap--accent"
            onClick={() => {
              if (fromTblObj) setFromColumn(fromTblObj.columns[0]?.name ?? "");
              if (toTblObj) setToColumn(toTblObj.columns[0]?.name ?? "");
              setShowNewRel((v) => !v);
            }}
          >
            <SuiteIcon icon="ph:link" size={14} />
            <span>Nueva relación</span>
          </button>
        </div>

        {showNewRel && tables.length >= 2 ? (
          <div className="ccr-col-rel-builder">
            <select
              className="ccr-mini-select"
              value={fromTableId}
              onChange={(e) => {
                setFromTableId(e.target.value);
                const t = tables.find((tbl) => tbl.id === e.target.value);
                setFromColumn(t?.columns[0]?.name ?? "");
              }}
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  Origen: {t.name}
                </option>
              ))}
            </select>
            <select
              className="ccr-mini-select"
              value={fromColumn}
              onChange={(e) => setFromColumn(e.target.value)}
            >
              {(fromTblObj?.columns ?? []).map((c) => (
                <option key={c.name} value={c.name}>
                  [{c.name}]
                </option>
              ))}
            </select>
            <select
              className="ccr-mini-select"
              value={cardinality}
              onChange={(e) => setCardinality(e.target.value as BiRelationship["cardinality"])}
            >
              <option value="many-to-one">Varios a uno (* : 1)</option>
              <option value="one-to-many">Uno a varios (1 : *)</option>
              <option value="one-to-one">Uno a uno (1 : 1)</option>
            </select>
            <select
              className="ccr-mini-select"
              value={toTableId}
              onChange={(e) => {
                setToTableId(e.target.value);
                const t = tables.find((tbl) => tbl.id === e.target.value);
                setToColumn(t?.columns[0]?.name ?? "");
              }}
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id}>
                  Destino: {t.name}
                </option>
              ))}
            </select>
            <select
              className="ccr-mini-select"
              value={toColumn}
              onChange={(e) => setToColumn(e.target.value)}
            >
              {(toTblObj?.columns ?? []).map((c) => (
                <option key={c.name} value={c.name}>
                  [{c.name}]
                </option>
              ))}
            </select>
            <button
              type="button"
              className="ccr-keycap ccr-keycap--accent"
              onClick={() => {
                if (fromTableId && toTableId && fromTableId !== toTableId && fromColumn && toColumn) {
                  onAddRelationship({
                    fromTableId,
                    fromColumn,
                    toTableId,
                    toColumn,
                    cardinality,
                    active: true,
                  });
                  setShowNewRel(false);
                }
              }}
            >
              <SuiteIcon icon="ph:check" size={13} />
              <span>Conectar</span>
            </button>
          </div>
        ) : null}

        <svg className="ccr-col-model-svg" aria-hidden="true">
          {relPaths.map((item) => {
            if (!item) return null;
            const isSel = selectedRelId === item.rel.id;
            return (
              <g
                key={item.rel.id}
                style={{ cursor: "pointer", pointerEvents: "all" }}
                onClick={() => setSelectedRelId(item.rel.id)}
              >
                <path
                  d={item.path}
                  fill="none"
                  stroke={isSel ? "#9D4EDD" : item.rel.active ? "#556075" : "#9AA0AD"}
                  strokeWidth={isSel ? 2.6 : 1.8}
                  strokeDasharray={item.rel.active ? undefined : "5 5"}
                />
                <circle cx={item.midX} cy={item.midY} r={16} fill="#FDFCFA" stroke={isSel ? "#9D4EDD" : "#CBD5E1"} strokeWidth={1.5} />
                <text
                  x={item.midX}
                  y={item.midY + 3.5}
                  textAnchor="middle"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                  fill="#14171F"
                >
                  {item.badge}
                </text>
              </g>
            );
          })}
        </svg>

        {tables.map((tbl) => {
          const isSel = selectedTable?.id === tbl.id;
          const tblMeasures = measures.filter((m) => m.tableId === tbl.id);
          return (
            <div
              key={tbl.id}
              className="ccr-col-model-node"
              data-selected={isSel}
              style={{ left: tbl.modelPos.x, top: tbl.modelPos.y }}
              onPointerDown={(ev) => handlePointerDown(tbl, ev)}
            >
              <div className="ccr-col-model-node-head">
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <SuiteIcon icon="ph:table" size={14} />
                  <strong>{tbl.name}</strong>
                </div>
                <span className="ccr-col-count-chip">{tbl.rows.length}</span>
              </div>
              <div className="ccr-col-model-node-cols">
                {tbl.columns.slice(0, 7).map((col) => (
                  <div key={col.name} className="ccr-col-model-field">
                    <span>{col.type === "number" ? "Σ" : "·"}</span>
                    <span>{col.name}</span>
                  </div>
                ))}
                {tbl.columns.length > 7 ? (
                  <small className="ccr-col-model-more">+{tbl.columns.length - 7} columnas…</small>
                ) : null}
                {tblMeasures.map((m) => (
                  <div key={m.id} className="ccr-col-model-field ccr-col-model-field--measure">
                    <SuiteIcon icon="ph:calculator" size={11} />
                    <span>{m.name}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <aside className="ccr-col-model-props" aria-label="Propiedades del modelo">
        <div className="ccr-panel-header">
          <span>Propiedades</span>
          <span>{selectedTable ? selectedTable.name : "Modelo"}</span>
        </div>
        <div className="ccr-col-model-props-body">
          {selectedTable ? (
            <div className="ccr-yig-section-stack">
              <div className="ccr-yig-section-header">
                <span>Tabla seleccionada</span>
              </div>
              <div className="ccr-kv-grid">
                <span className="ccr-kv-key">NOMBRE</span>
                <span className="ccr-kv-val">{selectedTable.name}</span>
                <span className="ccr-kv-key">ORIGEN</span>
                <span className="ccr-kv-val">{selectedTable.sourceLabel}</span>
                <span className="ccr-kv-key">REGISTROS</span>
                <span className="ccr-kv-val">{selectedTable.rows.length} filas</span>
                <span className="ccr-kv-key">CAMPOS</span>
                <span className="ccr-kv-val">{selectedTable.columns.length}</span>
              </div>
            </div>
          ) : null}

          <div className="ccr-yig-section-stack">
            <div className="ccr-yig-section-header">
              <span>Relaciones ({relationships.length})</span>
            </div>
            {relationships.length === 0 ? (
              <small style={{ color: "var(--text-muted)" }}>
                Sin relaciones creadas. Pulsa “Nueva relación” arriba.
              </small>
            ) : (
              relationships.map((rel) => {
                const f = tables.find((t) => t.id === rel.fromTableId);
                const t = tables.find((tbl) => tbl.id === rel.toTableId);
                const isActiveRel = selectedRel?.id === rel.id;
                return (
                  <div
                    key={rel.id}
                    className="ccr-col-rel-card"
                    data-active={isActiveRel}
                    onClick={() => setSelectedRelId(rel.id)}
                  >
                    <div className="ccr-col-rel-card-title">
                      <strong>
                        {f?.name}[{rel.fromColumn}] → {t?.name}[{rel.toColumn}]
                      </strong>
                    </div>
                    <div className="ccr-col-rel-card-actions">
                      <label className="ccr-yig-check">
                        <input
                          type="checkbox"
                          checked={rel.active}
                          onChange={() => onToggleRelationship(rel.id)}
                        />
                        <span>Activa</span>
                      </label>
                      <button
                        type="button"
                        className="ccr-col-icon-mini ccr-col-icon-mini--danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteRelationship(rel.id);
                        }}
                        title="Eliminar relación"
                      >
                        <SuiteIcon icon="ph:trash" size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
