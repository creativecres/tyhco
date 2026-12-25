# Tyhco (`tyhco.creativecr.es`)

Suite ofimática unificada **local-first** de **CreativeCR (`creativecr.es`)**, controlable mediante **MCP (Model Context Protocol)** y construida con **Rust (Edition 2024) + Tauri v2 + React 19 + TypeScript**, con estética retrofuturista de estación de control (Hardware Marfil / Consola Nocturna).

Licencia dual permisiva: **MIT OR Apache-2.0**.

---

## Módulos de la Suite (5 Módulos)

| Módulo | Motor | Formatos Principales | Color de Acento | Ícono Oficial |
|---|---|---|---|---|
| **Yigüirro** | `vendor/wordcraft` (`wordcraft-engine`, WASM/Rust) | `.docx` / `.odt` / `.pdf` / `.md` | `#00A8FF` (Azul eléctrico) | `src/assets/icons/yiguirro.svg` |
| **Hormiga** | `vendor/gridcraft` (`gridcraft-engine`, WASM/Rust) | `.xlsx` / `.ods` / `.csv` | `#00E599` (Verde menta) | `src/assets/icons/hormiga.svg` |
| **Tucán** | `vendor/deckcraft` (`deckcraft-engine`, WASM/Rust + Lienzo Espacial) | `.pptx` / `.deckcraft` / `.pdf` | `#FFB000` (Ámbar cálido) | `src/assets/icons/tucan.svg` |
| **Colibrí BI** | Analítica BI local (Apache ECharts + modelo de datos) | `.ccrbi.json` / `.csv` / `.xlsx` | `#9D4EDD` (Violeta analítico) | `src/assets/icons/colibri.svg` |
| **Tablero de Misión** | `src-tauri/crates/suite-board` (lienzo espacial v2) | `.ccrboard.json` / `.md` / `.svg` | `#FF5A36` (Naranja señal) | `src/assets/icons/tablero.svg` |

## Estructura del Proyecto

```text
office/
├── vendor/
│   ├── craft-i18n/        # Catálogo de traducciones oficiales (es)
│   ├── wordcraft/         # Motor WordCraft -> Yigüirro
│   ├── gridcraft/         # Motor GridCraft -> Hormiga
│   └── deckcraft/         # Motor DeckCraft -> Tucán
├── src-tauri/
│   ├── Cargo.toml         # Workspace principal Rust + Tauri v2
│   ├── src/main.rs        # Ventana Tauri v2 o servidor --mcp (stdio)
│   └── crates/            # suite-core, suite-docs, suite-sheets, suite-slides, suite-board
├── public/
│   ├── apps/              # Bundles WASM (yiguirro, hormiga, tucan) + touch-bridge.js
│   ├── sw.js              # Service Worker PWA offline
│   └── downloads.json     # Manifiesto de instaladores Windows + SHA-256
├── src/
│   ├── assets/icons/      # Emblema Tyhco + SVGs oficiales de los 5 módulos
│   ├── shell/             # Estación de control, paleta Ctrl+K, drawer MCP y Diagnóstico
│   ├── editors/           # Yigüirro, Hormiga, Tucán (+ Lienzo Espacial), Colibrí BI y Tablero
│   ├── theme/             # Tokens Hardware Marfil / Consola Nocturna
│   └── lib/               # IPC Tauri, store Zustand, autoguardado, versiones y búsqueda global
├── scripts/               # build-wasm-apps.ps1, build-release.ps1, package-releases.ps1, dev-desktop.ps1
└── fonts/                 # Tipografías locales SIL OFL 1.1 (Space Grotesk, Plus Jakarta Sans, Inter, JetBrains Mono)
```

## Requisitos de Desarrollo

- **Rust**: `1.95+` (`edition = "2024"`, `resolver = "3"`) + target `wasm32-unknown-unknown` + `wasm-bindgen-cli`
- **Node.js**: `20+` y `npm`
- **Windows Desktop (Tauri v2)**: Visual Studio 2022 (MSVC Build Tools), NSIS y WebView2 Runtime

## Comandos Principales

```powershell
# Desarrollo web local (http://localhost:1420)
npm install
npm run dev

# Validación TypeScript y build web con compresión WASM (.wasm.br + .wasm.gzbin)
npm run typecheck
npm run build

# Recompilar los 3 motores WASM (Yigüirro, Hormiga, Tucán)
.\scripts\build-wasm-apps.ps1

# Escritorio Tauri v2 (desarrollo y producción)
.\scripts\dev-desktop.ps1
.\scripts\build-release.ps1
.\scripts\package-releases.ps1
```
