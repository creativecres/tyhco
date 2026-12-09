import type { CSSProperties } from "react";
import { SuiteIcon } from "../lib/icons";
import { isTauriRuntime } from "../lib/ipc";
import { useSuiteStore } from "../lib/store";

interface AttributionItem {
  name: string;
  license: string;
  accent: string;
  role: string;
  author: string;
}

const UPSTREAM_CREDITS: AttributionItem[] = [
  {
    name: "WordCraft (Núcleo de Yigüirro)",
    license: "MIT OR Apache-2.0",
    accent: "#00A8FF",
    role: "Motor base de Yigüirro: composición tipográfica paginada, tablas, ecuaciones, control de cambios, formatos .docx / .odt / .md / .pdf, registro dinámico del catálogo tipográfico (register_catalog_font) y puente ribbon hacia dictado/traducción en el shell.",
    author: "Storytold y colaboradores de WordCraft",
  },
  {
    name: "GridCraft (Núcleo de Hormiga)",
    license: "MIT OR Apache-2.0",
    accent: "#00E599",
    role: "Motor base de Hormiga: cuadrícula de hojas de cálculo, más de 500 funciones, tablas dinámicas, gráficos, .xlsx / .ods / .csv e interfaz compilada con tipografía Tyhco e íconos Phosphor.",
    author: "Storytold y colaboradores de GridCraft",
  },
  {
    name: "DeckCraft (Núcleo de Tucán)",
    license: "MIT OR Apache-2.0",
    accent: "#FFB000",
    role: "Motor base de Tucán: lienzo vectorial de diapositivas, animaciones, vista de presentador, soporte .pptx / .deckcraft / .pdf e interfaz compilada con tipografía Tyhco e íconos Phosphor.",
    author: "Storytold y colaboradores de DeckCraft",
  },
  {
    name: "craft-libs y craft-i18n",
    license: "MIT OR Apache-2.0",
    accent: "#00A8FF",
    role: "Bibliotecas compartidas OOXML/ODF, puente web host (?host=parent), API de control en página y catálogos de idioma español.",
    author: "Storytold y traductores comunitarios",
  },
  {
    name: "Rust, Tauri v2 y WebAssembly",
    license: "MIT / Apache-2.0",
    accent: "#FF5A36",
    role: "Contenedor nativo de escritorio, seguridad CSP, acceso local al sistema de archivos y compilación a wasm32 con wasm-bindgen.",
    author: "Rust Foundation, Tauri Programme y rustwasm",
  },
  {
    name: "egui, eframe, wgpu y vello_cpu",
    license: "MIT / Apache-2.0",
    accent: "#00E599",
    role: "Interfaz inmediata en WebAssembly, aceleración gráfica WebGPU/WebGL2 y rasterización determinista de páginas y formas.",
    author: "Emilk, gfx-rs y Linebender",
  },
  {
    name: "React 19, TypeScript, Vite, Zustand y cmdk",
    license: "MIT",
    accent: "#FFB000",
    role: "Shell unificado responsivo, conmutación persistente de pestañas en 0 ms, paleta de comandos Ctrl+K, Landing Online y Tablero de Misión.",
    author: "Comunidad React, Microsoft, VoidZero y colaboradores",
  },
  {
    name: "Catálogo Google Fonts (20 familias SIL OFL 1.1): Plus Jakarta Sans, Space Grotesk, Inter, Roboto, Open Sans, Lato, Montserrat, Poppins, Nunito, DM Sans, IBM Plex Sans, Source Sans 3, Oswald, Source Serif 4, Lora, Merriweather, Playfair Display, PT Serif, JetBrains Mono y Fira Code",
    license: "SIL OFL 1.1",
    accent: "#00A8FF",
    role: "Catálogo tipográfico editorial y de oficina 100 % local-first en el Shell y dentro del selector nativo de Yigüirro sin dependencias de CDN externos.",
    author: "Florian Karsten, Tokotype, Rasmus Andersson, Christian Robertson, Steve Matteson, Łukasz Dziedzic, Julieta Ulanovsky, Jonny Pinhorn, Vernon Adams, Colophon Foundry, IBM, Adobe Fonts, Cyreal, Sorkin Type, Claus Eggers Sørensen, ParaType, JetBrains y Nikita Prokopov",
  },
  {
    name: "fontdb, cpal y hound",
    license: "MIT / Apache-2.0",
    accent: "#00E599",
    role: "Enumeración nativa de fuentes del sistema operativo (list_system_fonts / read_system_font_bytes), captura de audio multiplataforma en escritorio y codificación WAV PCM local.",
    author: "RazrFalcon (fontdb) y comunidad RustAudio (cpal, hound)",
  },
  {
    name: "SymSpell y FrequencyWords (ES / EN)",
    license: "MIT",
    accent: "#FFB000",
    role: "Algoritmo Symmetric Delete de corrección ortográfica ultrarrápida con diccionarios locales de 25 000 palabras en español y 25 000 en inglés cargados bajo demanda en segundo plano.",
    author: "Wolf Garbe (SymSpell) y Hermit Dave (FrequencyWords)",
  },
  {
    name: "whisper.cpp / whisper-rs y adaptador Argos Translate / Opus-MT / MADLAD-400",
    license: "MIT / Apache-2.0",
    accent: "#FF5A36",
    role: "Transcripción local de voz a texto en escritorio con modelos descargables y puente desacoplado de traducción local dual (selección/párrafo y documento completo).",
    author: "Georgi Gerganov, colaboradores de whisper-rs, Argos Open Tech, Helsinki-NLP y Google Research",
  },
  {
    name: "Iconify (@iconify/react, @iconify-json/ph) y Phosphor-Regular.ttf",
    license: "MIT",
    accent: "#00E599",
    role: "Motor unificado de iconografía geométrica empaquetado 100 % offline en el shell y dentro del renderizador interno de Yigüirro, Hormiga y Tucán junto con los emblemas SVG oficiales de los cinco módulos y de la suite Tyhco.",
    author: "Vjacheslav Trushkin (Iconify) y Helena Zhang / Tobias Fried (Phosphor Icons)",
  },
  {
    name: "Apache ECharts",
    license: "Apache-2.0",
    accent: "#9D4EDD",
    role: "Biblioteca de visualización analítica y gráficos reactivos locales en Hormiga y Colibrí BI sin envío de datos a servidores externos.",
    author: "Apache Software Foundation y comunidad ECharts",
  },
  {
    name: "Estándares Web Local-First (WebAssembly, DecompressionStream, IndexedDB, Web Audio API y Web Speech API)",
    license: "W3C / WHATWG",
    accent: "#FFB000",
    role: "Descompresión gzip en streaming de motores WASM en la web, persistencia binaria silenciosa de autoguardado (tyhco_autosave_v1), dictado de voz en navegador y síntesis mecánica Web Audio.",
    author: "Consorcios W3C y WHATWG",
  },
  {
    name: "PunchCardInput (Codificación IBM 029 Hollerith)",
    license: "Adaptación UI Interactiva · Tyhco",
    accent: "#FF5A36",
    role: "Componente interactivo de tarjeta perforada de 80 columnas adaptado al sistema de diseño de Tyhco en la landing de tyhco.creativecr.es con física de recortes y lectura fotoeléctrica.",
    author: "Integración CreativeCR sobre especificación IBM 029 Hollerith",
  },
  {
    name: "Symphonia",
    license: "MPL-2.0 (sin modificar)",
    accent: "#FF5A36",
    role: "Decodificación multimedia transitiva para pistas de audio embebidas en presentaciones.",
    author: "Philip Deljanov y colaboradores de Symphonia",
  },
];

