# HANDOFF — Tyhco (`tyhco.creativecr.es` / `creativecr.es`)

Documentación técnica de entrega para **Tyhco (CreativeCR, antes "Nido")**: suite ofimática unificada **local-first**, controlable mediante **MCP (Model Context Protocol)** y construida sobre **Rust (Edition 2024) + Tauri v2 + React 19 + TypeScript**, con estética retrofuturista de estación de control (Hardware Marfil / Consola Nocturna).

---

## 1. Estado del Proyecto (Fases 1 a 14 Completadas)

| Fase | Alcance | Estado |
|---|---|---|
| **Fase 1** | Reorganización de motores en `vendor/`, preservación byte-a-byte de SVGs oficiales, fuentes OFL en `fonts/`, licencias (`MIT OR Apache-2.0`) y bootstrap Vite/TypeScript | Completada |
| **Fase 2** | Workspace Rust `src-tauri/` con 5 crates (`suite-core`, `suite-docs`, `suite-sheets`, `suite-slides`, `suite-board`), protocolo `ccr://` y servidor MCP JSON-RPC 2.0 unificado | Completada |
| **Fase 3** | Sistema visual retrofuturista (Marfil / Consola Nocturna), rail con emblemas locales, barra de canales sin Ribbon, paleta `cmdk` (`Ctrl+K`/`Cmd+K`), inspector técnico y consola MCP en vivo | Completada |
| **Fase 4** | Editores especializados iniciales y Tablero de Misión espacial (`.ccrboard.json`) | Completada |
| **Fase 5** | Optimización de chunks Vite, compilación de `creativecr-workspace.exe`, prueba E2E real sobre `--mcp` por `stdio`, scripts auxiliares y `HANDOFF.md` | Completada |
| **Fase 6** | Inspección completa de APIs y controles de cada motor | Completada |
| **Fase 7** | Drag & Drop nativo de Tauri (`onDragDropEvent` en `AppShell.tsx`), CSP y `scripts/build-release.ps1` | Completada |
| **Fase 8** | Alojamiento WASM completo de las 3 apps originales (**Yigüirro**, **Hormiga**, **Tucán** con Ribbon completo vía `?host=parent`), persistencia instantánea de pestañas en `EditorStage`, puente binario Tauri (`workspace_read_file_bytes` / `workspace_write_file_bytes`) y potenciación completa de **Tablero de Misión (`suite-board` v2)** | Completada |
| **Fase 9** | Diseño 100 % responsivo sin desbordes horizontales (`console.css`, `editors.css`), corrección de recorte vertical en banner Hub (`flex-shrink: 0`), mejora de contraste en tema **Hardware Marfil** y superficies oscuras (`tokens.css`, `console.css`, `McpDrawer.tsx`), localización por defecto al **español** en las 3 apps WASM (`vendor/craft-i18n`), reemplazo completo de vistas **Acerca de** / **About** y emblemas upstream por identidad **CreativeCR (`creativecr.es`)** en Yigüirro, Hormiga y Tucán, y modal unificado **Licencias, Créditos y Agradecimientos** (`LicensesModal.tsx`) | Completada |
| **Fase 10** | Identidad oficial **Nido**, íconos multiresolución Windows (`src-tauri/icons/`), asociaciones de archivo en Windows, arranque directo por `--module` / `?module=`, sincronización automática Marfil/Nocturna hacia editores WASM, español completo en **Tucán** (`deckcraft-web`), **Landing Page oficial (`landing/`)** con historia cromática y descargas modulares, integración en **creativecr.es** (`projects/nido.json`, `ecosistema.html`, `recursos-gratuitos.html`), instaladores Windows `.exe`/`.msi` e instaladores `.exe` individuales por módulo con icono propio y SHA-256 reales | Completada |
| **Fase 11** | Actualización integral a **5 módulos** (`Yigüirro`, `Hormiga`, `Tucán`, `Colibrí`, `Tablero`): identidad del emblema Nido, paquete modular `Nido-Colibri`, landing integrada/estática, descargas y licencias, arranque nativo `--module colibri` para el editor local de Colibrí y deploy de producción en Netlify | Completada |
| **Fase 12** | Interoperabilidad de formatos para **Tablero** y **Colibrí**: apertura global por módulo nativo, importación de Yigüirro/Hormiga/Tucán/Tablero/Colibrí, extracción headless Rust (`workspace_extract_file`), conversión a tarjetas/tableros o tablas BI y soporte equivalente en navegador mediante sesiones WASM temporales | Completada |
| **Fase 13** | Paridad de archivo para **Tablero** y **Colibrí**: `Abrir`/`Guardar`/`Guardar como…` visibles (`Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+S`), exportación de copia compatible a `.csv`, `.json`, `.md`, `.html`, `.svg`/`.png` y, en escritorio, `.xlsx`, `.docx`, `.pptx` y `.pdf` mediante `workspace_export_compat`; regeneración de los 7 artefactos Windows y deploy Netlify | Completada |
| **Fase 14** | Instaladores modulares estilo Office: motor compartido `Nido.exe`, accesos independientes con `--standalone-module`, shell bloqueado al módulo instalado, registro de módulos instalados en HKCU, autoensamblado del acceso **Nido - Suite Completa** al detectar los 5 módulos y textos UTF-8 completos en NSIS | Completada |
| **Fase 15** | **Tucán Lienzo Espacial**: selector dual clásico/espacial, mapa infinito con paneo/zoom/retícula, escenas arrastrables con `x/y/scale/rotate/order`, ruta `#FFB000` numerada, reordenado sincronizado por `slide.move`, vista general y reproductor de cámara CSS 100 % offline | Completada |
| **Fase 16** | **Yigüirro PDF→DOC**: importador `formats::pdf` (hayro vía `craft_pdf::interpret`) que reconstruye líneas/párrafos como `Document` editable; `pdf` en `OPEN_EXTS` + firma `%PDF`; WASM `wordcraft-web` reconstruido. **Yigüirro ancho de página** (`view.zoom=pageWidth` al arrancar). **Tucán Lienzo**: reproductor medido por contenedor con zoom acotado (sin desborde), auto-encuadre inicial + botón Reorganizar (escenas visibles), selector de transición de cámara (vuelo/rápido/cine/corte, persistido en `nido.spatial`), tokens `--tc-*` para coherencia Marfil/Nocturna. Cache WASM bump `20261205-pdf1` | Completada |
| **Fase 18** | **SEO fino + responsive/touch**: repetición de palabras del H1 en el cuerpo ("libre", "depender de la nube"), sección "Comparte la suite" con 4 widgets de compartir, media queries del prerender (`≤640px`, `≥2200px`), `100dvh` para barras móviles, targets táctiles ≥40-44px bajo `pointer: coarse` (rail, keycaps, paleta cmdk, pestañas), inputs a 16px contra auto-zoom iOS | Completada |
| **Fase 17** | **Rebrand Nido → Tyhco** (acrónimo Tucán/Tablero, Yigüirro, Hormiga, Colibrí; se pronuncia «tico»): renombrado masivo de marca/copys/dominio, nuevo emblema octogonal (4 cuadrantes `#00A8FF`/`#00E599`/`#FFB000`/`#9D4EDD` + núcleo `#FF5A36` = Tablero), iconos Tauri regenerados (`tauri icon`), assets `tyhco-*.png`/`tyhco.svg`/`og-tyhco.png`, claves de storage `tyhco.*`/`tyhco_*` con migración automática `nido_*`→`tyhco_*` (`src/lib/brandMigration.ts`: localStorage, IndexedDB `tyhco_autosave_v1`/`tyhco_versions_v1`, CacheStorage `tyhco-wasm-v1`), `package.json`→`tyhco`, `tauri.conf.json` (`productName: "Tyhco"`, `es.creativecr.tyhco`), scripts NSIS/release, sitio Netlify renombrado `tyhco-creativecr` con dominio `tyhco.creativecr.es` (+ alias `nido.creativecr.es` para transición), instaladores `Tyhco_*` reconstruidos con SHA-256 nuevos | Completada |

