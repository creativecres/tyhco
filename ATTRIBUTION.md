# Atribución de Activos y Licencias — CreativeCR Workspace

Este documento detalla la procedencia y licencia de los activos gráficos, tipografías, motores locales y librerías principales integradas en **CreativeCR Workspace** (`creativecr.es`).

| Activo / Componente | Ubicación | Autor / Origen | Licencia | Notas |
|---|---|---|---|---|
| Ícono Workspace | `src/assets/icons/workspace.svg` | CreativeCR (`creativecr.es`) | MIT OR Apache-2.0 | Ícono oficial de la suite (no modificar ni redibujar) |
| Ícono Yigüirro | `src/assets/icons/yiguirro.svg` | CreativeCR (`creativecr.es`) | MIT OR Apache-2.0 | Ícono oficial del módulo de documentos (`#00A8FF`) |
| Ícono Hormiga | `src/assets/icons/hormiga.svg` | CreativeCR (`creativecr.es`) | MIT OR Apache-2.0 | Ícono oficial del módulo de hojas de cálculo (`#00E599`) |
| Ícono Tucán | `src/assets/icons/tucan.svg` | CreativeCR (`creativecr.es`) | MIT OR Apache-2.0 | Ícono oficial del módulo de presentaciones (`#FFB000`) |
| Inter (Regular, Medium, SemiBold) | `fonts/Inter-*.ttf` | Rasmus Andersson / The Inter Project Authors | SIL OFL 1.1 (`fonts/OFL-Inter.txt`) | Tipografía técnica de interfaz |
| JetBrains Mono (Regular) | `fonts/JetBrainsMono-Regular.ttf` | The JetBrains Mono Project Authors | SIL OFL 1.1 (`fonts/OFL-JetBrainsMono.txt`) | Tipografía monoespaciada para telemetría, fórmulas y consola MCP |
| Source Sans 3 (Regular, It, Semibold, Bold) | `fonts/SourceSans3-*.ttf` | Paul D. Hunt / Adobe | SIL OFL 1.1 (`fonts/OFL-SourceSans3.txt`) | Tipografía sans-serif de documentos |
| Source Serif 4 (Regular, It, Semibold, Bold, BoldIt) | `fonts/SourceSerif4-*.ttf` | Frank Grießhammer / Adobe | SIL OFL 1.1 (`fonts/OFL-SourceSerif4.txt`) | Tipografía serif de documentos |
| Motor WordCraft (`v0.18.1`) | `vendor/wordcraft/` | ArtCraft Team & contributors | MIT OR Apache-2.0 | Motor local-first `.docx` / PDF / `vello_cpu` para Yigüirro |
| Motor GridCraft (`v0.20.0`) | `vendor/gridcraft/` | ArtCraft Team & contributors | MIT OR Apache-2.0 | Motor local-first `.xlsx` / fórmulas / cálculo para Hormiga |
| Motor DeckCraft (`v0.20.0`) | `vendor/deckcraft/` | ArtCraft Team & contributors | MIT OR Apache-2.0 | Motor local-first `.pptx` / PDF / `vello_cpu` para Tucán |
| Decodificador `symphonia` (transitivo) | Vía `deckcraft-media` | Symphonia Contributors | MPL-2.0 | Usado sin modificaciones como dependencia transitiva |
| Tauri v2 | `@tauri-apps/*`, `tauri` | Tauri Programme within The Commons Conservancy | MIT OR Apache-2.0 | Runtime de escritorio |
| React / ReactDOM | `package.json` | Meta Platforms, Inc. | MIT | Interfaz declarativa |
| Apache ECharts | `package.json` (`echarts`) | The Apache Software Foundation | Apache-2.0 | Gráficos interactivos en Hormiga |
| cmdk | `package.json` (`cmdk`) | Paco Coursey | MIT | Paleta de comandos `Ctrl+K` / `Cmd+K` |
| Zustand | `package.json` (`zustand`) | Poimandres | MIT | Gestión de estado del shell |

> **Nota sobre marcas de terceros:** Los archivos de marca de ArtCraft presentes originalmente en `vendor/*/docs/brand/` son marcas registradas no cubiertas por licencias open source y quedan excluidos de la interfaz y distribución de CreativeCR Workspace.
