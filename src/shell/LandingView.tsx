import { useEffect, useRef, useState } from "react";
import { PunchCardInput, type CardStock } from "@/components/ui/punch-card-input";
import { MODULES_META, SuiteIcon } from "../lib/icons";
import { useSuiteStore } from "../lib/store";
import type { ModuleKind } from "../lib/types";
import { prefetchModuleWasm, scheduleIdleWasmWarmup } from "../lib/wasmPrefetch";

interface DownloadPackage {
  id: string;
  kind: "suite" | "module";
  title: string;
  module: ModuleKind | "workspace";
  accent: string;
  version: string;
  filename: string;
  href: string;
  formats: string;
  summary: string;
  sha256: string;
  availableOnWeb?: boolean;
}

interface DownloadsManifest {
  version: string;
  platform: string;
  packages: DownloadPackage[];
}

const FALLBACK_MANIFEST: DownloadsManifest = {
  version: "0.1.0",
  platform: "Windows 10 / Windows 11 (x64)",
  packages: [
    {
      id: "tyhco-suite-exe",
      kind: "suite",
      title: "Tyhco — Suite Completa (Instalador Windows .exe)",
      module: "workspace",
      accent: "#00A8FF",
      version: "0.1.0",
      filename: "Tyhco_0.1.0_x64-setup.exe",
      href: "https://tyhco.creativecr.es/releases/Tyhco_0.1.0_x64-setup.exe",
      formats: ".docx · .odt · .md · .xlsx · .ods · .csv · .pptx · .pdf · .ccrbi.json · .ccrboard.json",
      summary:
        "Incluye Yigüirro, Hormiga, Tucán, Colibrí BI y Tablero de Misión en una sola estación de control local-first con autoguardado sin pérdida y bus MCP integrado.",
      sha256: "a2fc78fa77ce41b26033e4aa8fc4666be25fa83e850eb36ead718e3a69192c17 (84 MB)",
    },
    {
      id: "tyhco-suite-msi",
      kind: "suite",
      title: "Tyhco — Suite Completa (Paquete Empresarial .msi)",
      module: "workspace",
      accent: "#00E599",
      version: "0.1.0",
      filename: "Tyhco_0.1.0_x64_en-US.msi",
      href: "https://tyhco.creativecr.es/releases/Tyhco_0.1.0_x64_en-US.msi",
      formats: "Instalador MSI para despliegue en estaciones Windows",
      summary:
        "Instalador MSI estándar con asociaciones de archivo automáticas para documentos, hojas de cálculo, presentaciones, reportes BI y tableros.",
      sha256: "a05c4675e54537ff20504deb2f8e209424116890480f8567dfa5f267f8db0809 (99.3 MB)",
    },
    {
      id: "yiguirro",
      kind: "module",
      title: "Yigüirro — Procesador de Texto",
      module: "yiguirro",
      accent: "#00A8FF",
      version: "0.1.0",
      filename: "Tyhco-Yiguirro-0.1.0-win-x64-setup.exe",
      href: "https://tyhco.creativecr.es/releases/Tyhco-Yiguirro-0.1.0-win-x64-setup.exe",
      formats: ".docx · .odt · .md · .pdf",
      summary:
        "Edición paginada de textos con 11 fuentes SIL OFL 1.1, fuentes del sistema, presets de papel con textura SVG, corrector SymSpell ES/EN, traducción local dual y dictado por voz.",
      sha256: "ea50b7436f778dae36d2d703b5039921581c52b3ab75eaee0a208bd647311b3b (83.9 MB)",
    },
    {
      id: "hormiga",
      kind: "module",
      title: "Hormiga — Hojas de Cálculo",
      module: "hormiga",
      accent: "#00E599",
      version: "0.1.0",
      filename: "Tyhco-Hormiga-0.1.0-win-x64-setup.exe",
      href: "https://tyhco.creativecr.es/releases/Tyhco-Hormiga-0.1.0-win-x64-setup.exe",
      formats: ".xlsx · .ods · .csv · .pdf",
      summary:
        "Cuadrícula de alto rendimiento con más de 500 funciones, cálculo incremental, tablas dinámicas, gráficos interactivos y autoguardado binario silencioso.",
      sha256: "f56738a3a80abc2fa6702fa9bb10d02eb9a58a5400ad18aae7039b723314ddbb (83.9 MB)",
    },
    {
      id: "tucan",
      kind: "module",
      title: "Tucán — Presentaciones Vectoriales",
      module: "tucan",
      accent: "#FFB000",
      version: "0.1.0",
      filename: "Tyhco-Tucan-0.1.0-win-x64-setup.exe",
      href: "https://tyhco.creativecr.es/releases/Tyhco-Tucan-0.1.0-win-x64-setup.exe",
      formats: ".pptx · .deckcraft · .pdf",
      summary:
        "Diseño vectorial de diapositivas, animaciones fluidas, transiciones, notas, vista de presentador local y recuperación instantánea.",
      sha256: "9f9e979b31f5f6eefd34b4db65e69c3ea2c7c296de593e3d3e4b3b5b5d7d6881 (83.9 MB)",
    },
    {
      id: "colibri",
      kind: "module",
      title: "Colibrí — Inteligencia de Negocios",
      module: "colibri",
      accent: "#9D4EDD",
      version: "0.1.0",
      filename: "Tyhco-Colibri-0.1.0-win-x64-setup.exe",
      href: "https://tyhco.creativecr.es/releases/Tyhco-Colibri-0.1.0-win-x64-setup.exe",
      formats: ".ccrbi.json · .xlsx · .csv · .docx · .pptx · .pdf",
      summary:
        "Estudio BI local-first con modelado relacional, medidas deterministas, consultas, filtrado cruzado y visualizaciones Apache ECharts.",
      sha256: "32e6e59fbfcad7c3373638260a21dc812fd663727df549f51231805d89a3b1fc (83.9 MB)",
    },
    {
      id: "board",
      kind: "module",
      title: "Tablero de Misión — Pizarra Espacial",
      module: "board",
      accent: "#FF5A36",
      version: "0.1.0",
      filename: "Tyhco-Tablero-0.1.0-win-x64-setup.exe",
      href: "https://tyhco.creativecr.es/releases/Tyhco-Tablero-0.1.0-win-x64-setup.exe",
      formats: ".ccrboard.json · .xlsx · .docx · .pptx · .pdf · .svg · .png",
      summary:
        "Lienzo infinito para tarjetas, checklists, marcos agrupables, trazos libres, conectores e informes directos hacia Yigüirro.",
      sha256: "44d2916a08a9bc574ba0c2b3d61e0919e27ab8a00b1c4487b8e2505abc5965fa (83.9 MB)",
    },
  ],
};