---

## 2. Arquitectura y Mapa de Archivos

```text
office/
├── vendor/
│   ├── craft-i18n/            # Catálogo oficial de traducciones (commit e56d2624) para Yigüirro
│   ├── wordcraft/             # WordCraft v0.18.1 (es + branding CreativeCR) -> Yigüirro
│   ├── gridcraft/             # GridCraft v0.20.0 (es + branding CreativeCR) -> Hormiga
│   └── deckcraft/             # DeckCraft v0.20.0 (es + branding CreativeCR) -> Tucán
├── src-tauri/
│   ├── Cargo.toml             # Workspace Rust principal + patch krilla
│   ├── .cargo/config.toml     # net.git-fetch-with-cli = true
│   ├── tauri.conf.json        # Configuración Tauri v2 (devUrl localhost:1420, dist ../dist)
│   ├── capabilities/default.json
│   ├── src/
│   │   ├── main.rs            # Arranque --mcp (stdio) o ventana Tauri v2
│   │   ├── lib.rs             # Registro IPC y protocolo ccr://render/{docs|slides}
│   │   ├── state.rs           # Estado multisesión y telemetría MCP
│   │   ├── commands.rs        # Comandos #[tauri::command]
│   │   └── mcp.rs             # 20 herramientas MCP + servidor stdio + test 5 dominios
│   └── crates/
│       ├── suite-core/        # Tipos, errores, RecentStore y McpProtocol
│       ├── suite-docs/        # Adaptador Yigüirro
│       ├── suite-sheets/      # Adaptador Hormiga
│       ├── suite-slides/      # Adaptador Tucán
│       └── suite-board/       # Tablero de Misión espacial v2 (.ccrboard.json)
├── public/
│   ├── apps/
│   │   ├── yiguirro/          # Bundle WASM Yigüirro completo en español (app_bg.wasm + boot.js + index.html)
│   │   ├── hormiga/           # Bundle WASM Hormiga completo en español (app_bg.wasm + boot.js + index.html)
│   │   └── tucan/             # Bundle WASM Tucán completo en español (app_bg.wasm + boot.js + index.html)
│   ├── downloads.json         # Manifiesto web con 7 paquetes y SHA-256
│   └── releases/              # Binarios .exe/.msi publicados bajo /releases/
├── src/
│   ├── assets/icons/          # Emblemas Nido/Tablero + SVGs oficiales (yiguirro, hormiga, tucan, colibri)
│   ├── theme/                 # fonts.css, tokens.css, console.css (responsivo), editors.css
│   ├── lib/                   # types.ts, icons.ts, ipc.ts, store.ts, embeddedRegistry.ts, fileImport.ts, compatibilityExport.ts
│   ├── shell/                 # AppShell, ModuleRail, ChannelStrip, WorkspaceHub, CommandPalette, InspectorBay, McpDrawer, TelemetryBar, LicensesPage
│   └── editors/               # EmbeddedCraftHost, EditorStage (persistente), YiguirroEditor, HormigaEditor, TucanEditor + TucanSpatialCanvas, ColibriEditor, BoardEditor + boardUtils
├── fonts/                     # 17 archivos tipográficos y licencias SIL OFL 1.1
├── landing/                   # Landing estática oficial + downloads.json + releases/{exe,msi}
├── scripts/
│   ├── dev-desktop.ps1        # Inicializa vcvars64.bat y ejecuta npx tauri dev
│   ├── build-wasm-apps.ps1    # Compila wordcraft-web, gridcraft-web y deckcraft-web a wasm32 + wasm-bindgen
│   ├── build-release.ps1      # Inicializa vcvars64.bat y genera instaladores con npx tauri build
│   ├── prepare-tauri-dist.ps1 # Compila dist y excluye dist/releases del binario embebido
│   ├── package-releases.ps1   # Genera los 5 instaladores NSIS modulares, SHA-256 y sincroniza public/releases + downloads.json
│   ├── module-installer.nsi   # Plantilla NSIS por módulo: icono propio, instalación compartida, acceso --standalone-module y suite automática
│   └── run-mcp.ps1            # Ejecuta creativecr-workspace.exe --mcp
├── LICENSE-MIT
├── LICENSE-APACHE
├── NOTICE
├── ATTRIBUTION.md
└── HANDOFF.md
```

---

## 3. Resultados de Verificación Observados

### Frontend (TypeScript + Vite) y Módulos WASM
- `.\scripts\build-wasm-apps.ps1` (con `CRAFT_I18N_DIR=d:\WEB CREATIVECR\respaldo\office\vendor\craft-i18n`): **exit code 0**, genera los 3 motores completos en español e identidad CreativeCR/Nido en `public/apps/`:
  - `public/apps/yiguirro/app_bg.wasm`: `213,854,776` bytes (`wordcraft-web` + catálogo `craft-i18n`)
  - `public/apps/hormiga/app_bg.wasm`: `56,347,293` bytes (`gridcraft-web`)
  - `public/apps/tucan/app_bg.wasm`: `54,859,819` bytes (`deckcraft-web` con Ribbon/menús/diálogos en español)
