const THEME_KEY = "tyhco.landing.theme";

const PREVIEW_MODULES = {
  yiguirro: {
    title: "Yigüirro · Procesador de Texto",
    meta: "Azul Eléctrico #00A8FF · .docx · .odt · .md · .pdf",
    desc: "Cinta editorial completa en español, paginación fiel en página, notas al pie, ecuaciones, control de cambios y exportación PDF sin dependencias externas.",
    tag: "ESPECIE: AVE NACIONAL DE COSTA RICA",
    accent: "#00A8FF",
    icon: "./assets/icons/yiguirro.svg",
    pkgId: "yiguirro",
  },
  hormiga: {
    title: "Hormiga · Hojas de Cálculo",
    meta: "Verde Menta #00E599 · .xlsx · .ods · .csv · .pdf",
    desc: "Cuadrícula rápida en español con más de 500 funciones, cálculo incremental, tablas dinámicas, formatos condicionales y gráficos listos para reportes.",
    tag: "ESPECIE: ORGANIZACIÓN Y CÁLCULO SISTEMÁTICO",
    accent: "#00E599",
    icon: "./assets/icons/hormiga.svg",
    pkgId: "hormiga",
  },
  tucan: {
    title: "Tucán · Presentaciones Vectoriales",
    meta: "Ámbar Cálido #FFB000 · .pptx · .deckcraft · .pdf",
    desc: "Lienzo vectorial de diapositivas con transiciones, animaciones, vista de presentador, notas del orador y exportación PDF de alta nitidez.",
    tag: "ESPECIE: IMPACTO VISUAL Y PRESENCIA ESCÉNICA",
    accent: "#FFB000",
    icon: "./assets/icons/tucan.svg",
    pkgId: "tucan",
  },
  colibri: {
    title: "Colibrí · Inteligencia de Negocios",
    meta: "Violeta Iridiscente #9D4EDD · .ccrbi.json · .xlsx · .csv · .docx · .pptx · .pdf",
    desc: "Estudio BI local-first para modelar fuentes, crear medidas, consultar datos y construir paneles con filtrado cruzado sobre Apache ECharts.",
    tag: "MÓDULO PROPIO TYHCO · ANALÍTICA DETERMINISTA",
    accent: "#9D4EDD",
    icon: "./assets/icons/colibri.svg",
    pkgId: "colibri",
  },
  board: {
    title: "Tablero de Misión · Pizarra Espacial",
    meta: "Coral Energético #FF5A36 · .ccrboard.json · .xlsx · .docx · .pptx · .pdf · .svg · .png",
    desc: "Lienzo infinito para tarjetas, checklists con progreso, marcos agrupables, conectores configurables, dibujo libre y envío directo de informes a Yigüirro.",
    tag: "MÓDULO PROPIO TYHCO · PENSAMIENTO ESPACIAL",
    accent: "#FF5A36",
    icon: "./assets/icons/tablero.svg",
    pkgId: "board",
  },
};

