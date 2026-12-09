import type { EmbeddedBridgeEntry } from "./embeddedRegistry";
import { listSystemFonts, readSystemFontBytes } from "./ipc";

export interface CatalogFontEntry {
  family: string;
  category: "Sans" | "Serif" | "Mono" | "Sistema";
  source: "tyhco-ofl" | "system";
  license: string;
  fileUrl?: string;
  styles?: string[];
}

export const TYHCO_OFL_FONTS: CatalogFontEntry[] = [
  {
    family: "Plus Jakarta Sans",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/PlusJakartaSans-Regular.ttf",
  },
  {
    family: "Space Grotesk",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/SpaceGrotesk-Variable.ttf",
  },
  {
    family: "Inter",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Inter-Regular.ttf",
  },
  {
    family: "Roboto",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Roboto-Regular.ttf",
  },
  {
    family: "Open Sans",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/OpenSans-Regular.ttf",
  },
  {
    family: "Lato",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Lato-Regular.ttf",
  },
  {
    family: "Montserrat",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Montserrat-Regular.ttf",
  },
  {
    family: "Poppins",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Poppins-Regular.ttf",
  },
  {
    family: "Nunito",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Nunito-Regular.ttf",
  },
  {
    family: "DM Sans",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/DMSans-Regular.ttf",
  },
  {
    family: "IBM Plex Sans",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/IBMPlexSans-Regular.ttf",
  },
  {
    family: "Source Sans 3",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/SourceSans3-Regular.ttf",
  },
  {
    family: "Oswald",
    category: "Sans",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Oswald-Regular.ttf",
  },
  {
    family: "Source Serif 4",
    category: "Serif",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/SourceSerif4-Regular.ttf",
  },
  {
    family: "Lora",
    category: "Serif",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Lora-Regular.ttf",
  },
  {
    family: "Merriweather",
    category: "Serif",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/Merriweather-Regular.ttf",
  },
  {
    family: "Playfair Display",
    category: "Serif",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/PlayfairDisplay-Regular.ttf",
  },
  {
    family: "PT Serif",
    category: "Serif",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/PTSerif-Regular.ttf",
  },
  {
    family: "JetBrains Mono",
    category: "Mono",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/JetBrainsMono-Regular.ttf",
  },
  {
    family: "Fira Code",
    category: "Mono",
    source: "tyhco-ofl",
    license: "SIL OFL 1.1",
    fileUrl: "/fonts/FiraCode-Regular.ttf",
  },
];

// Tracks which fonts were already injected into each live Yiguirro session via `font.add`.
const injectedFontsBySession = new Map<string, Set<string>>();

// Embedded at compile time inside wordcraft-web.wasm (apps/wordcraft-web/src/web.rs).
const WASM_BUILTIN_FAMILIES = new Set([
  "Plus Jakarta Sans",
  "Inter",
  "Space Grotesk",
  "Source Sans 3",
  "Source Serif 4",
  "JetBrains Mono",
]);

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function loadSystemFontCatalog(): Promise<CatalogFontEntry[]> {
  const sys = await listSystemFonts();
  const oflNames = new Set(TYHCO_OFL_FONTS.map((f) => f.family.toLowerCase()));
  return sys
    .filter((f) => !oflNames.has(f.family.toLowerCase()))
    .map((f) => ({
      family: f.family,
      category: "Sistema" as const,
      source: "system" as const,
      license: "Sistema Operativo",
      styles: f.styles,
    }));
}

export async function applyFontToYiguirro(
  bridge: EmbeddedBridgeEntry,
  font: CatalogFontEntry,
): Promise<{ embedded: boolean }> {
  let cache = injectedFontsBySession.get(bridge.sessionId);
  if (!cache) {
    cache = new Set<string>();
    injectedFontsBySession.set(bridge.sessionId, cache);
  }

  let embedded = cache.has(font.family) || WASM_BUILTIN_FAMILIES.has(font.family);
  if (!embedded) {
    let base64Data: string | null = null;
    if (font.source === "tyhco-ofl" && font.fileUrl) {
      const resp = await fetch(font.fileUrl);
      if (resp.ok) {
        const buf = new Uint8Array(await resp.arrayBuffer());
        base64Data = bytesToBase64(buf);
      }
    } else if (font.source === "system") {
      base64Data = await readSystemFontBytes(font.family);
    }

    if (base64Data) {
      try {
        await bridge.runPageCommand("font.add", {
          name: font.family,
          data: base64Data,
        });
        cache.add(font.family);
        embedded = true;
      } catch {
        // Still apply format.font below even if font.add fails (e.g. already built-in)
      }
    }
  }

  await bridge.runPageCommand("format.font", { name: font.family });
  return { embedded };
}

/**
 * Background-registers all additional bundled Google Fonts (SIL OFL 1.1) into WordCraft so the
 * ribbon's native font dropdown displays all 20 offline families without blocking startup.
 */
export async function preloadAdditionalOflFonts(bridge: EmbeddedBridgeEntry): Promise<void> {
  let cache = injectedFontsBySession.get(bridge.sessionId);
  if (!cache) {
    cache = new Set<string>();
    injectedFontsBySession.set(bridge.sessionId, cache);
  }

  for (const font of TYHCO_OFL_FONTS) {
    if (WASM_BUILTIN_FAMILIES.has(font.family) || cache.has(font.family) || !font.fileUrl) {
      continue;
    }
    try {
      const resp = await fetch(font.fileUrl);
      if (!resp.ok) continue;
      const buf = new Uint8Array(await resp.arrayBuffer());
      const base64Data = bytesToBase64(buf);
      await bridge.runPageCommand("font.add", {
        name: font.family,
        data: base64Data,
      });
      cache.add(font.family);
    } catch {
      // Ignore individual preload failures so editor stays responsive
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 40));
  }
}