- `npm run build` (`tsc --noEmit && vite build`): **0 errores**, `723` módulos transformados; preparación WASM `gzbin` correcta.
- Interoperabilidad de archivos: el selector global acepta todos los formatos oficiales y enruta cada archivo a su módulo nativo; además `Tablero > Insertar > Importar documento…` y `Colibrí > Obtener datos > Cargar archivo de cualquier módulo…` convierten el contenido en tarjetas o tablas BI. `workspace_extract_file` abre documentos binarios en sesiones Rust desechables; en navegador se usa un canal WASM temporal con restauración de sesión.
- Paridad Archivo/Exportar: **Colibrí** y **Tablero** exponen `Abrir`, `Guardar`, `Guardar como…` y `Exportar copia compatible…`; en navegador se descargan copias `.csv`, `.json`, `.md`, `.html`, `.svg`/`.png`, y en escritorio `workspace_export_compat` escribe `.xlsx`, `.docx`, `.pptx` y `.pdf` usando los motores Rust reales sin abrir sesiones visibles.
- Humo de conversión en navegador (`import()` Vite): extracto `.pptx` produce `3` nodos/`2` aristas en Tablero y `1` tabla BI de `2` filas; proyecto `.ccrbi.json` produce `1` tabla BI de `1` fila; botones de importación, `Guardar como…` y descarga `.html` confirmados en ambos módulos.
- **Tucán Lienzo Espacial** (`src/editors/tucan/TucanSpatialCanvas.tsx`): conserva `EmbeddedCraftHost` montado para no perder estado/autosave; lee el deck vivo con `document.inspect` + `slide.inspect` mediante `getEmbeddedBridge`, navega con `slide.go` y reordena el documento real con `slide.move`. El editor clásico queda oculto por CSS mientras el lienzo React gestiona el modelo espacial.
- Persistencia espacial en el modelo del documento: `document.tag.set` (`vendor/deckcraft/crates/engine/src/cmd/inspect.rs`) escribe/elimina `Presentation.tags` y `document.inspect` ahora expone `tags`; el lienzo guarda `x/y/scale/rotate/order` serializados en el tag `nido.spatial` (debounce 650 ms, viaja dentro de `.deckcraft`/`.pptx` como `p:custDataLst`) y usa `localStorage` solo como respaldo por sesión/ruta.
- Verificación espacial: `cargo test -p deckcraft-engine` **616/616 OK** (incluye test de `document.tag.set`), `cargo clippy -p deckcraft-engine --all-targets -- -D warnings` limpio, WASM reconstruido en `public/apps/tucan/app_bg.wasm` con `document.tag.set` embebido; en navegador (`vite preview`) `document.inspect` del iframe devuelve el tag `nido.spatial` con las escenas escritas por la propia capa React. Iconos `src/assets/icons/*.svg` intactos (SHA-256 verificados, `tucan.svg` = `20d8bb61…`).
- Humo en navegador (`vite preview`): selector **Diapositivas / Lienzo espacial** visible; el lienzo reporta `Sincronizado con el motor WASM en vivo`, muestra escena `Escena 01`, telemetría `x/y/zoom/rot`, ruta de cámara y abre el reproductor espacial con HUD `01/01`.
- Chunks generados en `dist/assets/`:
  - `vendor-ui` (`65.76 kB` / `22.32 kB` gzip)
  - `index` (`1,780.04 kB` / `567.72 kB` gzip)
  - `index.css` (`114.39 kB` / `17.63 kB` gzip) + tipografías `.ttf` locales + SVG + `dist/apps/{yiguirro,hormiga,tucan}` + `dist/releases/` con los 7 paquetes.

### Instaladores de Producción Windows & Paquetes Modulares (`landing/releases/`)
Generados mediante `.\scripts\build-release.ps1` (**exit code 0**) + `.\scripts\package-releases.ps1` (**exit code 0**); total **7 artefactos**:
- **Suite Completa Nido (`.exe` NSIS):** `Nido_0.1.0_x64-setup.exe` (`88,021,125` bytes / `83.94 MiB`, SHA-256 `5e15804f19ee4f5ec63f8ba059abf82acfde5847ee29a4741d7a2b2b363aa269`)
- **Suite Completa Nido (`.msi`):** `Nido_0.1.0_x64_en-US.msi` (`104,144,896` bytes / `99.32 MiB`, SHA-256 `d98a4edb3b5122f7b35b915d7200c126b054dc5a10f3dbb0803143250769f092`)
- **Yigüirro individual:** `Nido-Yiguirro-0.1.0-win-x64-setup.exe` (`87,986,826` bytes / `83.91 MiB`, SHA-256 `9faa349a9dd734dc117559edfbe790f65160ccaa4d919d5f18d51acefa8ea24d`)
- **Hormiga individual:** `Nido-Hormiga-0.1.0-win-x64-setup.exe` (`87,994,043` bytes / `83.92 MiB`, SHA-256 `b72b989fae57623fbc5cef873e0fa238477cea09a7b2b146ef08d284a29c2610`)
- **Tucán individual:** `Nido-Tucan-0.1.0-win-x64-setup.exe` (`87,995,587` bytes / `83.92 MiB`, SHA-256 `1b094d52e144fd10c56c2f9087d3416e5d52ee1245b2d050b90f5abc51056099`)
- **Colibrí individual:** `Nido-Colibri-0.1.0-win-x64-setup.exe` (`88,002,695` bytes / `83.93 MiB`, SHA-256 `42a51e2bddb481ab99b723216925e5c9e22c7dfeb92aa4e688552fafee981030`)
- **Tablero de Misión individual:** `Nido-Tablero-0.1.0-win-x64-setup.exe` (`88,009,237` bytes / `83.93 MiB`, SHA-256 `49b0e944bfc4cd47b1d0d4806093f08135e0f0fb4d67965c224b199413cd1eb4`)