export function LicensesPage() {
  const theme = useSuiteStore((s) => s.theme);
  const toggleTheme = useSuiteStore((s) => s.toggleTheme);
  const previousViewMode = useSuiteStore((s) => s.previousViewMode);
  const setLicensesModalOpen = useSuiteStore((s) => s.setLicensesModalOpen);
  const setViewMode = useSuiteStore((s) => s.setViewMode);
  const sessions = useSuiteStore((s) => s.sessions);

  const backLabel =
    previousViewMode === "editor"
      ? "Volver al editor"
      : previousViewMode === "landing"
        ? "Volver al inicio"
        : "Volver al Workspace";

  return (
    <div className="ccr-landing-root">
      <div className="ccr-landing-container">
        {/* Sticky Top Nav */}
        <header className="ccr-landing-nav">
          <button
            type="button"
            className="ccr-landing-brand"
            onClick={() => setLicensesModalOpen(false)}
            title={backLabel}
          >
            <span className="ccr-landing-icon-plate">
              <SuiteIcon icon="tyhco:workspace" size={28} />
            </span>
            <div>
              <div className="ccr-landing-brand-title">TYHCO</div>
              <div className="ccr-landing-brand-sub">tyhco.creativecr.es · LICENCIAS Y CRÉDITOS</div>
            </div>
          </button>

          <div className="ccr-landing-nav-actions">
            <button
              type="button"
              className="ccr-landing-btn sm"
              onClick={() => setLicensesModalOpen(false)}
            >
              <SuiteIcon icon="ph:arrow-left" size={16} />
              <span>{backLabel}</span>
            </button>
            {!isTauriRuntime() ? (
              <button
                type="button"
                className="ccr-landing-btn sm"
                onClick={() => setViewMode("landing")}
              >
                <SuiteIcon icon="ph:globe" size={16} />
                <span>Landing</span>
              </button>
            ) : null}
            <button
              type="button"
              className="ccr-landing-btn sm"
              onClick={() => setViewMode(sessions.length > 0 && previousViewMode === "editor" ? "editor" : "hub")}
            >
              <SuiteIcon icon="ph:house-line" size={16} />
              <span>Workspace Hub</span>
            </button>
            <button
              type="button"
              className="ccr-landing-btn sm"
              onClick={toggleTheme}
              title="Cambiar entre Hardware Marfil y Consola Nocturna"
            >
              <SuiteIcon icon={theme === "ivory" ? "ph:moon-stars" : "ph:sun"} size={16} />
              <span>{theme === "ivory" ? "Nocturna" : "Marfil"}</span>
            </button>
          </div>
        </header>

        {/* Hero Banner */}
        <section className="ccr-licenses-hero">
          <div className="ccr-landing-eyebrow">
            <SuiteIcon icon="ph:scales" size={14} />
            <span>TYHCO · TYHCO.CREATIVECR.ES · ARQUITECTURA LOCAL-FIRST · LICENCIA MIT OR APACHE-2.0</span>
          </div>
          <h1 className="ccr-landing-h1" style={{ fontSize: "clamp(26px, 3.2vw, 36px)", marginBottom: 10 }}>
            Licencias, Créditos y Agradecimientos
          </h1>
          <p className="ccr-landing-lead" style={{ marginBottom: 0 }}>
            Documentación transparente de la ingeniería propia de <strong>Tyhco</strong> y atribución pública a los
            motores de software libre, sistemas tipográficos, diccionarios e iconografía que impulsan esta suite 100 % offline.
          </p>
        </section>

        {/* Section 1 */}
        <section className="ccr-landing-section">
          <article className="ccr-licenses-panel">
            <div className="ccr-section-label">1. Nuestro Aporte y Desarrollo Propio — CreativeCR</div>
            <p className="ccr-landing-story-block" style={{ marginBottom: 12 }}>
              <strong>Tyhco</strong> (
              <a href="https://tyhco.creativecr.es" target="_blank" rel="noreferrer">
                tyhco.creativecr.es
              </a>{" "}
              ·{" "}
              <a href="https://creativecr.es" target="_blank" rel="noreferrer">
                creativecr.es
              </a>
              ) unifica documentos, hojas de cálculo, presentaciones, inteligencia de negocios y pensamiento
              espacial en una sola estación de control 100 % local-first &amp; online diseñada e integrada desde Costa Rica. Nuestro trabajo de
              ingeniería aporta:
            </p>
            <ul className="ccr-licenses-list">
              <li>
                <strong>Identidad costarricense y suite unificada:</strong> diseño de estación de control (Hardware
                Marfil y Consola Nocturna), iconografía propia (<strong>Yigüirro</strong> `#00A8FF`,{" "}
                <strong>Hormiga</strong> `#00E599`, <strong>Tucán</strong> `#FFB000`,{" "}
                <strong>Tablero de Misión</strong> `#FF5A36` y <strong>Colibrí BI</strong> `#9D4EDD`) y experiencia
                interactiva en la landing con tarjeta perforada Hollerith IBM 029.
              </li>
              <li>
                <strong>Estudio editorial de Yigüirro 100 % local:</strong> 5 presets de papel (*Blanco Editorial*,
                *Algodón Marfil*, *Lino Cálido*, *Retícula Suave*, *Oscuro Nocturno*) con texturas SVG procedurales
                (`feTurbulence`), formatos de hoja (*A4*, *Carta*, *Compacto*), corrector SymSpell multilingüe ES/EN,
                traducción local dual y dictado por voz conectado al ribbon nativo (`Dictar` y `Traducir`).
              </li>
              <li>
                <strong>Catálogo híbrido de fuentes y unificación WASM:</strong> 11 familias tipográficas SIL OFL 1.1
                cargadas dentro del shell y del motor WordCraft (`register_catalog_font`) junto con enumeración nativa
                de fuentes del sistema operativo vía `fontdb` e íconos Phosphor 100 % offline.
              </li>
              <li>
                <strong>Colibrí BI 100 % local-first:</strong> estudio de inteligencia de negocios con proyectos
                `.ccrbi.json`, modelado relacional, medidas deterministas, consultas, segmentadores, filtrado cruzado,
                visualizaciones Apache ECharts y exportación directa hacia Tucán.
              </li>
              <li>
                <strong>Autoguardado sin pérdida y recuperación inmediata:</strong> respaldo binario silencioso en{" "}
                <code>IndexedDB (tyhco_autosave_v1)</code> y disco local Tauri v2 en los cinco módulos (Yigüirro,
                Hormiga, Tucán, Colibrí y Tablero) sin diálogos intrusivos al cambiar de canal.
              </li>
              <li>
                <strong>Alojamiento WebAssembly optimizado para web y escritorio:</strong> compresión en streaming{" "}
                <code>.wasm.gzbin</code> vía <code>DecompressionStream("gzip")</code> que reduce la distribución web de
                ~339 MB a ~90 MB, junto con conmutación instantánea sin recarga y política CSP estricta.
              </li>
              <li>
                <strong>Tablero de Misión (suite-board v2) y Bus MCP:</strong> pizarra espacial con cinta por pestañas,
                marcos agrupables, checklists, trazos libres, conectores, minimapa, generación de informes en Yigüirro y
                bus integrado <code>--mcp</code> por <code>stdio</code> en escritorio.
              </li>
            </ul>
          </article>
        </section>

        {/* Section 2 */}
        <section className="ccr-landing-section">
          <div className="ccr-landing-section-head">
            <div>
              <h2 className="ccr-landing-h2">
                2. Agradecimiento a Proyectos, Colaboradores y Bibliotecas Open Source
              </h2>
              <p className="ccr-landing-sub">
                Esta suite es posible gracias al trabajo abierto y generoso de autores, equipos y comunidades de
                software libre cuyas tecnologías y motores integran la base de Tyhco.
              </p>
            </div>
          </div>

          <div className="ccr-licenses-grid">
            {UPSTREAM_CREDITS.map((item) => (
              <article
                key={item.name}
                className="ccr-licenses-card"
                style={{ "--credit-accent": item.accent } as CSSProperties}
              >
                <div className="ccr-licenses-card-head">
                  <h3 className="ccr-licenses-card-title">{item.name}</h3>
                  <span className="ccr-credit-badge">{item.license}</span>
                </div>
                <p className="ccr-landing-story-block">{item.role}</p>
                <div className="ccr-licenses-author">Crédito: {item.author}</div>
              </article>
            ))}
          </div>
        </section>

        {/* Section 3 */}
        <section className="ccr-landing-section">
          <article className="ccr-licenses-panel">
            <div className="ccr-section-label">3. Privacidad Local-First y Contacto</div>
            <p className="ccr-landing-story-block">
              Tus documentos, hojas de cálculo, presentaciones, reportes BI y tableros se procesan
              íntegramente en tu equipo (0 servidores externos, 0 anuncios, 0 rastreo). Distribución dual bajo licencia{" "}
              <code>MIT OR Apache-2.0</code> · Suite Online:{" "}
              <a href="https://tyhco.creativecr.es" target="_blank" rel="noreferrer">
                https://tyhco.creativecr.es
              </a>{" "}
              · Sitio oficial:{" "}
              <a href="https://creativecr.es" target="_blank" rel="noreferrer">
                https://creativecr.es
              </a>{" "}
              · Contacto: <code>info@creativecr.es</code>.
            </p>
          </article>
        </section>
      </div>
    </div>
  );
}
