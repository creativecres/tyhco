import { useMemo, useState } from "react";
import { SuiteIcon } from "../../lib/icons";
import type { ColibriRecentMeta } from "./colibriTypes";

interface ColibriStartScreenProps {
  projectTitle: string;
  hasData: boolean;
  recents: ColibriRecentMeta[];
  onResumeReport: () => void;
  onCreateBlank: () => void;
  onLoadSample: () => void;
  onOpenProjectFile: () => void;
  onSaveProject: (saveAs: boolean) => void;
  onOpenImportModal: () => void;
  onImportFromHormiga: () => void;
  onExportYiguirro: () => void;
  onExportCompatible: () => void;
  onOpenRecent: (id: string) => void;
}

export function ColibriStartScreen({
  projectTitle,
  hasData,
  recents,
  onResumeReport,
  onCreateBlank,
  onLoadSample,
  onOpenProjectFile,
  onSaveProject,
  onOpenImportModal,
  onImportFromHormiga,
  onExportYiguirro,
  onExportCompatible,
  onOpenRecent,
}: ColibriStartScreenProps) {
  const [search, setSearch] = useState("");

  const filteredRecents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return recents;
    return recents.filter((r) => r.title.toLowerCase().includes(q));
  }, [recents, search]);

  return (
    <div className="ccr-col-backstage">
      <aside className="ccr-col-backstage-nav" aria-label="Menú de archivo Colibrí">
        <button type="button" className="ccr-col-back-btn" onClick={onResumeReport}>
          <SuiteIcon icon="ph:arrow-left" size={16} />
          <span>Volver al informe</span>
        </button>

        <div className="ccr-col-backstage-brand">
          <span className="ccr-icon-plate">
            <SuiteIcon icon="tyhco:colibri" size={24} />
          </span>
          <div>
            <strong>Colibrí BI</strong>
            <small>{projectTitle}</small>
          </div>
        </div>

        <nav className="ccr-col-backstage-links">
          <button type="button" className="ccr-col-bs-link" data-active="true" onClick={onResumeReport}>
            <SuiteIcon icon="ph:house-line" size={15} />
            <span>Inicio</span>
          </button>
          <button type="button" className="ccr-col-bs-link" onClick={onOpenProjectFile}>
            <SuiteIcon icon="ph:folder-open" size={15} />
            <span>Abrir documento/proyecto…</span>
          </button>
          <button type="button" className="ccr-col-bs-link" onClick={() => onSaveProject(false)}>
            <SuiteIcon icon="ph:floppy-disk" size={15} />
            <span>Guardar</span>
          </button>
          <button type="button" className="ccr-col-bs-link" onClick={() => onSaveProject(true)}>
            <SuiteIcon icon="ph:floppy-disk-back" size={15} />
            <span>Guardar como…</span>
          </button>
          <div className="ccr-col-bs-sep" />
          <button type="button" className="ccr-col-bs-link" onClick={onOpenImportModal}>
            <SuiteIcon icon="ph:database" size={15} />
            <span>Obtener datos</span>
          </button>
          <button type="button" className="ccr-col-bs-link" onClick={onImportFromHormiga}>
            <SuiteIcon icon="tyhco:hormiga" size={15} />
            <span>Vincular Hormiga</span>
          </button>
          <button type="button" className="ccr-col-bs-link" onClick={onExportCompatible} disabled={!hasData}>
            <SuiteIcon icon="ph:export" size={15} />
            <span>Exportar copia compatible…</span>
          </button>
          <button type="button" className="ccr-col-bs-link" onClick={onExportYiguirro} disabled={!hasData}>
            <SuiteIcon icon="ph:file-md" size={15} />
            <span>Exportar a Yigüirro</span>
          </button>
        </nav>
      </aside>

      <section className="ccr-col-backstage-main">
        <div className="ccr-col-bs-header">
          <div>
            <div className="ccr-section-label">Estación BI Local-First · TYHCO</div>
            <h2>Nuevo informe y orígenes de datos</h2>
          </div>
          <button type="button" className="ccr-keycap ccr-keycap--accent" onClick={onResumeReport}>
            <SuiteIcon icon="ph:presentation-chart" size={15} />
            <span>Ir al lienzo</span>
          </button>
        </div>

        <div className="ccr-col-bs-tiles">
          <button type="button" className="ccr-col-bs-tile" onClick={onLoadSample}>
            <span className="ccr-col-tile-icon" style={{ background: "var(--accent-colibri-soft)", color: "var(--accent-colibri)" }}>
              <SuiteIcon icon="ph:lightning" size={24} />
            </span>
            <strong>Informe con datos de muestra</strong>
            <small>3 tablas relacionadas (Ventas, Productos, Regiones), 4 medidas y 2 páginas interactivas.</small>
          </button>

          <button type="button" className="ccr-col-bs-tile" onClick={onCreateBlank}>
            <span className="ccr-col-tile-icon" style={{ background: "rgba(0, 168, 255, 0.12)", color: "#00A8FF" }}>
              <SuiteIcon icon="ph:plus" size={24} />
            </span>
            <strong>Informe en blanco</strong>
            <small>Comienza con un lienzo limpio y agrega CSV, JSON o tablas calculadas cuando lo necesites.</small>
          </button>

          <button type="button" className="ccr-col-bs-tile" onClick={onImportFromHormiga}>
            <span className="ccr-col-tile-icon" style={{ background: "rgba(0, 229, 153, 0.14)", color: "#009E69" }}>
              <SuiteIcon icon="tyhco:hormiga" size={24} />
            </span>
            <strong>Importar tabla desde Hormiga</strong>
            <small>Lee directamente celdas vivas de tu hoja abierta en Hormiga sin exportar archivos.</small>
          </button>

          <button type="button" className="ccr-col-bs-tile" onClick={onOpenImportModal}>
            <span className="ccr-col-tile-icon" style={{ background: "rgba(255, 176, 0, 0.16)", color: "#B87A00" }}>
              <SuiteIcon icon="ph:file-csv" size={24} />
            </span>
            <strong>Importar archivo local</strong>
            <small>CSV, JSON, hojas, documentos, presentaciones, tableros o proyectos .ccrbi.</small>
          </button>
        </div>

        <div className="ccr-col-bs-recents-box">
          <div className="ccr-col-bs-recents-head">
            <h3>Informes recientes locales ({filteredRecents.length})</h3>
            <div className="ccr-yig-search-row" style={{ width: 240 }}>
              <SuiteIcon icon="ph:magnifying-glass" size={14} />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar por nombre…"
              />
            </div>
          </div>

          {filteredRecents.length === 0 ? (
            <div className="ccr-col-empty-note">
              <SuiteIcon icon="ph:folder-open" size={28} />
              <p>Aún no hay proyectos guardados en el historial local de Colibrí.</p>
            </div>
          ) : (
            <div className="ccr-col-recents-grid">
              {filteredRecents.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ccr-col-recent-card"
                  onClick={() => onOpenRecent(item.id)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <SuiteIcon icon="tyhco:colibri" size={18} />
                    <strong>{item.title}</strong>
                  </div>
                  <div className="ccr-col-recent-meta">
                    <span>{item.tableCount} tablas</span>
                    <span>{item.pageCount} pág.</span>
                    <span>{item.visualCount} visuales</span>
                  </div>
                  <small>{new Date(item.updatedAt).toLocaleString("es-CR")}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