### Backend Rust & Tauri v2 (`src-tauri/`)
- `cargo test --offline --manifest-path ".\src-tauri\Cargo.toml" --workspace`: **9/9 pruebas aprobadas** (`exit code 0`), incluyendo `commands::tests::compatibility_export_writes_office_formats`.
- Release Windows: `creativecr-workspace` compila solo `rlib` (`crate-type = ["rlib"]`) y `lto = false` para evitar un ICE/OOM observado en `rustc 1.97.1` al generar la `staticlib` con `lto="thin"`; además `prepare-tauri-dist.ps1` elimina `dist/releases` antes del empaquetado para no incrustar los propios instaladores. El binario quedó en `~172 MiB` (`180,523,520` bytes). `bundle.windows.nsis.installerIcon/uninstallerIcon` apunta al nuevo `icons/icon.ico`; los 5 instaladores modulares usan `icons/modules/<módulo>/icon.ico`, comparten `%LOCALAPPDATA%\Programs\CreativeCR\Nido` y crean accesos con `--standalone-module <id>`.
- `cargo check --offline --manifest-path ".\src-tauri\Cargo.toml"` (con `vcvars64.bat`): **exit code 0** tras la extracción interoperable.
- `rustfmt --edition 2024 --check src-tauri/src/commands.rs`: **exit code 0** tras la exportación compatible.
- Humo JSON-RPC 2.0 sobre `.\src-tauri\target\release\creativecr-workspace.exe --mcp` (`initialize` + `tools/list`): **exit code 0**, `serverInfo.name = "creativecr-workspace"`, `tools.len = 20`.
- `creativecr-workspace.exe --module colibri`: arranque release verificado; `workspace_startup_module` transfiere `{ module, standalone }` al frontend, que crea la sesión local de Colibrí (`localColibriSessions`). `--standalone-module <id>` bloquea el rail, Hub, paleta, creación y apertura global al módulo solicitado.
- `workspace_extract_file`: extrae texto, bloques/tablas, hojas usadas (máx. `5,000 × 256`) y diapositivas con texto, tablas y gráficos en JSON para importadores sin abrir un canal visible.
- `workspace_export_compat`: crea copias `.xlsx` (`SheetsSession`), `.docx`/`.md` (`DocsSession`), `.pptx`/`.pdf` (`SlidesSession`) y `.csv`/`.json`/`.html` en rutas elegidas por el usuario.

### Deploy Netlify (`nido.creativecr.es`)
- Deploy final publicado: **`6b145f982687b04b92901bd0`** mediante `netlify deploy --dir=dist --prod`.
- WASM en producción: `app_bg.wasm.gzbin` gzip servido con `Cache-Control: immutable` — yigüirro `27.05 MB` (incluye hayro para importación PDF), hormiga `10.23 MB`, tucán `9.82 MB`; versión de caché `20261205-pdf1` en `boot.js`/`wasmPrefetch.ts`.
- `src-tauri/Cargo.toml`: `[patch.crates-io]` alineado al rev `7097741` de craft-libs para krilla + familia `hayro-*` (evita doble resolución crates.io/git que rompía la build con `wordcraft-formats::pdf`).
- Verificación en vivo: `downloads.json` publica `availableOnWeb: true`, URLs absolutas `https://nido.creativecr.es/releases/...`, nuevos SHA-256 de los **7 artefactos** y `HEAD` → **200 OK en los 7 binarios** (`.exe` suite, `.msi` suite y 5 instaladores `.exe` modulares compartidos con icono propio).

### Íconos SVG Oficiales (`src/assets/icons/`)
Identidad actualizada para separar la suite del Tablero:
- `workspace.svg`: `998` bytes — octágono de suite con los 5 colores (`#00A8FF`, `#00E599`, `#FFB000`, `#9D4EDD`, `#FF5A36`) y nodo central `#14171F`.
- `tablero.svg`: `784` bytes — emblema exclusivo de Tablero de Misión (`#FF5A36`) con tarjetas/nodos conectados.
- `yiguirro.svg`: `614` bytes (intacto)
- `hormiga.svg`: `1048` bytes (intacto)
- `tucan.svg`: `644` bytes (intacto)
- `colibri.svg`: `869` bytes (intacto)
- `npm run typecheck`: **exit code 0**; `npm run build`: **exit code 0**, `723` módulos transformados y WASM empaquetado correctamente.

### Backend Rust & Tauri v2 (`src-tauri/`)
- `cargo test --offline --workspace`: **9/9 pruebas aprobadas** (`exit code 0`):
  - `suite-core`: `2/2` (`mcp_lifecycle_and_tool_call`, `recent_store_persists_and_dedups`)
  - `suite-board`: `2/2` (`board_crud_undo_and_roundtrip`, `board_v2_shapes_strokes_align_and_markdown`)
  - `suite-docs`: `1/1` (`docs_roundtrip_render_and_pdf`)
  - `suite-sheets`: `1/1` (`sheets_formula_calc_and_xlsx_export`)
  - `suite-slides`: `1/1` (`slides_render_overlay_and_pdf`)
  - `creativecr-workspace`: `2/2` (`mcp::tests::mcp_five_domain_integration`, `commands::tests::compatibility_export_writes_office_formats`)

### Prueba End-to-End `creativecr-workspace.exe --mcp` por `stdio`
Ejecutada contra el binario compilado con mensajes JSON-RPC 2.0 reales sobre `stdin`/`stdout` (`exit code 0`):
- `initialize` (`protocolVersion: "2024-11-05"`, `serverInfo.name: "creativecr-workspace"`)
- `tools/list`: `20` herramientas registradas
- `workspace.create_session` + `workspace.list_sessions`: `4` canales simultáneos (`yiguirro`, `hormiga`, `tucan`, `board`)
- `yiguirro.set_text` + `yiguirro.inspect`: `wordCount = 4`, `pageCount >= 1`
- `hormiga.execute_command` (`cell.set` con `=SUM(A1:A2)`) + `hormiga.read_viewport`: `A3.display = "42"`
- `tucan.execute_command` (`slide.new`) + `tucan.deck_meta`: `2` diapositivas + `tucan.place_slide`
- `board.execute_command` (`board.addNode` + `board.connect`) + `board.inspect`: `2` nodos y `1` conector

---

## 4. Comandos de Ejecución en Windows

### A) Abrir la Ventana de Escritorio Tauri v2 (Motores Rust Nativos)
Puedes ejecutar directamente el binario ya compilado:
```powershell
.\src-tauri\target\debug\creativecr-workspace.exe
```
O iniciar en modo desarrollo con recarga en vivo (`vcvars64.bat` + `npx tauri dev`):
```powershell
.\scripts\dev-desktop.ps1
```