interface ProgramStory {
  id: ModuleKind;
  name: string;
  role: string;
  colorName: string;
  hex: string;
  iconName: string;
  formats: string;
  whyName: string;
  whyColor: string;
  ctaLabel: string;
}

const PROGRAM_STORIES: ProgramStory[] = [
  {
    id: "yiguirro",
    name: "Yigüirro",
    role: "Procesador de texto",
    colorName: "Azul Eléctrico",
    hex: "#00A8FF",
    iconName: "tyhco:yiguirro",
    formats: MODULES_META.yiguirro.formats,
    whyName:
      "Es el ave nacional de Costa Rica, reconocida por su canto melodioso y narrativo que anuncia las lluvias. En la suite simboliza la voz, la palabra escrita, el dictado local, la redacción clara con SymSpell ES/EN y la comunicación de ideas.",
    whyColor:
      "El azul eléctrico transmite claridad, precisión editorial y lectura descansada sobre papeles artesanales.",
    ctaLabel: "Abrir Yigüirro Online",
  },
  {
    id: "hormiga",
    name: "Hormiga",
    role: "Hojas de cálculo",
    colorName: "Verde Menta",
    hex: "#00E599",
    iconName: "tyhco:hormiga",
    formats: MODULES_META.hormiga.formats,
    whyName:
      "Las hormigas (como las zompopas de nuestros bosques) son el ejemplo perfecto de organización, trabajo en equipo, estructura sistemática y manejo incansable de datos y recursos para celdas, fórmulas, contabilidad, inventarios y cálculo en paralelo.",
    whyColor:
      "El verde menta evoca actividad viva, orden numérico, crecimiento y visualización de métricas en tiempo real.",
    ctaLabel: "Abrir Hormiga Online",
  },
  {
    id: "tucan",
    name: "Tucán",
    role: "Presentaciones",
    colorName: "Ámbar Cálido",
    hex: "#FFB000",
    iconName: "tyhco:tucan",
    formats: MODULES_META.tucan.formats,
    whyName:
      "Es una de las aves más icónicas y visualmente impactantes de Costa Rica por su pico vibrante y su presencia escénica. Representa impacto visual, proyección, storytelling y exposición de ideas ante una audiencia.",
    whyColor:
      "El ámbar cálido remite a luz de proyección, escenarios y estética retrofuturista de consola clásica.",
    ctaLabel: "Abrir Tucán Online",
  },
  {
    id: "colibri",
    name: "Colibrí",
    role: "Inteligencia de Negocios",
    colorName: "Violeta Iridescente",
    hex: "#9D4EDD",
    iconName: "tyhco:colibri",
    formats: MODULES_META.colibri.formats,
    whyName:
      "Como el colibrí que extrae néctar con precisión milimétrica y agilidad en vuelo, este módulo destila tablas CSV, JSON u hojas de Hormiga en modelos relacionales, medidas y tableros vivos.",
    whyColor:
      "El violeta iridescente #9D4EDD evoca energía analítica, síntesis visual instantánea y contraste nítido sobre Hardware Marfil.",
    ctaLabel: "Abrir Colibrí BI Online",
  },
  {
    id: "board",
    name: "Tablero",
    role: "Pizarra espacial",
    colorName: "Coral Energético",
    hex: "#FF5A36",
    iconName: "tyhco:tablero",
    formats: MODULES_META.board.formats,
    whyName:
      "Es la mesa de trabajo donde convergen las aves y la hormiga: un lienzo infinito para bocetar arquitectura, conectar ideas, organizar checklists y transformar el mapa visual en informes para Yigüirro.",
    whyColor:
      "El coral energético aporta foco creativo sobre planos luminosos y separación clara para anotaciones activas.",
    ctaLabel: "Abrir Tablero Online",
  },
];

