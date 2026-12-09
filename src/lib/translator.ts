import {
  formatParagraphMarkdown,
  formatTableMarkdown,
  parseInspectedBlocks,
} from "./autosave";
import type { EmbeddedBridgeEntry } from "./embeddedRegistry";
import { checkLocalTranslator, translateLocalText, type TranslatorStatusDto } from "./ipc";
import { useSuiteStore } from "./store";

export type TranslatorProvider = "libretranslate" | "argos-cli" | "opus-mt" | "madlad-openai";

export interface TranslatorConfig {
  provider: TranslatorProvider;
  endpoint: string;
  sourceLang: string;
  targetLang: string;
}

export interface QuickTranslationContext {
  mode: "selection" | "paragraph" | "empty";
  sourceText: string;
  paragraphIndex?: number;
}

export interface FullDocProgress {
  completed: number;
  total: number;
  percent: number;
  label: string;
}

const TRANSLATOR_CONFIG_KEY = "tyhco.translator.config.v1";

export const DEFAULT_TRANSLATOR_CONFIG: TranslatorConfig = {
  provider: "libretranslate",
  endpoint: "http://127.0.0.1:5000",
  sourceLang: "es",
  targetLang: "en",
};

export const SUPPORTED_LANGUAGES = [
  { code: "es", label: "Español" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "pt", label: "Português" },
  { code: "de", label: "Deutsch" },
  { code: "it", label: "Italiano" },
];

export const TRANSLATOR_PROVIDER_PRESETS: Array<{
  id: TranslatorProvider;
  label: string;
  defaultEndpoint: string;
  hint: string;
}> = [
  {
    id: "libretranslate",
    label: "Argos / LibreTranslate (HTTP Local)",
    defaultEndpoint: "http://127.0.0.1:5000",
    hint: "libretranslate --host 127.0.0.1 --port 5000",
  },
  {
    id: "argos-cli",
    label: "Argos Translate CLI (Solo Escritorio)",
    defaultEndpoint: "argos-translate CLI",
    hint: "pip install argostranslate && argospm install translate-es_en",
  },
  {
    id: "opus-mt",
    label: "Opus-MT (Servidor HTTP Local)",
    defaultEndpoint: "http://127.0.0.1:5050",
    hint: "Servicio HTTP local /translate sobre Helsinki-NLP Opus-MT",
  },
  {
    id: "madlad-openai",
    label: "MADLAD-400 (Endpoint Local OpenAI)",
    defaultEndpoint: "http://127.0.0.1:8080",
    hint: "llama-server / vLLM local en /v1/chat/completions",
  },
];

export function loadTranslatorConfig(): TranslatorConfig {
  if (typeof window === "undefined") return { ...DEFAULT_TRANSLATOR_CONFIG };
  const raw = window.localStorage.getItem(TRANSLATOR_CONFIG_KEY);
  if (!raw) return { ...DEFAULT_TRANSLATOR_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<TranslatorConfig>;
    return {
      provider: (TRANSLATOR_PROVIDER_PRESETS.some((p) => p.id === parsed.provider)
        ? parsed.provider
        : DEFAULT_TRANSLATOR_CONFIG.provider) as TranslatorProvider,
      endpoint:
        typeof parsed.endpoint === "string" && parsed.endpoint.trim()
          ? parsed.endpoint
          : DEFAULT_TRANSLATOR_CONFIG.endpoint,
      sourceLang:
        typeof parsed.sourceLang === "string" && parsed.sourceLang
          ? parsed.sourceLang
          : DEFAULT_TRANSLATOR_CONFIG.sourceLang,
      targetLang:
        typeof parsed.targetLang === "string" && parsed.targetLang
          ? parsed.targetLang
          : DEFAULT_TRANSLATOR_CONFIG.targetLang,
    };
  } catch {
    return { ...DEFAULT_TRANSLATOR_CONFIG };
  }
}

export function saveTranslatorConfig(config: TranslatorConfig): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TRANSLATOR_CONFIG_KEY, JSON.stringify(config));
}

export async function checkTranslatorHealth(
  config: TranslatorConfig,
): Promise<TranslatorStatusDto> {
  return checkLocalTranslator(config.provider, config.endpoint);
}