> **Nota sobre Visual Studio en esta estación:** `vswhere.exe` no anuncia `VC.Tools` aunque Visual Studio 2022 Professional está instalado en `C:\Program Files\Microsoft Visual Studio\2022\Professional\`. El script `.\scripts\dev-desktop.ps1` importa automáticamente `vcvars64.bat` antes de invocar `tauri` o `cargo`.

### B) Vista Previa Web en Navegador (`localhost:1420`)
```powershell
npm run dev
```
*(La vista web incluye un adaptador de vista previa en `src/lib/ipc.ts` para explorar la interfaz, `Ctrl+K`, Apache ECharts y el inspector MCP sin compilar Rust; para abrir/guardar archivos reales del disco, render `vello_cpu` y exportación PDF usa el binario de escritorio Tauri).*

### C) Compilar y Probar Rust Manualmente
```powershell
cmd /c '"C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Auxiliary\Build\vcvars64.bat" >nul && cargo test --offline --manifest-path ".\src-tauri\Cargo.toml" --workspace'
```

### D) Integración como Servidor MCP (`stdio`)
En la configuración de tu cliente MCP (`mcp_config.json` / Claude / Cursor / Antigravity):
```json
{
  "mcpServers": {
    "creativecr-workspace": {
      "command": "d:\\WEB CREATIVECR\\respaldo\\office\\src-tauri\\target\\debug\\creativecr-workspace.exe",
      "args": ["--mcp"]
    }
  }
}
```
O mediante el wrapper PowerShell `.\scripts\run-mcp.ps1`.

---

## 5. Licencias, Créditos y Generación de Instaladores

- **Licencia:** Dual **MIT / Apache-2.0** (`LICENSE-MIT`, `LICENSE-APACHE`, `NOTICE`, `ATTRIBUTION.md`) con página unificada dentro de la suite en `src/shell/LicensesPage.tsx` accesible desde el rail lateral (`LIC`), el Workspace Hub, la barra de telemetría y la paleta `Ctrl+K` (detalla los 5 módulos propios, Colibrí BI, agradecimientos y el rol + licencia de cada proyecto/librería utilizada).
- **Dependencias notables:** Motores `WordCraft` (`v0.18.1`), `GridCraft` (`v0.20.0`), `DeckCraft` (`v0.20.0`) y `craft-libs / craft-i18n` bajo `MIT OR Apache-2.0`; `Rust`, `Tauri v2`, `egui`, `eframe`, `wgpu`, `vello_cpu`, `React`, `TypeScript`, `Vite`, `Zustand`, `cmdk`; tipografías `SIL OFL 1.1` en `fonts/`; decodificador transitivo `symphonia` (`MPL-2.0`, sin modificar). Toda referencia visible de ArtCraft/Storytold/Discord en las aplicaciones integradas apunta a `creativecr.es`.
- **Seguridad CSP (`src-tauri/tauri.conf.json`):** Política activa para `self`, `ipc:`, `http://ipc.localhost`, `asset:`, `http://asset.localhost`, `ccr:`, `http://ccr.localhost`, `data:`, `blob:`, `http://localhost:1420`, `ws://localhost:1420`, `'wasm-unsafe-eval'` y `frame-src 'self' blob:`.
- **Generar instaladores Windows (`.msi` / `.exe` NSIS) en modo release:**
  ```powershell
  .\scripts\build-release.ps1
  ```

---

## 6. Landing-First Online, Tipografía Local-First e Iconografía Offline (Nido)

- **Entrada Landing-First en modo Web (`src/lib/store.ts`, `src/shell/AppShell.tsx`, `src/shell/LandingView.tsx`, `src/theme/landing.css`):**
  - En modo navegador (`!isTauriRuntime()`), **Nido** inicia en `viewMode: "landing"` presentando la historia de la suite y de sus 5 módulos (**Yigüirro** `#00A8FF`, **Hormiga** `#00E599`, **Tucán** `#FFB000`, **Colibrí** `#9D4EDD`, **Tablero** `#FF5A36`), botones directos para entrar a la suite web (`?app=1` / `?module=...`) y 7 tarjetas de descarga conectadas a `public/downloads.json`.
  - En escritorio nativo Tauri (`isTauriRuntime()`), arranca directamente en el `WorkspaceHub` o en el editor activo.
- **Tipografía Moderna 100 % Local-First (`fonts/`, `src/theme/fonts.css`, `tokens.css`, `console.css`, `editors.css`):**
  - `--font-brand`: **Space Grotesk** (`500..700`, `OFL-SpaceGrotesk.txt`) aplicada exclusivamente a títulos de marca **NIDO** y encabezados principales de módulo (`letter-spacing: -0.02em`).
  - `--font-ui`: **Plus Jakarta Sans** (`400..700`, `OFL-PlusJakartaSans.txt`) + **Inter** en toda la interfaz operativa.
  - `--font-mono`: **JetBrains Mono** (`font-variant-numeric: tabular-nums`) para celdas/fórmulas de Hormiga, coordenadas, zoom, conteos, atajos, SHA-256 y consola MCP.
- **Motor Unificado Iconify Offline (`src/components/SuiteIcon.tsx`, `src/lib/icons.ts`, `src/lib/phCollection.ts`):**
  - Empaquetado offline con `@iconify/react` + subconjunto local de `@iconify-json/ph` (92 íconos Phosphor bajo licencia `MIT`) y registro mediante `addIcon` de 6 emblemas locales en `src/assets/icons/`: `workspace.svg` (suite Nido), `tablero.svg` (Tablero de Misión) y los módulos `yiguirro.svg`, `hormiga.svg`, `tucan.svg`, `colibri.svg`, sin llamadas externas de red.
- **Unificación en Núcleo Rust/WASM (`vendor/wordcraft`, `vendor/gridcraft`, `vendor/deckcraft`), Licencias a Página Completa (`src/shell/LicensesPage.tsx`) y Archivos de Tablero (`src/shell/ChannelStrip.tsx`, `src/lib/store.ts`, `src/lib/ipc.ts`):**
  - Los 3 motores WebAssembly recompilados embeben localmente `PlusJakartaSans-Regular/Medium/SemiBold.ttf`, `SpaceGrotesk-SemiBold.ttf`, `JetBrainsMono-Regular.ttf` y los íconos **Phosphor Regular** (`@iconify-json/ph` SVGs en Yigüirro y `Phosphor-Regular.ttf` en Hormiga y Tucán), con pantallas de carga locales en `public/apps/{yiguirro,hormiga,tucan}/index.html`.
  - La vista de Licencias (`viewMode: "licenses"`) abre una página completa navegable (`LicensesPage.tsx`) e incluye a Colibrí BI, autoguardado en los 5 módulos y privacidad para reportes BI.
  - Los botones superiores **Abrir / Guardar** (`Ctrl+O` / `Ctrl+S`) se muestran cuando **Tablero** o **Colibrí** están activos; cada editor también expone **Guardar como…** (`Ctrl+Shift+S`) y **Exportar copia compatible…** para `.xlsx`, `.docx`, `.pptx`, `.pdf`, `.csv`, `.json`, `.md`, `.html` e imágenes.
  - Colibrí BI es un módulo local del frontend (`.ccrbi.json`, Apache ECharts, `localColibriSessions` en `src/lib/ipc.ts`), no una crate Rust; `--module colibri` usa `SuiteState.startup_module` + `workspace_startup_module` para que el instalador modular abra directamente su editor.
