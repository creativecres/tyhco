import type { PaperAutosaveSnapshot } from "../../lib/autosave";
import type { EmbeddedBridgeEntry } from "../../lib/embeddedRegistry";

export type PaperPresetId =
  | "editorial-white"
  | "ivory-cotton"
  | "warm-linen"
  | "soft-grid"
  | "night-dark";

export type SheetFormatId = "a4" | "letter" | "compact";
export type SheetBorderId = "none" | "editorial-hairline" | "double-frame";

export interface PaperPreset {
  id: PaperPresetId;
  name: string;
  subtitle: string;
  pageHex: string;
  inkHex: string;
  borderHex: string;
  isDark: boolean;
  blendMode: "multiply" | "soft-light" | "screen";
  defaultIntensity: number;
  buildTextureUri: () => string;
}

export interface SheetFormatSpec {
  id: SheetFormatId;
  name: string;
  dimensionsLabel: string;
  commandParams: Record<string, unknown>;
  /** Frame aspect/padding feel for visual framing around viewport */
  maxFrameRatio: string;
}

export interface SheetBorderSpec {
  id: SheetBorderId;
  name: string;
  description: string;
  buildParams: (borderHex: string) => Record<string, unknown>;
}

const PAPER_STORAGE_KEY = "tyhco.yiguirro.paper.v1";

function encodeSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function buildNoiseTexture(baseFreq: string, octaves: number, tint: string, alpha: number): string {
  return encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">
  <filter id="tyhcoPaperGrain">
    <feTurbulence type="fractalNoise" baseFrequency="${baseFreq}" numOctaves="${octaves}" stitchTiles="stitch" />
    <feColorMatrix type="matrix" values="
      0 0 0 0 0.45
      0 0 0 0 0.42
      0 0 0 0 0.38
      0 0 0 ${alpha} 0" />
  </filter>
  <rect width="100%" height="100%" fill="${tint}" fill-opacity="0.16" />
  <rect width="100%" height="100%" filter="url(#tyhcoPaperGrain)" />
</svg>`);
}

function buildLinenTexture(): string {
  return encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180">
  <defs>
    <pattern id="linenWeave" width="12" height="12" patternUnits="userSpaceOnUse">
      <path d="M 0 3 H 12 M 0 9 H 12" stroke="#8C6D46" stroke-width="0.6" stroke-opacity="0.16" />
      <path d="M 3 0 V 12 M 9 0 V 12" stroke="#6E5434" stroke-width="0.6" stroke-opacity="0.12" />
    </pattern>
    <filter id="linenGrain">
      <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" stitchTiles="stitch" />
      <feColorMatrix type="matrix" values="0 0 0 0 0.5 0 0 0 0 0.42 0 0 0 0 0.32 0 0 0 0.14 0" />
    </filter>
  </defs>
  <rect width="100%" height="100%" fill="#EEDFC7" fill-opacity="0.24" />
  <rect width="100%" height="100%" fill="url(#linenWeave)" />
  <rect width="100%" height="100%" filter="url(#linenGrain)" />
</svg>`);
}