const FALLBACK_MANIFEST = {
  packages: [
    {
      id: "tyhco-suite-exe",
      kind: "suite",
      title: "Tyhco — Suite Completa (Instalador Windows .exe)",
      module: "workspace",
      accent: "#00A8FF",
      version: "0.1.0",
      filename: "Tyhco_0.1.0_x64-setup.exe",
      href: "./releases/Tyhco_0.1.0_x64-setup.exe",
      formats: ".docx · .odt · .md · .xlsx · .ods · .csv · .pptx · .pdf · .ccrbi.json · .ccrboard.json",
      summary: "Incluye Yigüirro, Hormiga, Tucán, Colibrí BI y Tablero de Misión en una sola estación de control local-first con servidor MCP integrado.",
      sha256: "a2fc78fa77ce41b26033e4aa8fc4666be25fa83e850eb36ead718e3a69192c17 (84 MB)",
      webLaunch: "http://localhost:1420/",
    },
    {
      id: "tyhco-suite-msi",
      kind: "suite",
      title: "Tyhco — Suite Completa (Paquete Empresarial .msi)",
      module: "workspace",
      accent: "#00E599",
      version: "0.1.0",
      filename: "Tyhco_0.1.0_x64_en-US.msi",
      href: "./releases/Tyhco_0.1.0_x64_en-US.msi",
      formats: "Instalador MSI para despliegue en estaciones Windows",
      summary: "Instalador MSI estándar con asociaciones de archivo automáticas para documentos, hojas de cálculo, presentaciones, reportes BI y tableros.",
      sha256: "a05c4675e54537ff20504deb2f8e209424116890480f8567dfa5f267f8db0809 (99.3 MB)",
      webLaunch: "http://localhost:1420/",
    },
    {
      id: "yiguirro",
      kind: "module",
      title: "Yigüirro — Procesador de Texto",
      module: "yiguirro",
      accent: "#00A8FF",
      version: "0.1.0",
      filename: "Tyhco-Yiguirro-0.1.0-win-x64-setup.exe",
      href: "./releases/Tyhco-Yiguirro-0.1.0-win-x64-setup.exe",
      formats: ".docx · .odt · .md · .pdf",
      summary: "Edición paginada de textos, estilos tipográficos, tablas, ecuaciones, control de cambios y exportación limpia sin nube.",
      sha256: "ea50b7436f778dae36d2d703b5039921581c52b3ab75eaee0a208bd647311b3b (83.9 MB)",
      webLaunch: "http://localhost:1420/?module=yiguirro",
    },
    {
      id: "hormiga",
      kind: "module",
      title: "Hormiga — Hojas de Cálculo",
      module: "hormiga",
      accent: "#00E599",
      version: "0.1.0",
      filename: "Tyhco-Hormiga-0.1.0-win-x64-setup.exe",
      href: "./releases/Tyhco-Hormiga-0.1.0-win-x64-setup.exe",
      formats: ".xlsx · .ods · .csv · .pdf",
      summary: "Cuadrícula de alto rendimiento con más de 500 funciones, cálculo incremental, tablas dinámicas y gráficos interactivos.",
      sha256: "f56738a3a80abc2fa6702fa9bb10d02eb9a58a5400ad18aae7039b723314ddbb (83.9 MB)",
      webLaunch: "http://localhost:1420/?module=hormiga",
    },
    {
      id: "tucan",
      kind: "module",
      title: "Tucán — Presentaciones Vectoriales",
      module: "tucan",
      accent: "#FFB000",
      version: "0.1.0",
      filename: "Tyhco-Tucan-0.1.0-win-x64-setup.exe",
      href: "./releases/Tyhco-Tucan-0.1.0-win-x64-setup.exe",
      formats: ".pptx · .deckcraft · .pdf",
      summary: "Diseño vectorial de diapositivas, animaciones fluidas, transiciones, notas y vista de presentador local.",
      sha256: "9f9e979b31f5f6eefd34b4db65e69c3ea2c7c296de593e3d3e4b3b5b5d7d6881 (83.9 MB)",
      webLaunch: "http://localhost:1420/?module=tucan",
    },
    {
      id: "colibri",
      kind: "module",
      title: "Colibrí — Inteligencia de Negocios",
      module: "colibri",
      accent: "#9D4EDD",
      version: "0.1.0",
      filename: "Tyhco-Colibri-0.1.0-win-x64-setup.exe",
      href: "./releases/Tyhco-Colibri-0.1.0-win-x64-setup.exe",
      formats: ".ccrbi.json · .xlsx · .csv · .docx · .pptx · .pdf",
      summary: "Estudio BI local-first con modelado relacional, medidas deterministas, consultas, filtrado cruzado y visualizaciones Apache ECharts.",
      sha256: "32e6e59fbfcad7c3373638260a21dc812fd663727df549f51231805d89a3b1fc (83.9 MB)",
      webLaunch: "http://localhost:1420/?module=colibri",
    },
    {
      id: "board",
      kind: "module",
      title: "Tablero de Misión — Pizarra Espacial",
      module: "board",
      accent: "#FF5A36",
      version: "0.1.0",
      filename: "Tyhco-Tablero-0.1.0-win-x64-setup.exe",
      href: "./releases/Tyhco-Tablero-0.1.0-win-x64-setup.exe",
      formats: ".ccrboard.json · .xlsx · .docx · .pptx · .pdf · .svg · .png",
      summary: "Lienzo infinito para tarjetas, checklists, marcos agrupables, trazos libres, conectores e informes directos hacia Yigüirro.",
      sha256: "44d2916a08a9bc574ba0c2b3d61e0919e27ab8a00b1c4487b8e2505abc5965fa (83.9 MB)",
      webLaunch: "http://localhost:1420/?module=board",
    },
  ],
};