- **Refinamiento UX/UI de Cohesión Shell + Motores (`src/theme/{tokens,console,editors}.css`, `src/shell/{ChannelStrip,ModuleRail}.tsx`, `vendor/{wordcraft,gridcraft,deckcraft}`):**
  - Shell optimizado con rail izquierdo compacto (`64px`), barra superior ligera (`40px`), pestañas de canal sobrias con indicador cromático inferior (`2px`) y cierre `<SuiteIcon icon="ph:x" />`, botones estandarizados sin sombras gruesas, inspector oculto fuera del Hub y barra inferior armonizada en **Hardware Marfil** y **Consola Nocturna**.
  - Superficies, contrastes y paneles laterales alineados dentro de los 3 motores recompilados: paneles laterales más compactos en **Yigüirro** (`panes.rs`), paleta Marfil/Nocturna + verde menta WCAG AA en **Hormiga** (`theme.rs`, `panes.rs`) y paleta Marfil/Nocturna + ámbar cálido + tira de miniaturas (`thumbs.rs`), notas (`status.rs`) y panel lateral (`panels.rs`) refinados en **Tucán**.

## 7. Consolidación del Chrome Superior + Modo Concentración (Nido Shell)

- **Barras más delgadas (`src/theme/console.css`, `src/theme/editors.css`):**
  - `ccr-channel-strip` 44px -> 38px; `ccr-yig-studio-bar` 38px -> 34px; `ccr-tucan-modebar` 38px -> 34px.
  - Textos de estado compactados: Hormiga "Hormiga lista" y Tucán "WASM listo" con detalles en `title` tooltip.
- **Banner de borrador -> toast flotante (`editors.css` `.ccr-yig-recovery-banner`):**
  - Ya no ocupa una fila del layout: ahora flota absoluto abajo-derecha (`bottom:12px; right:12px; z-index:40`) con borde ámbar-azul y sombra, dentro de `.ccr-embedded-stage` / `.ccr-yig-shell` / `.ccr-editor-shell` (todos `position:relative`).
- **Modo Concentración (`src/lib/store.ts`, `src/shell/AppShell.tsx`, `src/shell/ChannelStrip.tsx`, `console.css`):**
  - `focusMode` persistido en `localStorage` (`ccr.focusMode`); botón `ph:corners-out` en la tira de canales y atajo global **Ctrl+Shift+F**.
  - Con foco activo, la tira de canales y las barras de editor (modebar de Tucán, studio-bar de Yigüirro/Hormiga, ribbon de Tablero) se colapsan; reaparecen al acercar el cursor al borde superior (`data-chrome-peek`, histéresis 8px/140px) o al pulsar el handle flotante `ph:corners-in` (`.ccr-focus-handle`).
- **Deploy:** `6b14e9cc6b88d2f7058b2c60` en https://nido.creativecr.es (723 módulos, 0 errores).

## 8. Rail de Documentos — Eliminación Total de la Barra Superior (Nido Shell)

- **`ChannelStrip` eliminado:** `src/shell/ChannelStrip.tsx` borrado; ya no existe ninguna barra superior — el workspace empieza en el borde superior de la ventana.
- **Pestañas por módulo en el rail (`src/shell/ModuleRail.tsx`, `console.css` `.ccr-rail-docs`):**
  - Bajo cada icono de módulo aparece una pila vertical de mini-tabs (46x20px) numeradas `01`, `02`... con borde izquierdo de 3px del color del módulo, punto de "sin guardar", tooltip con título y cierre × al hacer hover; el tab activo lleva subrayado del acento.
  - Un chip `+` punteado crea un documento nuevo de ese módulo (`createSession`).
  - La numeración se mantiene global (orden de apertura), igual que el antiguo `CH-NN`.
- **Acciones globales al pie del rail:** `ABR`/`GRD`/`GCOM` (solo cuando el editor activo es Tablero o Colibrí, misma regla que antes), `CMD` (Ctrl+K), `FOCO` (Ctrl+Shift+F), `WEB`, `INSP`, `MCP`, tema, `LIC`.
- **Inspector Técnico:** nuevo botón × `.ccr-inspector-close` en la cabecera del panel para ocultarlo, además del botón `INSP` del rail y `Ctrl+Shift+I` global.
- **Deploy:** `6b150342f68f488b72537d2a` en https://nido.creativecr.es (722 módulos, 0 errores).

## 9. Inspector Técnico fundido en el Drawer MCP como pestaña Diagnóstico

- **`InspectorBay` eliminado** (panel lateral derecho). Su contenido (canal activo: revisión/undo-redo/ruta/comandos, controles de guardado, estado de estación, tema) vive ahora en `src/shell/McpDrawer.tsx` como pestaña **Diagnóstico** junto a **Consola MCP**.
- **`mcpTab` en el store** (`"console" | "diagnostics"`) + `openMcpDrawer(tab)` + `setMcpTab`; `inspectorOpen`/`toggleInspector` eliminados del store.
- **`Ctrl+Shift+I`** y el botón rail `DIAG` (antes `INSP`) abren el drawer directamente en Diagnóstico; la paleta `Ctrl+K` expone "Mostrar panel de Diagnóstico".
- **Código muerto eliminado:** `InspectorBay.tsx`, `HormigaInspector.tsx`, `TucanInspector.tsx`, `YiguirroInspector.tsx` (los 3 últimos nunca estuvieron montados).
- **Fix:** `SpatialPlayer` (portal a `document.body`) solo se monta cuando su sesión está activa y `viewMode === "editor"` — antes quedaba flotando sobre el Hub al cambiar de vista.
- **Deploy:** `6b1504f85fe9658c6cc22e4f` en https://nido.creativecr.es (721 módulos, 0 errores).

## 10. Interruptor de Avisos de Borrador (autoguardado)

- **`draftNoticeEnabled` en el store** persistido en `localStorage` (`nido.autosave.notice.v1`, default ON) vía `getDraftNoticeEnabled`/`setDraftNoticeEnabledStorage` en `src/lib/autosave.ts`.
- El toast "Borrador autoguardado disponible" (EmbeddedCraftHost, YiguirroEditor, BoardEditor) solo aparece si el interruptor está activo; incluye botón **"No avisar"** (`ph:bell-slash`) que lo desactiva permanentemente.
- Reactivación desde la paleta `Ctrl+K` ("Activar/Desactivar avisos de borrador autoguardado", iconos `ph:bell-slash`/`ph:bell-ringing` añadidos al subset offline `phCollection.ts`).
- El autoguardado sigue funcionando aunque el aviso esté apagado — son dos interruptores independientes (`nido.autosave.enabled.v1` vs `nido.autosave.notice.v1`).
- **Deploy:** `6b15072647b4b1570c73d1cb` en https://nido.creativecr.es (721 módulos, 0 errores).