function buildSoftGridTexture(): string {
  return encodeSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160">
  <defs>
    <pattern id="minorGrid" width="20" height="20" patternUnits="userSpaceOnUse">
      <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#64748B" stroke-width="0.55" stroke-opacity="0.22" />
    </pattern>
    <pattern id="majorGrid" width="100" height="100" patternUnits="userSpaceOnUse">
      <rect width="100" height="100" fill="url(#minorGrid)" />
      <path d="M 100 0 L 0 0 0 100" fill="none" stroke="#3B82F6" stroke-width="0.75" stroke-opacity="0.16" />
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#majorGrid)" />
</svg>`);
}

export const PAPER_PRESETS: PaperPreset[] = [
  {
    id: "editorial-white",
    name: "Blanco Editorial",
    subtitle: "Papel limpio estándar para redacción e impresión",
    pageHex: "FFFFFF",
    inkHex: "1C1917",
    borderHex: "CBD5E1",
    isDark: false,
    blendMode: "multiply",
    defaultIntensity: 18,
    buildTextureUri: () => buildNoiseTexture("0.95", 2, "#F8FAFC", 0.08),
  },
  {
    id: "ivory-cotton",
    name: "Algodón Marfil",
    subtitle: "Tono cálido de lectura prolongada con fibra natural",
    pageHex: "FAF6EC",
    inkHex: "231F1A",
    borderHex: "D6CBB5",
    isDark: false,
    blendMode: "multiply",
    defaultIntensity: 45,
    buildTextureUri: () => buildNoiseTexture("0.82", 3, "#F4EBD7", 0.16),
  },
  {
    id: "warm-linen",
    name: "Lino Cálido",
    subtitle: "Trama textil sutil con calidez orgánica",
    pageHex: "F3EBDC",
    inkHex: "2C241B",
    borderHex: "C9B99B",
    isDark: false,
    blendMode: "multiply",
    defaultIntensity: 52,
    buildTextureUri: buildLinenTexture,
  },
  {
    id: "soft-grid",
    name: "Retícula Suave",
    subtitle: "Cuadrícula técnica discreta para apuntes y planos",
    pageHex: "F7FAFC",
    inkHex: "1E293B",
    borderHex: "94A3B8",
    isDark: false,
    blendMode: "multiply",
    defaultIntensity: 55,
    buildTextureUri: buildSoftGridTexture,
  },
  {
    id: "night-dark",
    name: "Oscuro Nocturno",
    subtitle: "Hoja oscura mate con tinta clara de alto contraste",
    pageHex: "181C24",
    inkHex: "E6EDF7",
    borderHex: "334155",
    isDark: true,
    blendMode: "screen",
    defaultIntensity: 32,
    buildTextureUri: () => buildNoiseTexture("0.88", 3, "#1E293B", 0.14),
  },
];

export const SHEET_FORMATS: SheetFormatSpec[] = [
  {
    id: "a4",
    name: "A4",
    dimensionsLabel: "210 × 297 mm",
    commandParams: { name: "A4" },
    maxFrameRatio: "100%",
  },
  {
    id: "letter",
    name: "Carta",
    dimensionsLabel: "216 × 279 mm",
    commandParams: { name: "Letter" },
    maxFrameRatio: "100%",
  },
  {
    id: "compact",
    name: "Compacto",
    dimensionsLabel: "148 × 210 mm",
    commandParams: { width: 420, height: 595 },
    maxFrameRatio: "820px",
  },
];

export const SHEET_BORDERS: SheetBorderSpec[] = [
  {
    id: "none",
    name: "Sin borde",
    description: "Márgenes limpios sin marco impreso",
    buildParams: () => ({ kind: "none" }),
  },
  {
    id: "editorial-hairline",
    name: "Editorial fino",
    description: "Marco sutil de 0.75 pt en toda la hoja",
    buildParams: (borderHex) => ({
      kind: "box",
      width: 0.75,
      color: borderHex,
      style: "single",
      applyTo: "document",
    }),
  },
  {
    id: "double-frame",
    name: "Marco doble",
    description: "Doble filete clásico para portadas y actas",
    buildParams: (borderHex) => ({
      kind: "box",
      width: 1.5,
      color: borderHex,
      style: "double",
      applyTo: "document",
    }),
  },
];

export interface YiguirroPaperConfig extends PaperAutosaveSnapshot {
  presetId: PaperPresetId;
  textureIntensity: number;
  sheetFormat: SheetFormatId;
  borderStyle: SheetBorderId;
  exportPaperColor: boolean;
  autoInkContrast: boolean;
}

export const DEFAULT_PAPER_CONFIG: YiguirroPaperConfig = {
  presetId: "editorial-white",
  textureIntensity: 18,
  sheetFormat: "a4",
  borderStyle: "none",
  exportPaperColor: false,
  autoInkContrast: true,
};

export function getPaperPreset(id: string): PaperPreset {
  return PAPER_PRESETS.find((p) => p.id === id) ?? PAPER_PRESETS[0];
}

export function loadPaperConfig(): YiguirroPaperConfig {
  if (typeof window === "undefined") return { ...DEFAULT_PAPER_CONFIG };
  const raw = window.localStorage.getItem(PAPER_STORAGE_KEY);
  if (!raw) return { ...DEFAULT_PAPER_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<YiguirroPaperConfig>;
    return {
      presetId: (PAPER_PRESETS.some((p) => p.id === parsed.presetId)
        ? parsed.presetId
        : DEFAULT_PAPER_CONFIG.presetId) as PaperPresetId,
      textureIntensity:
        typeof parsed.textureIntensity === "number"
          ? Math.max(0, Math.min(100, parsed.textureIntensity))
          : DEFAULT_PAPER_CONFIG.textureIntensity,
      sheetFormat: (SHEET_FORMATS.some((f) => f.id === parsed.sheetFormat)
        ? parsed.sheetFormat
        : DEFAULT_PAPER_CONFIG.sheetFormat) as SheetFormatId,
      borderStyle: (SHEET_BORDERS.some((b) => b.id === parsed.borderStyle)
        ? parsed.borderStyle
        : DEFAULT_PAPER_CONFIG.borderStyle) as SheetBorderId,
      exportPaperColor: Boolean(parsed.exportPaperColor),
      autoInkContrast: parsed.autoInkContrast !== false,
    };
  } catch {
    return { ...DEFAULT_PAPER_CONFIG };
  }
}

export function savePaperConfig(config: YiguirroPaperConfig): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PAPER_STORAGE_KEY, JSON.stringify(config));
}

export async function applyPaperConfigToWordcraft(
  bridge: EmbeddedBridgeEntry,
  config: YiguirroPaperConfig,
  opts?: { syncInk?: boolean },
): Promise<void> {
  const preset = getPaperPreset(config.presetId);
  const format = SHEET_FORMATS.find((f) => f.id === config.sheetFormat) ?? SHEET_FORMATS[0];
  const border = SHEET_BORDERS.find((b) => b.id === config.borderStyle) ?? SHEET_BORDERS[0];

  await bridge.runPageCommand("layout.size", format.commandParams);
  await bridge.runPageCommand("design.pageBorders", border.buildParams(preset.borderHex));

  // Oscuro Nocturno always sets engine page color for real high-contrast dark reading/writing;
  // light presets only stamp pageColor into the document model when exportPaperColor is enabled,
  // keeping light visual textures strictly non-destructive to exported PDF/DOCX!
  const shouldSetEnginePageColor =
    preset.isDark || (config.exportPaperColor && preset.id !== "editorial-white");

  await bridge.runPageCommand("design.pageColor", {
    color: shouldSetEnginePageColor ? preset.pageHex : null,
  });

  if (config.autoInkContrast && opts?.syncInk !== false) {
    try {
      await bridge.runPageCommand("select.all", {});
      await bridge.runPageCommand("format.color", {
        color: shouldSetEnginePageColor ? preset.inkHex : "auto",
      });
      await bridge.runPageCommand("caret.docEnd", {});
    } catch {
      // If document is empty or selection fails, apply typing color at caret
      await bridge.runPageCommand("format.color", {
        color: shouldSetEnginePageColor ? preset.inkHex : "auto",
      });
    }
  }
}