let packages = FALLBACK_MANIFEST.packages;
let activePreviewId = "yiguirro";
let activeFilter = "all";

function applyTheme(theme) {
  const next = theme === "nocturne" ? "nocturne" : "ivory";
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage errors
  }
  const btn = document.getElementById("themeToggleBtn");
  if (btn) {
    btn.textContent = next === "ivory" ? "Tema: Marfil" : "Tema: Nocturna";
  }
}

function initTheme() {
  let initial = "ivory";
  try {
    if (window.localStorage.getItem(THEME_KEY) === "nocturne") {
      initial = "nocturne";
    }
  } catch {
    initial = "ivory";
  }
  applyTheme(initial);
  document.getElementById("themeToggleBtn")?.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme === "nocturne" ? "nocturne" : "ivory";
    applyTheme(current === "ivory" ? "nocturne" : "ivory");
  });
}

function selectPreview(id) {
  const item = PREVIEW_MODULES[id];
  if (!item) return;
  activePreviewId = id;

  document.querySelectorAll("[data-preview]").forEach((btn) => {
    btn.setAttribute("aria-selected", btn.getAttribute("data-preview") === id ? "true" : "false");
  });

  const card = document.getElementById("consolePreviewCard");
  const icon = document.getElementById("previewIcon");
  const title = document.getElementById("previewTitle");
  const meta = document.getElementById("previewMeta");
  const desc = document.getElementById("previewDesc");
  const tag = document.getElementById("previewTag");
  const dlBtn = document.getElementById("previewDownloadBtn");

  if (card) card.style.setProperty("--preview-accent", item.accent);
  if (icon) {
    icon.src = item.icon;
    icon.alt = item.title;
  }
  if (title) title.textContent = item.title;
  if (meta) meta.textContent = item.meta;
  if (desc) desc.textContent = item.desc;
  if (tag) tag.textContent = item.tag;
  if (dlBtn) dlBtn.style.setProperty("--btn-accent", item.accent);
}

function openDownloadModal(pkgId) {
  const pkg = packages.find((p) => p.id === pkgId);
  if (!pkg) return;

  const modal = document.getElementById("downloadModal");
  const title = document.getElementById("dlModalTitle");
  const sub = document.getElementById("dlModalSub");
  const summary = document.getElementById("dlModalSummary");
  const meta = document.getElementById("dlModalMeta");
  const dlLink = document.getElementById("dlModalDownloadLink");
  const webLink = document.getElementById("dlModalWebLink");

  if (title) title.textContent = pkg.title;
  if (sub) sub.textContent = `Versión ${pkg.version} · ${pkg.kind === "suite" ? "Suite Completa Tyhco" : "Módulo Individual"}`;
  if (summary) summary.textContent = pkg.summary;
  if (meta) {
    meta.textContent = `Archivo: ${pkg.filename} | Formatos: ${pkg.formats} | SHA-256: ${pkg.sha256}`;
  }
  if (dlLink) {
    dlLink.href = pkg.href;
    dlLink.setAttribute("download", pkg.filename);
    dlLink.style.setProperty("--btn-accent", pkg.accent);
  }
  if (webLink) {
    webLink.href = pkg.webLaunch;
  }
  if (modal) modal.hidden = false;
}

