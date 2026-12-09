import { addCollection, addIcon, type IconifyIcon } from "@iconify/react";
import workspaceIcon from "../assets/icons/workspace.svg";
import tableroIcon from "../assets/icons/tablero.svg";
import yiguirroIcon from "../assets/icons/yiguirro.svg";
import hormigaIcon from "../assets/icons/hormiga.svg";
import tucanIcon from "../assets/icons/tucan.svg";
import colibriIcon from "../assets/icons/colibri.svg";
import workspaceRaw from "../assets/icons/workspace.svg?raw";
import tableroRaw from "../assets/icons/tablero.svg?raw";
import yiguirroRaw from "../assets/icons/yiguirro.svg?raw";
import hormigaRaw from "../assets/icons/hormiga.svg?raw";
import tucanRaw from "../assets/icons/tucan.svg?raw";
import colibriRaw from "../assets/icons/colibri.svg?raw";
import { phCollection } from "./phCollection";
import type { ModuleKind } from "./types";

export { SuiteIcon } from "../components/SuiteIcon";

function parseRawSvgToIconify(rawSvg: string): IconifyIcon {
  const vbMatch = rawSvg.match(/viewBox=["']\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*["']/i);
  const left = vbMatch ? Number(vbMatch[1]) : 0;
  const top = vbMatch ? Number(vbMatch[2]) : 0;
  const width = vbMatch ? Number(vbMatch[3]) : 128;
  const height = vbMatch ? Number(vbMatch[4]) : 128;
  const body = rawSvg
    .replace(/^[\s\S]*?<svg[^>]*>/i, "")
    .replace(/<\/svg>\s*$/i, "")
    .trim();
  return { left, top, width, height, body };
}

// Register 100% offline Phosphor collection subset + 6 official Tyhco SVGs
addCollection(phCollection);
addIcon("tyhco:workspace", parseRawSvgToIconify(workspaceRaw));
addIcon("tyhco:tablero", parseRawSvgToIconify(tableroRaw));
addIcon("tyhco:yiguirro", parseRawSvgToIconify(yiguirroRaw));
addIcon("tyhco:hormiga", parseRawSvgToIconify(hormigaRaw));
addIcon("tyhco:tucan", parseRawSvgToIconify(tucanRaw));
addIcon("tyhco:colibri", parseRawSvgToIconify(colibriRaw));

export const ICONS = {
  workspace: workspaceIcon,
  yiguirro: yiguirroIcon,
  hormiga: hormigaIcon,
  tucan: tucanIcon,
  board: tableroIcon,
  colibri: colibriIcon,
} as const;

export const MODULE_ICON_NAMES = {
  workspace: "tyhco:workspace",
  yiguirro: "tyhco:yiguirro",
  hormiga: "tyhco:hormiga",
  tucan: "tyhco:tucan",
  board: "tyhco:tablero",
  colibri: "tyhco:colibri",
} as const;

export const MODULE_ACCENTS: Readonly<Record<ModuleKind | "workspace", string>> = {
  workspace: "#00A8FF",
  yiguirro: "#00A8FF",
  hormiga: "#00E599",
  tucan: "#FFB000",
  board: "#FF5A36",
  colibri: "#9D4EDD",
};

export interface ModuleMetadata {
  id: ModuleKind;
  name: string;
  code: string;
  engine: string;
  formats: string;
  description: string;
  accent: string;
  icon: string;
  iconName: string;
}

export const MODULES_META: Readonly<Record<ModuleKind, ModuleMetadata>> = {
  yiguirro: {
    id: "yiguirro",
    name: "Yigüirro",
    code: "DOC",
    engine: "Procesador de Textos · Tyhco",
    formats: ".docx · .odt · .pdf · .md",
    description:
      "Procesador de textos paginado profesional con edición directa, tablas, estilos, ecuaciones y exportación PDF.",
    accent: "#00A8FF",
    icon: yiguirroIcon,
    iconName: "tyhco:yiguirro",
  },
  hormiga: {
    id: "hormiga",
    name: "Hormiga",
    code: "XLS",
    engine: "Hojas de Cálculo · Tyhco",
    formats: ".xlsx · .ods · .csv · .pdf",
    description:
      "Hoja de cálculo completa con más de 500 funciones, tablas dinámicas, gráficos integrados y formatos abiertos.",
    accent: "#00E599",
    icon: hormigaIcon,
    iconName: "tyhco:hormiga",
  },
  tucan: {
    id: "tucan",
    name: "Tucán",
    code: "PPT",
    engine: "Presentaciones · Tyhco",
    formats: ".pptx · .deckcraft · .pdf",
    description:
      "Estación de presentaciones vectoriales con diseño de diapositivas, animaciones, vista de presentador y PDF.",
    accent: "#FFB000",
    icon: tucanIcon,
    iconName: "tyhco:tucan",
  },
  board: {
    id: "board",
    name: "Tablero de Misión",
    code: "BRD",
    engine: "Pizarra Espacial · Tyhco",
    formats: ".ccrboard.json · .xlsx · .docx · .pptx · .pdf",
    description:
      "Pizarra infinita con marcos, checklists, trazos libres, conectores inteligentes y portales a tus documentos.",
    accent: "#FF5A36",
    icon: tableroIcon,
    iconName: "tyhco:tablero",
  },
  colibri: {
    id: "colibri",
    name: "Colibrí",
    code: "BI",
    engine: "Inteligencia de Negocios · Tyhco",
    formats: ".ccrbi.json · .xlsx · .csv · .docx · .pptx · .pdf",
    description:
      "Estudio local-first de modelado de datos, consultas deterministas y tableros interactivos con filtrado cruzado y Apache ECharts.",
    accent: "#9D4EDD",
    icon: colibriIcon,
    iconName: "tyhco:colibri",
  },
};
