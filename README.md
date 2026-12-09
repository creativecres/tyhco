# CreativeCR Workspace

Suite ofimática unificada **local-first**, controlable mediante **MCP (Model Context Protocol)** y construida con **Rust + Tauri v2 + React + TypeScript**, con estética de estación de control retrofuturista de los años 70/80 (`creativecr.es`).

Licencia dual permisiva: **MIT OR Apache-2.0**.

---

## Módulos de la Suite

| Módulo | Motor Rust (`./vendor/`) | Formato Principal | Color de Acento | Ícono Oficial |
|---|---|---|---|---|
| **Yigüirro** | `vendor/wordcraft` (`wordcraft-engine`) | `.docx` / `.pdf` / `.md` | `#00A8FF` (Azul eléctrico) | `src/assets/icons/yiguirro.svg` |
| **Hormiga** | `vendor/gridcraft` (`gridcraft-engine`) | `.xlsx` / `.ods` / `.csv` | `#00E599` (Verde menta) | `src/assets/icons/hormiga.svg` |
| **Tucán** | `vendor/deckcraft` (`deckcraft-engine`) | `.pptx` / `.deckcraft` / `.pdf` | `#FFB000` (Ámbar cálido) | `src/assets/icons/tucan.svg` |
| **Tablero de Misión** | `suite-board` | `.ccrboard.json` | `#FF5A36` (Naranja señal) | `src/assets/icons/workspace.svg` |

## Estructura del Proyecto

```text
creativecr-workspace/
├── vendor/
│   ├── wordcraft/         # Motor WordCraft (workspace Rust independiente)
│   ├── gridcraft/         # Motor GridCraft (workspace Rust independiente)
│   └── deckcraft/         # Motor DeckCraft (workspace Rust independiente)
├── src-tauri/
│   ├── Cargo.toml         # Workspace principal Rust + Tauri v2
│   ├── src/main.rs
│   └── crates/
│       ├── suite-core/    # Sesiones, workspace local-first y servidor MCP
│       ├── suite-docs/    # Adaptador Yigüirro sobre wordcraft-engine
│       ├── suite-sheets/  # Adaptador Hormiga sobre gridcraft-engine
│       ├── suite-slides/  # Adaptador Tucán sobre deckcraft-engine
│       └── suite-board/   # Motor del Tablero de Misión espacial
├── src/
│   ├── assets/icons/      # SVGs oficiales (workspace, yiguirro, hormiga, tucan)
│   ├── shell/             # Estación de control retrofuturista y paleta cmdk
│   ├── editors/           # Editores especializados (Yigüirro, Hormiga, Tucán, Board)
│   ├── theme/             # Tokens de hardware marfil / consola nocturna
│   └── lib/               # IPC Tauri, store Zustand y helpers
└── fonts/                 # Tipografías SIL OFL 1.1 (Inter, JetBrains Mono, Source Sans/Serif)
```

## Requisitos de Desarrollo

- **Rust**: `1.95+` (`edition = "2024"`, `resolver = "3"`)
- **Node.js**: `20+` y `npm`
- **Tauri v2**: WebView2 Runtime en Windows

## Comandos Iniciales (Fase 1)

```bash
npm install
npm run typecheck
npm run build
```