const CARD_STOCK_OPTIONS: ReadonlyArray<{ id: CardStock; label: string; swatch: string }> = [
  { id: "manila", label: "Manila", swatch: "#f1e2bd" },
  { id: "mint", label: "Menta", swatch: "#d3e8c8" },
  { id: "sky", label: "Cielo", swatch: "#cfe0ef" },
  { id: "salmon", label: "Salmón", swatch: "#f3cdb6" },
];

const QUICK_PUNCH_CODES = ["TYHCO", "YIGUIRRO", "HORMIGA", "TUCAN", "COLIBRI", "TABLERO", "APOLLO 11"] as const;

type VerifiedLaunchTarget =
  | { target: "hub"; label: string; accent: string }
  | { target: ModuleKind; label: string; accent: string };

function resolvePunchCommand(raw: string): VerifiedLaunchTarget | null {
  const normalized = raw.trim().toUpperCase();
  if (normalized === "TYHCO" || normalized === "CREATIVECR" || normalized === "APOLLO 11") {
    return { target: "hub", label: "Entrar a la Estación Central Tyhco", accent: "#00A8FF" };
  }
  if (normalized === "YIGUIRRO") {
    return { target: "yiguirro", label: "Lanzar Yigüirro (Documentos)", accent: "#00A8FF" };
  }
  if (normalized === "HORMIGA") {
    return { target: "hormiga", label: "Lanzar Hormiga (Cálculo)", accent: "#00E599" };
  }
  if (normalized === "TUCAN" || normalized === "TUCÁN") {
    return { target: "tucan", label: "Lanzar Tucán (Presentaciones)", accent: "#FFB000" };
  }
  if (normalized === "TABLERO" || normalized === "BOARD") {
    return { target: "board", label: "Lanzar Tablero de Misión", accent: "#FF5A36" };
  }
  if (normalized === "COLIBRI" || normalized === "COLIBRÍ") {
    return { target: "colibri", label: "Lanzar Colibrí (BI Visual)", accent: "#9D4EDD" };
  }
  return null;
}