## 11. Guardar como… con selector de formato (Colibrí + Tablero) + Release regenerada

- **`src/components/SaveAsMenu.tsx`:** menú "Guardar como…" tipo Word — formato nativo del proyecto (`.ccrbi.json` / `.ccrboard.json`) arriba, y debajo la copia compatible: DOCX/XLSX/PPTX/PDF (solo en escritorio, deshabilitados en web con nota "Desktop") + CSV/MD/HTML/JSON/PNG (+SVG en Tablero). Cierra con clic fuera/Esc.
- **`exportCompatibilityCopy(payload, preferredExt?)`:** acepta extensión explícita — en Tauri abre el diálogo preseleccionado; en web descarga directo en ese formato (textuales).
- Iconos `ph:file-doc/xls/ppt/pdf/csv/js`, `markdown-logo`, `vector-two`, `heartbeat` añadidos al subset offline `phCollection.ts`.
- **Release Tauri regenerada** con todos los cambios de la sesión (rail de documentos, diagnóstico MCP, avisos de borrador, SaveAsMenu, fix visibility Tucán):
  - `Nido_0.1.0_x64-setup.exe` 84.0 MB · `Nido_0.1.0_x64_en-US.msi` 99.3 MB · 5 instaladores modulares ~83.9 MB.
  - SHA-256 nuevos sincronizados en `landing/downloads.json`, `public/downloads.json`, `landing/app.js` y `src/shell/LandingView.tsx`.
- **Deploy:** `6b15caa7890f45b2f58976c7` en https://nido.creativecr.es (722 módulos, 0 errores; los 7 binarios responden 206).

## 12. SaveAsMenu — portal + robustez de exportación

- El menú "Guardar como…" se renderizaba dentro del ribbon (overflow recortado / detrás de las herramientas): ahora usa `createPortal` a `document.body` con `position:fixed` medido desde el botón, volteo automático hacia arriba si no cabe, scroll interno y cierre por clic fuera/Esc (z-index 520).
- Exportación endurecida: para CSV/MD/JSON se omite el render de diapositivas/PNG/SVG; `prepareColibriSlides` y `renderBoardPngDataUrl` degradan a vacío en error en vez de tumbar todo el export.
- **Deploy:** `6b15df212119a5614b3aa9d7` en https://nido.creativecr.es (722 módulos, 0 errores).

## 13. Release escritorio regenerada (incluye fix portal SaveAsMenu)

- `build-release.ps1` (release 3m40s) → suite exe 84.01 MB + MSI 99.33 MB; `package-releases.ps1` → 5 instaladores modulares ~83.9 MB con NSIS.
- Nuevos SHA-256 sincronizados en `downloads.json` (landing+public), `landing/app.js` y `src/shell/LandingView.tsx` (fallbacks embebidos).
- **Deploy:** `6b1669330fd55063295dc0f7` en https://nido.creativecr.es — los 7 artefactos responden 200 y el manifiesto publica los hashes nuevos.

## 14. Fase 1 velocidad — Brotli nativo + prefetch de 3 motores

- `prepare-web-wasm.mjs` emite `app_bg.wasm.br` (Brotli q10) junto al `.gzbin`: yiguirro 27.05→17.93 MB (−34%), hormiga 10.23→7.40 MB (−28%), tucan 9.82→6.96 MB (−29%). wasm-opt descartado: >15 min/módulo inviable.
- `netlify.toml`: `.br` se sirve con `Content-Type: application/wasm` + `Content-Encoding: br` + cache immutable → el navegador decodifica en la capa de red (sin DecompressionStream) y habilita `instantiateStreaming`.
- `boot.js` ×3 reescritos: intentan `.br` (verifica header `content-encoding: br`), normalizan la entrada a `application/wasm` en CacheStorage, fallback a `.gzbin` y luego a `.wasm` crudo.
- `wasmPrefetch.ts`: prefetch del `.br` + `scheduleIdleWasmWarmup` calienta los 3 motores escalonados (1.8s/4.3s/6.8s), los extra solo con `effectiveType === "4g"` y sin `saveData`.
- `prepare-tauri-dist.ps1` borra los `.br` del bundle de escritorio (asset protocol no aplica Content-Encoding; ahorra ~32 MB de instalador).
- Bump de caché `20261205-pdf1` → `20261205-br1` en todos los consumidores.
- Primera visita total: 47.1 MB → 33.9 MB (−28%); segunda visita igual de instantánea por CacheStorage.
- **Deploy:** `6b16965cd013547ae7f770ea` — verificado: los 3 `.br` responden 200 con `content-encoding: br` y `content-type: application/wasm`.

## 15. Fase 2 — Historial de versiones de documentos

- `src/lib/versions.ts`: IndexedDB `nido_versions_v1` (store `versions`, key `draftKey::iso`), tope 15 por documento, dedupe si contenido idéntico, ventana mínima 2 min entre snapshots automáticos. `markVersionNow` para snapshots manuales.
- `saveDraft` (autosave.ts) llama `snapshotDraftVersion` con dynamic import → toda escritura de borrador versiona sin tocar cada editor (Yigüirro, Tablero, Hormiga, Tucán). Colibrí no usa saveDraft → sin historial aún.
- UI: `VersionHistoryPane` en `McpDrawer.tsx` pestaña Diagnóstico — lista versiones del canal activo con timestamp, badge "marcada", vista previa inline (600 chars o "binario"), restaurar, eliminar individual, limpiar historial, "Marcar versión ahora". CSS `.ccr-version-*` en console.css.
- Restaurar: Tablero → `board.loadDocument`; motores WASM → `getEmbeddedBridge().sendOpen` (misma vía del borrador); marca la sesión dirty.
- Paleta `Ctrl+K`: "Historial de versiones (título)" abre el drawer en Diagnóstico.
- **Deploy:** `6b169dcee3f3a10f6b149dab` en https://nido.creativecr.es (724 módulos, TSC=0).

## 16. Fase 3 — Búsqueda global de documentos en Ctrl+K