function renderDownloads() {
  const grid = document.getElementById("downloadsGrid");
  if (!grid) return;

  grid.innerHTML = "";
  for (const pkg of packages) {
    const iconFile = pkg.module === "workspace" ? "workspace.svg" : pkg.module === "board" ? "tablero.svg" : `${pkg.module}.svg`;
    const hidden = activeFilter !== "all" && pkg.kind !== activeFilter;

    const card = document.createElement("article");
    card.className = "tyhco-dl-card";
    card.style.setProperty("--card-accent", pkg.accent);
    if (hidden) card.hidden = true;

    card.innerHTML = `
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
          <div style="display:flex;align-items:center;gap:10px">
            <span class="tyhco-icon-plate">
              <img src="./assets/icons/${iconFile}" alt="${pkg.title}" width="24" height="24">
            </span>
            <span class="tyhco-badge">${pkg.kind === "suite" ? "SUITE COMPLETA" : "MÓDULO INDIVIDUAL"}</span>
          </div>
          <span class="tyhco-meta-line">v${pkg.version}</span>
        </div>
        <h3 style="margin:0 0 6px;font-size:16px">${pkg.title}</h3>
        <p style="margin:0;font-size:12.5px;line-height:1.5;color:var(--text-secondary)">${pkg.summary}</p>
      </div>
      <div>
        <div class="tyhco-meta-line" style="margin-bottom:10px">${pkg.formats}</div>
        <div class="tyhco-actions">
          <button type="button" class="tyhco-keycap tyhco-keycap--accent" style="--btn-accent:${pkg.accent}" data-open-dl="${pkg.id}">
            Descargar (${pkg.filename.split(".").pop()?.toUpperCase()})
          </button>
          <a class="tyhco-keycap" href="${pkg.webLaunch}" target="_blank" rel="noreferrer">
            Abrir web
          </a>
        </div>
      </div>
    `;
    grid.appendChild(card);
  }

  grid.querySelectorAll("[data-open-dl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-open-dl");
      if (id) openDownloadModal(id);
    });
  });
}

function setFilter(nextFilter) {
  activeFilter = nextFilter;
  document.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.getAttribute("data-filter") === nextFilter ? "true" : "false");
  });
  renderDownloads();
}

async function loadManifest() {
  if (window.location.protocol === "file:") return;
  try {
    const res = await fetch("./downloads.json", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.packages) && data.packages.length > 0) {
        packages = data.packages;
        renderDownloads();
      }
    }
  } catch {
    // Keep embedded manifest fallback
  }
}

function initInteractions() {
  document.querySelectorAll("[data-preview]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-preview");
      if (id) selectPreview(id);
    });
  });

  document.getElementById("previewDownloadBtn")?.addEventListener("click", () => {
    const current = PREVIEW_MODULES[activePreviewId];
    if (current) openDownloadModal(current.pkgId);
  });

  document.querySelectorAll("[data-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-filter") || "all";
      setFilter(next);
    });
  });

  document.querySelectorAll("[data-filter-jump]").forEach((link) => {
    link.addEventListener("click", () => {
      const next = link.getAttribute("data-filter-jump") || "all";
      setFilter(next);
    });
  });

  document.getElementById("openCreditsModalBtn")?.addEventListener("click", () => {
    const modal = document.getElementById("creditsModal");
    if (modal) modal.hidden = false;
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-close-modal");
      const modal = targetId ? document.getElementById(targetId) : null;
      if (modal) modal.hidden = true;
    });
  });

  document.querySelectorAll(".tyhco-modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) backdrop.hidden = true;
    });
  });

  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      document.querySelectorAll(".tyhco-modal-backdrop").forEach((el) => {
        el.hidden = true;
      });
    }
  });
}

initTheme();
selectPreview("yiguirro");
renderDownloads();
initInteractions();
void loadManifest();