export function LandingView() {
  const {
    theme,
    toggleTheme,
    setViewMode,
    createSession,
    setCommandPaletteOpen,
    sessions,
    busy,
  } = useSuiteStore();

  const [manifest, setManifest] = useState<DownloadsManifest>(FALLBACK_MANIFEST);
  const [punchValue, setPunchValue] = useState("TYHCO");
  const [cardStock, setCardStock] = useState<CardStock>("manila");
  const [punchSound, setPunchSound] = useState(true);
  const [verifiedLaunch, setVerifiedLaunch] = useState<VerifiedLaunchTarget | null>(null);
  const [navScrolled, setNavScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastYRef = useRef(0);
  const anchorYRef = useRef(0);
  const dirRef = useRef<"up" | "down">("up");

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const onScroll = () => {
      const currentY = el.scrollTop;
      const lastY = lastYRef.current;
      setNavScrolled(currentY > 8);

      if (currentY <= 68) {
        setNavHidden(false);
        anchorYRef.current = currentY;
        dirRef.current = "up";
        lastYRef.current = currentY;
        return;
      }

      if (currentY > lastY) {
        if (dirRef.current !== "down") {
          dirRef.current = "down";
          anchorYRef.current = lastY;
        }
        if (currentY - anchorYRef.current >= 10) {
          setNavHidden(true);
        }
      } else if (currentY < lastY) {
        if (dirRef.current !== "up") {
          dirRef.current = "up";
          anchorYRef.current = lastY;
        }
        if (anchorYRef.current - currentY >= 8) {
          setNavHidden(false);
        }
      }

      lastYRef.current = currentY;
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/downloads.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DownloadsManifest | null) => {
        if (active && data && Array.isArray(data.packages)) {
          setManifest(data);
        }
      })
      .catch(() => {
        // Fallback offline manifest already loaded
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => scheduleIdleWasmWarmup(), []);

  const enterWorkspace = () => {
    setViewMode(sessions.length > 0 ? "editor" : "hub");
  };

  return (
    <div ref={rootRef} className="ccr-landing-root">
      {/* Sticky Top Bar (full-width flush top edge like reference transition) */}
      <header
        className={`ccr-landing-nav${navScrolled ? " is-scrolled" : ""}${navHidden ? " is-hidden" : ""}`}
      >
        <div className="ccr-landing-nav-inner">
          <button
            type="button"
            className="ccr-landing-brand"
            onClick={enterWorkspace}
            title="Entrar al Workspace de Tyhco Online"
          >
            <span className="ccr-landing-icon-plate">
              <SuiteIcon icon="tyhco:workspace" size={28} />
            </span>
            <div>
              <div className="ccr-landing-brand-title">TYHCO</div>
              <div className="ccr-landing-brand-sub">tyhco.creativecr.es · v{manifest.version}</div>
            </div>
          </button>

          <nav className="ccr-landing-nav-links" aria-label="Navegación principal">
            <a href="#por-que-tyhco">Por qué Tyhco</a>
            <a href="#estacion-hollerith">Tarjeta Hollerith</a>
            <a href="#programas">Programas</a>
            <a href="#descargas">Descargas</a>
          </nav>

          <div className="ccr-landing-nav-actions">
            <button
              type="button"
              className="ccr-landing-btn sm"
              onClick={toggleTheme}
              title="Cambiar entre Hardware Marfil y Consola Nocturna"
            >
              <SuiteIcon icon={theme === "ivory" ? "ph:moon-stars" : "ph:sun"} size={16} />
              <span>{theme === "ivory" ? "Nocturna" : "Marfil"}</span>
            </button>
            <button
              type="button"
              className="ccr-landing-btn primary sm"
              onClick={enterWorkspace}
              disabled={busy}
            >
              <SuiteIcon icon="ph:rocket-launch" size={16} />
              <span>Entrar a Tyhco Online</span>
            </button>
          </div>
        </div>

        <div className="ccr-landing-spectrum" aria-hidden="true">
          <span style={{ background: "#00A8FF" }} />
          <span style={{ background: "#00E599" }} />
          <span style={{ background: "#FFB000" }} />
          <span style={{ background: "#FF5A36" }} />
          <span style={{ background: "#9D4EDD" }} />
        </div>
      </header>

      <div className="ccr-landing-container">

        <main>
          {/* Hero */}
          <section className="ccr-landing-hero" aria-labelledby="hero-title">
            <div>
              <div className="ccr-landing-eyebrow">
                <SuiteIcon icon="ph:globe" size={14} />
                <span>Suite Ofimática Local-First &amp; Online · creativecr.es</span>
              </div>

              <h1 id="hero-title" className="ccr-landing-h1">
                La oficina libre de Costa Rica: escribe, calcula y presenta sin depender de la nube.
              </h1>

              <p className="ccr-landing-lead">
                <strong>Tyhco</strong> reúne cinco herramientas de oficina inspiradas en la fauna de Costa Rica:
                trabaja al instante en <strong>tyhco.creativecr.es</strong> con autoguardado sin pérdida, fuentes SIL
                OFL locales, ortografía SymSpell, dictado por voz, traducción dual y tableros BI en Colibrí, o descarga
                la suite completa para Windows sin suscripciones ni telemetría.
              </p>

              <div className="ccr-landing-cta-row">
                <button
                  type="button"
                  className="ccr-landing-btn primary"
                  onClick={enterWorkspace}
                  disabled={busy}
                >
                  <SuiteIcon icon="ph:arrow-right" size={17} />
                  <span>Entrar a la Suite Online</span>
                </button>
                <a className="ccr-landing-btn" href="#descargas">
                  <SuiteIcon icon="ph:download-simple" size={17} />
                  <span>Descargar Suite o Módulos</span>
                </a>
                <button
                  type="button"
                  className="ccr-landing-btn"
                  onClick={() => setCommandPaletteOpen(true)}
                >
                  <SuiteIcon icon="ph:command" size={17} />
                  <span>Paleta Ctrl+K</span>
                </button>
              </div>

              <div className="ccr-landing-quick-modules">
                <span className="ccr-landing-quick-label">Abrir módulo directo en línea:</span>
                {PROGRAM_STORIES.map((prog) => (
                  <button
                    key={prog.id}
                    type="button"
                    className="ccr-landing-chip"
                    style={{ "--chip-accent": prog.hex } as React.CSSProperties}
                    onPointerEnter={() => prefetchModuleWasm(prog.id)}
                    onFocus={() => prefetchModuleWasm(prog.id)}
                    onClick={() => void createSession(prog.id)}
                    disabled={busy}
                  >
                    <span className="ccr-landing-icon-plate compact">
                      <SuiteIcon icon={prog.iconName} size={15} />
                    </span>
                    <span>{prog.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <aside id="por-que-tyhco" className="ccr-landing-console-box">
              <div>
                <div className="ccr-landing-eyebrow" style={{ marginBottom: 10 }}>
                  <SuiteIcon icon="ph:sparkle" size={14} />
                  <span>¿Por qué la suite se llama Tyhco?</span>
                </div>
                <p className="ccr-landing-story-block" style={{ marginBottom: 12 }}>
                  <strong>Tyhco</strong> reúne las iniciales de las herramientas que conviven bajo un
                  mismo techo —<strong>Tucán</strong>, <strong>Yigüirro</strong>, <strong>Hormiga</strong>,{" "}
                  <strong>Colibrí</strong> y el <strong>Tablero de Misión</strong>— y, al pronunciarse
                  «tico», rinde homenaje al ingenio costarricense que da vida a esta fauna digital. Es
                  un espacio ordenado donde tus textos, hojas de cálculo, presentaciones, tableros BI y
                  pizarras conversan en formatos abiertos (<code>.docx</code>, <code>.xlsx</code>,{" "}
                  <code>.pptx</code>, <code>.pdf</code>) bajo tu control absoluto.
                </p>
                <p className="ccr-landing-story-block">
                  Arquitectura <strong>100 % local-first</strong>: motores Rust compilados a WebAssembly y
                  escritorio Tauri v2, tipografía curada <em>Space Grotesk</em> / <em>Plus Jakarta Sans</em> /{" "}
                  <em>JetBrains Mono</em> y recuperación automática en IndexedDB y disco.
                </p>
              </div>

              <div className="ccr-landing-stat-grid">
                <div className="ccr-landing-stat">
                  <div className="ccr-landing-stat-val">5 módulos</div>
                  <div className="ccr-landing-stat-lbl">Web Online y descarga modular</div>
                </div>
                <div className="ccr-landing-stat">
                  <div className="ccr-landing-stat-val">0 nube forzada</div>
                  <div className="ccr-landing-stat-lbl">Archivos siempre en tus manos</div>
                </div>
                <div className="ccr-landing-stat">
                  <div className="ccr-landing-stat-val">Autoguardado</div>
                  <div className="ccr-landing-stat-lbl">Respaldo binario sin pérdida</div>
                </div>
                <div className="ccr-landing-stat">
                  <div className="ccr-landing-stat-val">Rust + WASM</div>
                  <div className="ccr-landing-stat-lbl">Carga gzip en streaming y Tauri</div>
                </div>
              </div>
            </aside>
          </section>

          {/* Interactive IBM 029 Hollerith Punch Card Station */}
          <section
            id="estacion-hollerith"
            className="ccr-landing-section"
            aria-labelledby="hollerith-title"
          >
            <div className="ccr-hollerith-stage">
              <div className="ccr-hollerith-grid-bg" aria-hidden="true" />
              <div className="ccr-hollerith-glow" aria-hidden="true" />

              <div className="ccr-hollerith-inner">
                <div className="ccr-hollerith-head">
                  <div>
                    <p className="ccr-hollerith-kicker">Estación de control · Tarjeta IBM 029</p>
                    <h2 id="hollerith-title" className="ccr-hollerith-title">
                      Perfora tu código de acceso<span className="ccr-hollerith-cursor">_</span>
                    </h2>
                    <p className="ccr-hollerith-desc">
                      Codificación Hollerith auténtica columna por columna. Pasa el cursor sobre cualquier columna
                      para leer sus perforaciones y alimenta el lector con{" "}
                      <code>TYHCO</code>, <code>YIGUIRRO</code>, <code>HORMIGA</code>, <code>TUCAN</code>,{" "}
                      <code>COLIBRI</code>, <code>TABLERO</code> o <code>APOLLO 11</code>.
                    </p>
                  </div>

                  <div className="ccr-hollerith-controls">
                    <div className="ccr-hollerith-stock-group" role="group" aria-label="Color de cartulina">
                      {CARD_STOCK_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`ccr-hollerith-stock-btn ${cardStock === opt.id ? "is-active" : ""}`}
                          onClick={() => setCardStock(opt.id)}
                          title={`Cartulina ${opt.label}`}
                        >
                          <span className="ccr-hollerith-swatch" style={{ backgroundColor: opt.swatch }} />
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setPunchSound((s) => !s)}
                      aria-pressed={punchSound}
                      className="ccr-hollerith-sound-btn"
                    >
                      <svg
                        viewBox="0 0 16 16"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M2.5 6h2l3-2.5v9L4.5 10h-2z" />
                        {punchSound ? (
                          <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9" />
                        ) : (
                          <path d="m10.5 6 4 4m0-4-4 4" />
                        )}
                      </svg>
                      <span>{punchSound ? "Sonido" : "Silencio"}</span>
                    </button>
                  </div>
                </div>

                <div className="ccr-hollerith-chips">
                  <span className="ccr-hollerith-chips-label">Códigos rápidos:</span>
                  {QUICK_PUNCH_CODES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      className={`ccr-hollerith-code-chip ${punchValue.toUpperCase() === code ? "is-active" : ""}`}
                      onClick={() => {
                        setPunchValue(code);
                        setVerifiedLaunch(null);
                      }}
                    >
                      {code}
                    </button>
                  ))}
                </div>

                <PunchCardInput
                  label="Tarjeta de comando Tyhco"
                  placeholder="Escribe un comando o módulo para perforar la tarjeta…"
                  value={punchValue}
                  onValueChange={(val) => {
                    setPunchValue(val);
                    setVerifiedLaunch(null);
                  }}
                  stock={cardStock}
                  formLabel="TYHCO · CR-029"
                  sound={punchSound}
                  onRead={async (val) => {
                    await new Promise((r) => setTimeout(r, 220));
                    const match = resolvePunchCommand(val);
                    if (match) {
                      setVerifiedLaunch(match);
                      return true;
                    }
                    setVerifiedLaunch(null);
                    return "Código no reconocido · Usa TYHCO, YIGUIRRO, HORMIGA, TUCAN, TABLERO o COLIBRI";
                  }}
                />

                {verifiedLaunch && (
                  <div className="ccr-hollerith-launch-bar" role="status">
                    <span>Tarjeta verificada por el lector óptico:</span>
                    <button
                      type="button"
                      className="ccr-landing-btn primary sm"
                      style={{ backgroundColor: verifiedLaunch.accent, color: "#09111a" }}
                      disabled={busy}
                      onClick={() => {
                        if (verifiedLaunch.target === "hub") {
                          enterWorkspace();
                        } else {
                          void createSession(verifiedLaunch.target);
                        }
                      }}
                    >
                      <SuiteIcon icon="ph:play" size={14} />
                      <span>{verifiedLaunch.label}</span>
                    </button>
                  </div>
                )}

                <p className="ccr-hollerith-footnote">
                  Prueba escribir un carácter sin código Hollerith, como <code>^</code> o <code>~</code>: perfora toda
                  la columna (enlazado) y atasca el lector mecánico.
                </p>
              </div>
            </div>
          </section>

          {/* Programs & Color Symbolism */}
          <section id="programas" className="ccr-landing-section" aria-labelledby="programas-title">
            <div className="ccr-landing-section-head">
              <div>
                <h2 id="programas-title" className="ccr-landing-h2">
                  Nombre, identidad y color de cada programa
                </h2>
                <p className="ccr-landing-sub">
                  Cada herramienta de Tyhco toma el carácter de un símbolo vivo de Costa Rica y un color calibrado
                  para su disciplina. Ábrelos aquí mismo en el navegador o descárgalos individualmente.
                </p>
              </div>
            </div>

            <div className="ccr-landing-programs-grid">
              {PROGRAM_STORIES.map((prog) => {
                const dlPkg = manifest.packages.find((p) => p.id === prog.id);
                return (
                  <article
                    key={prog.id}
                    className="ccr-landing-program-card"
                    style={{ "--card-accent": prog.hex } as React.CSSProperties}
                  >
                    <div className="ccr-landing-program-top">
                      <div className="ccr-landing-program-id">
                        <span className="ccr-landing-icon-plate">
                          <SuiteIcon icon={prog.iconName} size={30} />
                        </span>
                        <div>
                          <h3 className="ccr-landing-program-name">{prog.name}</h3>
                          <div className="ccr-landing-program-role">{prog.role}</div>
                        </div>
                      </div>
                      <span className="ccr-landing-color-pill">
                        <span
                          className="ccr-landing-color-dot"
                          style={{ backgroundColor: prog.hex }}
                        />
                        <span>
                          {prog.colorName} {prog.hex}
                        </span>
                      </span>
                    </div>

                    <p className="ccr-landing-story-block">
                      <strong>Por qué {prog.name}:</strong> {prog.whyName}
                    </p>
                    <p className="ccr-landing-story-block">
                      <strong>El color:</strong> {prog.whyColor}
                    </p>

                    <div className="ccr-landing-formats">Formatos: {prog.formats}</div>

                    <div className="ccr-landing-card-actions">
                      <button
                        type="button"
                        className="ccr-landing-btn primary sm"
                        style={{
                          backgroundColor: prog.hex,
                          color: prog.id === "colibri" ? "#FFFFFF" : "#0B0F17",
                        }}
                        onPointerEnter={() => prefetchModuleWasm(prog.id)}
                        onFocus={() => prefetchModuleWasm(prog.id)}
                        onClick={() => void createSession(prog.id)}
                        disabled={busy}
                      >
                        <SuiteIcon icon="ph:play" size={14} />
                        <span>{prog.ctaLabel}</span>
                      </button>
                      {dlPkg && dlPkg.availableOnWeb !== false ? (
                        <a className="ccr-landing-btn sm" href={dlPkg.href} download={dlPkg.filename}>
                          <SuiteIcon icon="ph:download-simple" size={14} />
                          <span>Descargar módulo</span>
                        </a>
                      ) : dlPkg ? (
                        <a className="ccr-landing-btn sm" href="#descargas">
                          <SuiteIcon icon="ph:package" size={14} />
                          <span>Ver paquete Windows</span>
                        </a>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Downloads */}
          <section id="descargas" className="ccr-landing-section" aria-labelledby="descargas-title">
            <div className="ccr-landing-section-head">
              <div>
                <h2 id="descargas-title" className="ccr-landing-h2">
                  Descarga Tyhco completo o por módulo
                </h2>
                <p className="ccr-landing-sub">
                  Plataforma: {manifest.platform} · Versión {manifest.version} · Paquetes verificados con firma
                  SHA-256 local.
                </p>
              </div>
              <button type="button" className="ccr-landing-btn sm" onClick={enterWorkspace}>
                <SuiteIcon icon="ph:monitor" size={15} />
                <span>Usar Tyhco Online ahora</span>
              </button>
            </div>

            <div className="ccr-landing-downloads-grid">
              {manifest.packages.map((pkg) => {
                const iconName =
                  pkg.module === "workspace"
                    ? "tyhco:workspace"
                    : pkg.module === "board"
                      ? "tyhco:tablero"
                      : `tyhco:${pkg.module}`;
                return (
                  <article
                    key={pkg.id}
                    className="ccr-landing-dl-card"
                    style={{ borderLeft: `3px solid ${pkg.accent}` }}
                  >
                    <div className="ccr-landing-dl-head">
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span className="ccr-landing-icon-plate">
                          <SuiteIcon icon={iconName} size={22} />
                        </span>
                        <div>
                          <h3 className="ccr-landing-dl-title">{pkg.title}</h3>
                          <div className="ccr-landing-formats">{pkg.formats}</div>
                        </div>
                      </div>
                    </div>

                    <p className="ccr-landing-story-block">{pkg.summary}</p>

                    <div className="ccr-landing-dl-sha">
                      SHA-256: {pkg.sha256}
                    </div>

                    <div className="ccr-landing-card-actions">
                      {pkg.availableOnWeb !== false ? (
                        <a className="ccr-landing-btn sm" href={pkg.href} download={pkg.filename}>
                          <SuiteIcon icon="ph:download-simple" size={14} />
                          <span>{pkg.filename}</span>
                        </a>
                      ) : (
                        <span className="ccr-badge" title="Paquete compilado en escritorio (próxima publicación externa)">
                          <SuiteIcon icon="ph:windows-logo" size={13} />
                          <span>Instalador Windows listo · Publicación externa próximamente</span>
                        </span>
                      )}
                      <button
                        type="button"
                        className="ccr-landing-btn sm"
                        onPointerEnter={() => {
                          if (pkg.module !== "workspace") prefetchModuleWasm(pkg.module);
                        }}
                        onClick={() => {
                          if (pkg.module === "workspace") {
                            enterWorkspace();
                          } else {
                            void createSession(pkg.module);
                          }
                        }}
                        disabled={busy}
                      >
                        <SuiteIcon icon="ph:globe" size={14} />
                        <span>Abrir en línea</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </main>

        {/* Footer */}
        <footer className="ccr-landing-footer">
          <div>
            <strong>Tyhco</strong> · Suite Ofimática Local-First &amp; Online de{" "}
            <strong>CreativeCR</strong> (<code>tyhco.creativecr.es</code>)
          </div>
          <div className="ccr-landing-footer-links">
            <span className="ccr-landing-share-label">Síguenos:</span>
            <a
              className="ccr-landing-btn sm"
              href="https://www.facebook.com/creativecr.es"
              target="_blank"
              rel="noopener noreferrer"
              title="Facebook de CreativeCR"
            >
              <SuiteIcon icon="ph:facebook-logo" size={14} />
              <span>Facebook</span>
            </a>
            <a
              className="ccr-landing-btn sm"
              href="https://www.instagram.com/creativecr.es/"
              target="_blank"
              rel="noopener noreferrer"
              title="Instagram de CreativeCR"
            >
              <SuiteIcon icon="ph:instagram-logo" size={14} />
              <span>Instagram</span>
            </a>
            <a
              className="ccr-landing-btn sm"
              href="https://www.tiktok.com/@creaticr.es"
              target="_blank"
              rel="noopener noreferrer"
              title="TikTok de CreativeCR"
            >
              <SuiteIcon icon="ph:tiktok-logo" size={14} />
              <span>TikTok</span>
            </a>
            <a
              className="ccr-landing-btn sm"
              href="https://wa.me/50660219117"
              target="_blank"
              rel="noopener noreferrer"
              title="WhatsApp de CreativeCR"
            >
              <SuiteIcon icon="ph:whatsapp-logo" size={14} />
              <span>WhatsApp</span>
            </a>
            <button type="button" className="ccr-landing-btn sm" onClick={enterWorkspace}>
              <SuiteIcon icon="ph:house-line" size={14} />
              <span>Workspace Hub</span>
            </button>
            <a
              className="ccr-landing-btn sm"
              href="https://creativecr.es"
              target="_blank"
              rel="noopener noreferrer"
            >
              <SuiteIcon icon="ph:globe" size={14} />
              <span>creativecr.es</span>
            </a>
          </div>
        </footer>
      </div>
    </div>
  );
}