export async function extractQuickContext(
  bridge: EmbeddedBridgeEntry,
): Promise<QuickTranslationContext> {
  let selText = "";
  let focusBlockIdx: number | undefined;

  try {
    const selRaw = (await bridge.runPageCommand("document.selection", {})) as Record<
      string,
      unknown
    > | null;
    if (selRaw && typeof selRaw === "object") {
      if (typeof selRaw.text === "string" && selRaw.text.trim()) {
        return { mode: "selection", sourceText: selRaw.text };
      }
      const focus = selRaw.focus as Record<string, unknown> | undefined;
      const path = focus?.path;
      if (Array.isArray(path) && typeof path[0] === "number") {
        focusBlockIdx = path[0];
      } else if (focus && typeof focus.block === "number") {
        focusBlockIdx = focus.block;
      }
    }
  } catch {
    // Fallback to document.inspect below
  }

  try {
    const doc = await bridge.docInspect();
    const blocks = parseInspectedBlocks(doc);
    if (focusBlockIdx !== undefined) {
      const hit = blocks.find((b) => b.index === focusBlockIdx);
      if (hit && hit.type === "paragraph" && hit.text.trim()) {
        return { mode: "paragraph", sourceText: hit.text, paragraphIndex: hit.index };
      }
    }
    const firstNonEmpty = blocks.find(
      (b) => b.type === "paragraph" && b.text.trim().length > 0,
    );
    if (firstNonEmpty && firstNonEmpty.type === "paragraph") {
      selText = firstNonEmpty.text;
      return {
        mode: "paragraph",
        sourceText: selText,
        paragraphIndex: firstNonEmpty.index,
      };
    }
  } catch {
    // Ignore
  }

  return { mode: "empty", sourceText: "" };
}

export async function runQuickTranslation(
  config: TranslatorConfig,
  text: string,
): Promise<string> {
  return translateLocalText(
    config.provider,
    config.endpoint,
    text,
    config.sourceLang,
    config.targetLang,
  );
}

export async function applyQuickTranslationToYiguirro(
  bridge: EmbeddedBridgeEntry,
  ctx: QuickTranslationContext,
  translated: string,
  action: "replace" | "insert-below",
): Promise<void> {
  if (!translated.trim()) return;

  if (action === "insert-below") {
    if (ctx.mode === "paragraph") {
      try {
        await bridge.runPageCommand("caret.paraEnd", {});
      } catch {
        // Insert at current caret if paraEnd fails
      }
    }
    await bridge.runPageCommand("text.insert", { text: `\n${translated}` });
    return;
  }

  if (ctx.mode === "selection") {
    await bridge.runPageCommand("text.insert", { text: translated });
    return;
  }

  if (ctx.sourceText.trim()) {
    try {
      await bridge.runPageCommand("edit.replace", {
        text: ctx.sourceText,
        with: translated,
      });
      return;
    } catch {
      try {
        await bridge.runPageCommand("select.text", { text: ctx.sourceText });
        await bridge.runPageCommand("text.insert", { text: translated });
        return;
      } catch {
        // Final fallback inserts at caret
      }
    }
  }
  await bridge.runPageCommand("text.insert", { text: translated });
}

export async function translateFullDocumentToNewTab(
  bridge: EmbeddedBridgeEntry,
  docTitle: string,
  config: TranslatorConfig,
  onProgress: (progress: FullDocProgress) => void,
): Promise<{ targetTitle: string; unitsTranslated: number }> {
  const doc = await bridge.docInspect();
  const blocks = parseInspectedBlocks(doc);

  let totalUnits = 0;
  for (const b of blocks) {
    if (b.type === "paragraph" && b.text.trim()) totalUnits += 1;
    if (b.type === "table") {
      for (const r of b.cells) {
        for (const c of r) {
          if (c.trim()) totalUnits += 1;
        }
      }
    }
  }

  if (totalUnits === 0) {
    throw new Error("El documento no tiene texto para traducir.");
  }

  let completed = 0;
  const outSections: string[] = [];

  for (const b of blocks) {
    if (b.type === "paragraph") {
      if (!b.text.trim()) continue;
      onProgress({
        completed,
        total: totalUnits,
        percent: Math.round((completed / totalUnits) * 100),
        label: `Traduciendo párrafo ${completed + 1} de ${totalUnits}…`,
      });
      const translated = await translateLocalText(
        config.provider,
        config.endpoint,
        b.text,
        config.sourceLang,
        config.targetLang,
      );
      completed += 1;
      const md = formatParagraphMarkdown(b, translated);
      if (md) outSections.push(md);
      if (b.sectionBreak) outSections.push("---");
    } else if (b.type === "table") {
      const translatedRows: string[][] = [];
      for (const row of b.cells) {
        const outRow: string[] = [];
        for (const cell of row) {
          if (!cell.trim()) {
            outRow.push("");
            continue;
          }
          onProgress({
            completed,
            total: totalUnits,
            percent: Math.round((completed / totalUnits) * 100),
            label: `Traduciendo tabla (${completed + 1}/${totalUnits})…`,
          });
          const translatedCell = await translateLocalText(
            config.provider,
            config.endpoint,
            cell,
            config.sourceLang,
            config.targetLang,
          );
          completed += 1;
          outRow.push(translatedCell);
        }
        translatedRows.push(outRow);
      }
      const mdTable = formatTableMarkdown(translatedRows);
      if (mdTable) outSections.push(mdTable);
    }
  }

  onProgress({
    completed: totalUnits,
    total: totalUnits,
    percent: 100,
    label: "Abriendo pestaña traducida…",
  });

  const targetTitle = `${docTitle} (${config.sourceLang.toUpperCase()} → ${config.targetLang.toUpperCase()})`;
  await useSuiteStore
    .getState()
    .openMarkdownInYiguirro(targetTitle, outSections.join("\n\n"));

  return { targetTitle, unitsTranslated: completed };
}