- `src/lib/searchDocs.ts`: `searchDocuments(query)` recorre `listDrafts()` + `loadDraft()` de `nido_autosave_v1`; score = título (100) + inicio de título (20) + contenido (10); contenido solo para formatos texto (markdown/board-json/text — `binary-base64` solo matchea por título). `makeSnippet` extrae ~180 chars alrededor del match. Tope 12 resultados, min 3 chars.
- `store.openDraftDocument(draftKey)`: si la sesión del borrador ya está abierta → `selectSession`; si no, reconstruye según módulo/formato — Tablero → `parseBoardDocument` + `openPreviewBoardFromJson`; Colibrí → `colibriProjectFromJsonText` + `openColibriProjectFromJson`; `binary-base64` → `createSession` + `queueInitialFileForSession` (bytes via `base64ToBytes`); markdown/text → `openMarkdownInYiguirro`.
- `CommandPalette.tsx`: `Command.Input` ahora controlado (`value`/`onValueChange`), debounce 220ms, grupo "Documentos guardados" con icono del módulo (`meta.iconName`), título + snippet mono truncado, kbd del código de módulo. `value` del item incluye `query` literal para pasar el filtro por defecto de cmdk.
- **Deploy:** `6b16a417a1fc4d40244475f4` en https://nido.creativecr.es (725 módulos, TSC=0).

## 17. Fase 4 — PWA / offline completo (service worker)

- `public/sw.js` (vanilla, sin build): precache en install de `/`, `/index.html`, `/manifest.webmanifest`, `/nido-512.png`; `skipWaiting` + `clients.claim`.
- Estrategias fetch: navegación → network-first con fallback a `/index.html` cacheado (SPA offline); `/assets/`, `/fonts/`, `/dictionaries/` y raíz estática → cache-first con llenado en runtime (`nido-runtime-*`); `/apps/` y `/releases/` NO interceptados (los WASM ya los cachea boot.js en `nido-wasm-v1`, evita duplicar ~35 MB).
- `activate` solo borra caches con prefijo `nido-shell-`/`nido-runtime-` antiguos — nunca `nido-wasm-*`.
- Versión de shell: `SHELL_VER` en sw.js — bump manual al cambiar precache.
- Registro en `src/main.tsx`: solo `import.meta.env.PROD` + no Tauri (`__TAURI_INTERNALS__`), tras `window.load`, fallo silencioso.
- `netlify.toml`: header `/sw.js` → `max-age=0, must-revalidate` (el SW siempre se actualiza).
- Manifiesto: añadido icono `nido-192.png` (generado de nido-512) — Chrome exige 192+512 para el prompt "Instalar app".
- **Deploy:** `6b16a84a89408d3f5b129f9f` — verificado: `/sw.js` 200 con `must-revalidate`, manifiesto con 192/512.
- Resultado: tras la primera visita online, la suite abre 100% offline (shell en SW + WASM en nido-wasm-v1 + docs en IndexedDB). Las 4 fases del roadmap completadas.

## 18. SEO prerender + unificación de marca Nido

- **Problema SEO**: `/` servía el shell React vacío → crawlers veían 0 palabras, sin H1/encabezados/enlaces. Fix = **prerender manual** en `index.html`: contenido real dentro de `<div id="root">` que React reemplaza al montar (mantener sincronizado con `src/shell/LandingView.tsx`). Incluye: header/nav con anchors, hero con H1, `#estacion-hollerith` (tarjeta IBM 029 dibujada en SVG inline), `#programas` (5 módulos), `#por-que-nido`, `#descargas` (enlaces internos reales a `/releases/*.exe|.msi`), footer con enlace externo a creativecr.es + `/sitemap.xml` + `/downloads.json`. CSS crítico inline `pr-*` (tema Marfil) — también mejora perceived load.
- Meta description acortada a ~150 chars (era ~1000px). JSON-LD SoftwareApplication ya existía.
- **Marca oficial Nido = octágono mosaico de 5 colores** (`src/assets/icons/workspace.svg` / iconify `nido:workspace` / `src-tauri/icons/icon.png`). NO usar la placa oscura de 3 nodos (variante descartada). Regenerados `public/nido-32/180/192/512.png` y `landing/assets/icons/nido-512.png` desde `icon.png`; `public/nido.svg` = copia de workspace.svg (favicon SVG); `public/og-nido.png` parcheado con el mosaico vía System.Drawing (tile 120×120 en x=112,y=110).
- Instalables ya llevaban el mosaico correcto en `src-tauri/icons/`.
- **Deploys:** `6b16f8f809a9c8f76d235ac9` (prerender base), `6b17035d5369e0ba25154e58` (Hollerith + marca) y `6b173641df5c1c1dcfbcb54f` (contenido SEO ampliado: secciones #como-funciona, #privacidad, #preguntas con FAQ, enlaces de compartir X/WhatsApp/LinkedIn/Telegram, microdata `itemscope WebSite`, palabras del H1 repetidas en cuerpo, menos `<strong>` repetidos). HTML final: 26.9 kB, ~900+ palabras, h1+6 h2+9 h3. Auditoría: Estructura 100%, Enlaces 100%, Metadatos 98%.
- **Pendiente**: Frente C — responsive/touch por rangos de pantalla (≤640 móvil: rail→barra inferior, paleta fullscreen, targets 44px, 100dvh; 641–1024 tablets; ≥1600 TV/4K con clamp(); `pointer:coarse`/`hover:none`; editores deben usar pointer events).

## 19. Redirect 301 nido → tyhco (8 dic 2026)

- `nido.creativecr.es` sigue como **domain alias** del sitio Netlify, pero ahora devuelve **301 permanente** a `tyhco.creativecr.es` preservando path y query.
- ⚠️ La condición `Host` en `[[redirects]]` de `netlify.toml` **NO funcionó** (el alias seguía sirviendo 200). Lo que sí funciona es `public/_redirects` con:
  `https://nido.creativecr.es/* https://tyhco.creativecr.es/:splat 301!`
  (Vite copia `public/` → `dist/`; `_redirects` tiene prioridad sobre netlify.toml en Netlify.)
- El bloque `[[redirects]]` con `conditions.Host` queda en netlify.toml como inofensivo; la regla efectiva es `_redirects`.
- Verificado: `curl -I https://nido.creativecr.es/` → `301` + `Location: https://tyhco.creativecr.es/`; rutas profundas (`/landing/?x=1`) redirigen conservando el splat.
- CreativeCR.es migrado al mismo tiempo: ecosistema/recursos/index/projects a TYHCO + nuevo `articulo-tyhco.html` (manual + historia) + blog card + sitemap. Detalle en `creativecr.es/AGENT.md` hito "TYHCO — rebrand total".
- Deploys: office `6b1867b4111331cc33de7f8a`, creativecr.es `6b186a15f46378038d46c58d`.
