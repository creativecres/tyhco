import { parseInspectedBlocks } from "./autosave";
import type { EmbeddedBridgeEntry } from "./embeddedRegistry";
import {
  isTauriRuntime,
  voiceDownloadModel,
  voiceListModels,
  voiceStartRecording,
  voiceStopAndTranscribe,
  type VoiceStatusDto,
} from "./ipc";

export type VoiceState =
  | "idle"
  | "listening"
  | "processing"
  | "no-mic"
  | "denied"
  | "unsupported"
  | "error";

export type DictationLang = "es-CR" | "es-ES" | "en-US";

export const DICTATION_LANGUAGES: Array<{ code: DictationLang; label: string }> = [
  { code: "es-CR", label: "Español (Costa Rica)" },
  { code: "es-ES", label: "Español (España)" },
  { code: "en-US", label: "English (US)" },
];

export type VoiceBridgeSource = EmbeddedBridgeEntry | null | (() => EmbeddedBridgeEntry | null);

type WordcraftPos = Record<string, unknown>;

interface LiveDictationSpan {
  start: WordcraftPos;
  end: WordcraftPos;
  text: string;
  rawWritten: string;
}

interface SpeechRecognitionAlt {
  transcript?: string;
}
interface SpeechRecognitionResult {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlt;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
}
interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export interface VoiceCallbacks {
  onStateChange: (state: VoiceState, detail?: string) => void;
  onInterimText: (text: string) => void;
  onCommittedText: (text: string) => void;
}

const MAX_SILENT_RESTARTS = 12;

export function isWebSpeechSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return typeof w.SpeechRecognition === "function" || typeof w.webkitSpeechRecognition === "function";
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === "function" ? (ctor as new () => SpeechRecognitionLike) : null;
}

export async function getVoiceCapabilities(): Promise<VoiceStatusDto> {
  return voiceListModels();
}

export async function installWhisperModel(modelId: string): Promise<string> {
  return voiceDownloadModel(modelId);
}

function toBridgeGetter(source: VoiceBridgeSource): () => EmbeddedBridgeEntry | null {
  return typeof source === "function" ? source : () => source;
}

function unwrapCommandResult(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const rec = raw as Record<string, unknown>;
  if (rec.ok === false) {
    throw new Error(String(rec.error ?? "No se pudo insertar texto en Yigüirro."));
  }
  if ("result" in rec) return rec.result;
  if ("data" in rec) return rec.data;
  return rec;
}

function isWordcraftPos(value: unknown): value is WordcraftPos {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  const hasOffset = typeof rec.off === "number";
  const hasLoc = Array.isArray(rec.path) || typeof rec.block === "number";
  return hasOffset && hasLoc;
}

function extractFocusPos(raw: unknown): WordcraftPos | null {
  const payload = unwrapCommandResult(raw);
  if (!payload || typeof payload !== "object") return null;
  const rec = payload as Record<string, unknown>;
  if (isWordcraftPos(rec.focus)) return rec.focus;
  if (isWordcraftPos(rec.anchor)) return rec.anchor;
  if (isWordcraftPos(rec)) return rec;
  return null;
}

export function applyVoiceCommands(text: string): string {
  const withBreaks = text
    .replace(/\b(?:nuevo párrafo|punto y aparte|salto de línea|nueva línea|new paragraph)\b/gi, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n");
  return withBreaks
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .trim();
}

function startsWithPunctuation(text: string): boolean {
  return /^[.,;:!?)\]}…—–-]/.test(text);
}

function isCaretAtLineStart(pos: WordcraftPos | null): boolean {
  return Boolean(pos && typeof pos.off === "number" && pos.off === 0);
}

async function runTextInsert(bridge: EmbeddedBridgeEntry, text: string): Promise<WordcraftPos | null> {
  const params = text.includes("\n")
    ? { text, raw: true, paragraphs: true }
    : { text, raw: true };
  const raw = await bridge.runPageCommand("text.insert", params);
  return extractFocusPos(raw);
}

async function getCaretPos(bridge: EmbeddedBridgeEntry): Promise<WordcraftPos | null> {
  try {
    const raw = await bridge.runPageCommand("select.collapse", { end: true });
    return extractFocusPos(raw);
  } catch {
    return null;
  }
}

async function needsSpaceBeforeCaret(
  bridge: EmbeddedBridgeEntry,
  pos: WordcraftPos | null,
  lastWrittenTail: string | null,
): Promise<boolean> {
  if (isCaretAtLineStart(pos)) return false;
  if (lastWrittenTail !== null) {
    return !/[\s\n]$/.test(lastWrittenTail);
  }
  if (!pos) return false;

  const blockIdx =
    Array.isArray(pos.path) && typeof pos.path[0] === "number"
      ? pos.path[0]
      : typeof pos.block === "number"
        ? pos.block
        : null;
  const off = typeof pos.off === "number" ? pos.off : 0;
  if (off <= 0) return false;

  if (blockIdx !== null) {
    try {
      const doc = await bridge.docInspect();
      const blocks = parseInspectedBlocks(doc);
      const hit = blocks.find((b) => b.index === blockIdx);
      if (hit && hit.type === "paragraph") {
        const bytes = new TextEncoder().encode(hit.text);
        const before = new TextDecoder().decode(bytes.slice(0, off));
        return before.length > 0 && !/[\s\n]$/.test(before);
      }
    } catch {
      // Best effort: fall back to offset check below
    }
  }
  return true;
}

export class YiguirroVoiceSession {
  private recognition: SpeechRecognitionLike | null = null;
  private mode: "none" | "tauri-cpal" | "web-speech" = "none";
  private getBridge: () => EmbeddedBridgeEntry | null = () => null;
  private keepListening = false;
  private runGen = 0;
  private restartsWithoutSpeech = 0;
  private restartTimer: number | null = null;
  private liveSpan: LiveDictationSpan | null = null;
  private lastWrittenTail: string | null = null;
  private pendingFinals: string[] = [];
  private pendingInterim = "";
  private hasPendingInterimUpdate = false;
  private draining = false;
  private drainPromise: Promise<void> = Promise.resolve();

  isActive(): boolean {
    return this.mode !== "none" || this.keepListening;
  }

  abort(): void {
    this.runGen += 1;
    this.keepListening = false;
    this.mode = "none";
    this.clearRestartTimer();
    this.detachAndStopRecognition(true);
    this.resetPendingState();
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private resetPendingState(): void {
    this.liveSpan = null;
    this.lastWrittenTail = null;
    this.pendingFinals = [];
    this.pendingInterim = "";
    this.hasPendingInterimUpdate = false;
    this.restartsWithoutSpeech = 0;
  }

  private detachAndStopRecognition(preferAbort = false): void {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (preferAbort && typeof rec.abort === "function") {
        rec.abort();
      } else {
        rec.stop();
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  async start(
    lang: DictationLang,
    bridgeOrGetter: VoiceBridgeSource,
    callbacks: VoiceCallbacks,
    preferWhisper: boolean,
  ): Promise<void> {
    if (this.isActive()) return;

    this.getBridge = toBridgeGetter(bridgeOrGetter);
    this.clearRestartTimer();
    this.resetPendingState();
    const gen = ++this.runGen;

    if (isTauriRuntime() && preferWhisper) {
      try {
        await voiceStartRecording();
        this.mode = "tauri-cpal";
        callbacks.onStateChange("listening", "Grabando audio local con micrófono (cpal 16 kHz)…");
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes("micrófono")) {
          callbacks.onStateChange("no-mic", msg);
          return;
        }
        callbacks.onStateChange("error", msg);
        return;
      }
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) {
      if (isTauriRuntime()) {
        try {
          await voiceStartRecording();
          this.mode = "tauri-cpal";
          callbacks.onStateChange("listening", "Grabando audio local con micrófono (cpal)…");
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          callbacks.onStateChange("error", msg);
          return;
        }
      }
      callbacks.onStateChange(
        "unsupported",
        "Este navegador no expone SpeechRecognition / webkitSpeechRecognition. Usa Chromium/Edge/Chrome o la app de escritorio Tauri.",
      );
      return;
    }

    this.keepListening = true;
    this.mode = "web-speech";
    this.launchRecognition(Ctor, lang, callbacks, gen);
  }

  private launchRecognition(
    Ctor: new () => SpeechRecognitionLike,
    lang: DictationLang,
    callbacks: VoiceCallbacks,
    gen: number,
  ): void {
    if (gen !== this.runGen || !this.keepListening) return;

    try {
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;

      const processedFinals = new Set<number>();

      rec.onresult = (event) => {
        if (gen !== this.runGen) return;

        let interim = "";
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res[0]?.transcript ?? "";
          if (res.isFinal) {
            if (!processedFinals.has(i)) {
              processedFinals.add(i);
              this.restartsWithoutSpeech = 0;
              if (text.trim()) {
                this.pendingFinals.push(text);
              }
            }
          } else {
            this.restartsWithoutSpeech = 0;
            interim += text;
          }
        }

        const cleanInterim = interim.trim();
        callbacks.onInterimText(cleanInterim);
        this.pendingInterim = cleanInterim;
        this.hasPendingInterimUpdate = true;
        this.scheduleDrain(gen, callbacks);
      };

      rec.onerror = (ev) => {
        if (gen !== this.runGen) return;
        const code = ev.error ?? "";

        if (code === "no-speech") {
          this.restartsWithoutSpeech += 1;
          if (this.keepListening && this.restartsWithoutSpeech < MAX_SILENT_RESTARTS) {
            callbacks.onStateChange("listening", "Escuchando… habla para escribir en la hoja");
          }
          return;
        }

        if (code === "aborted" && !this.keepListening) {
          return;
        }

        this.keepListening = false;
        this.mode = "none";
        this.detachAndStopRecognition(false);

        if (code === "not-allowed" || code === "service-not-allowed") {
          callbacks.onStateChange("denied", "Permiso de micrófono denegado en el navegador.");
        } else if (code === "audio-capture") {
          callbacks.onStateChange("no-mic", "No se detectó ningún micrófono activo.");
        } else if (code === "network") {
          callbacks.onStateChange("error", "Error de red del reconocimiento de voz del navegador.");
        } else {
          callbacks.onStateChange("error", ev.message || `Error de reconocimiento (${code})`);
        }
      };

      rec.onend = () => {
        if (gen !== this.runGen) return;
        this.recognition = null;

        this.drainPromise = this.drainPromise.then(() => {
          if (gen !== this.runGen) return;
          if (this.liveSpan) {
            callbacks.onCommittedText(this.liveSpan.text);
            this.liveSpan = null;
          }
          this.pendingInterim = "";
          this.hasPendingInterimUpdate = false;
          callbacks.onInterimText("");

          if (this.keepListening && this.mode === "web-speech" && this.restartsWithoutSpeech < MAX_SILENT_RESTARTS) {
            this.clearRestartTimer();
            this.restartTimer = window.setTimeout(() => {
              this.restartTimer = null;
              this.launchRecognition(Ctor, lang, callbacks, gen);
            }, 220);
            return;
          }

          this.keepListening = false;
          this.mode = "none";
          callbacks.onStateChange(
            "idle",
            this.restartsWithoutSpeech >= MAX_SILENT_RESTARTS
              ? "Dictado en pausa por silencio prolongado."
              : "Dictado finalizado.",
          );
        });
      };

      this.recognition = rec;
      rec.start();
      callbacks.onStateChange("listening", `Escuchando (${lang}) · escribe en vivo en la hoja…`);
    } catch (err) {
      this.keepListening = false;
      this.mode = "none";
      this.recognition = null;
      const msg = err instanceof Error ? err.message : String(err);
      callbacks.onStateChange("error", msg);
    }
  }

  private scheduleDrain(gen: number, callbacks: VoiceCallbacks): void {
    if (this.draining) return;
    this.draining = true;
    this.drainPromise = this.drainQueue(gen, callbacks).finally(() => {
      this.draining = false;
      if (gen === this.runGen && (this.pendingFinals.length > 0 || this.hasPendingInterimUpdate)) {
        this.scheduleDrain(gen, callbacks);
      }
    });
  }

  private async drainQueue(gen: number, callbacks: VoiceCallbacks): Promise<void> {
    while (gen === this.runGen && (this.pendingFinals.length > 0 || this.hasPendingInterimUpdate)) {
      const bridge = this.getBridge();
      if (!bridge) {
        callbacks.onStateChange("listening", "Esperando a que la hoja de Yigüirro esté lista…");
        return;
      }

      try {
        while (gen === this.runGen && this.pendingFinals.length > 0) {
          const rawFinal = this.pendingFinals.shift() ?? "";
          const cleanFinal = applyVoiceCommands(rawFinal);
          if (!cleanFinal) continue;

          let finalWrite = cleanFinal;
          if (this.liveSpan) {
            const keepLeadingSpace =
              this.liveSpan.rawWritten.startsWith(" ") &&
              !startsWithPunctuation(cleanFinal) &&
              !cleanFinal.startsWith("\n");
            finalWrite = (keepLeadingSpace ? " " : "") + cleanFinal;
            await bridge.runPageCommand("select.range", {
              anchor: this.liveSpan.start,
              focus: this.liveSpan.end,
            });
            this.liveSpan = null;
            await runTextInsert(bridge, finalWrite);
          } else {
            const caret = await getCaretPos(bridge);
            const addSpace =
              !startsWithPunctuation(cleanFinal) &&
              !cleanFinal.startsWith("\n") &&
              (await needsSpaceBeforeCaret(bridge, caret, this.lastWrittenTail));
            finalWrite = (addSpace ? " " : "") + cleanFinal;
            await runTextInsert(bridge, finalWrite);
          }

          this.lastWrittenTail = finalWrite.slice(-1);
          callbacks.onCommittedText(cleanFinal);
          callbacks.onStateChange("listening", "Escribiendo en vivo en la hoja…");
        }

        if (gen === this.runGen && this.hasPendingInterimUpdate) {
          const nextInterim = this.pendingInterim;
          this.hasPendingInterimUpdate = false;
          const liveText = nextInterim.replace(/\s+/g, " ").trim();

          if (!liveText) {
            if (this.liveSpan) {
              await bridge.runPageCommand("select.range", {
                anchor: this.liveSpan.start,
                focus: this.liveSpan.end,
              });
              await bridge.runPageCommand("text.delete", {});
              this.liveSpan = null;
            }
          } else if (this.liveSpan) {
            if (this.liveSpan.text !== liveText) {
              const keepLeadingSpace =
                this.liveSpan.rawWritten.startsWith(" ") && !startsWithPunctuation(liveText);
              const desiredWrite = (keepLeadingSpace ? " " : "") + liveText;

              if (desiredWrite.startsWith(this.liveSpan.rawWritten)) {
                const delta = desiredWrite.slice(this.liveSpan.rawWritten.length);
                if (delta) {
                  const nextFocus = await runTextInsert(bridge, delta);
                  if (nextFocus) {
                    this.liveSpan = {
                      start: this.liveSpan.start,
                      end: nextFocus,
                      text: liveText,
                      rawWritten: desiredWrite,
                    };
                  } else {
                    this.liveSpan = null;
                  }
                  this.lastWrittenTail = desiredWrite.slice(-1);
                }
              } else {
                await bridge.runPageCommand("select.range", {
                  anchor: this.liveSpan.start,
                  focus: this.liveSpan.end,
                });
                const nextFocus = await runTextInsert(bridge, desiredWrite);
                if (nextFocus) {
                  this.liveSpan = {
                    start: this.liveSpan.start,
                    end: nextFocus,
                    text: liveText,
                    rawWritten: desiredWrite,
                  };
                } else {
                  this.liveSpan = null;
                }
                this.lastWrittenTail = desiredWrite.slice(-1);
              }
            }
            callbacks.onStateChange("listening", "Escribiendo en vivo en la hoja…");
          } else {
            const startPos = await getCaretPos(bridge);
            const addSpace =
              !startsWithPunctuation(liveText) &&
              (await needsSpaceBeforeCaret(bridge, startPos, this.lastWrittenTail));
            const desiredWrite = (addSpace ? " " : "") + liveText;
            const endPos = await runTextInsert(bridge, desiredWrite);
            if (startPos && endPos) {
              this.liveSpan = {
                start: startPos,
                end: endPos,
                text: liveText,
                rawWritten: desiredWrite,
              };
            }
            this.lastWrittenTail = desiredWrite.slice(-1);
            callbacks.onStateChange("listening", "Escribiendo en vivo en la hoja…");
          }
        }
      } catch (err) {
        this.liveSpan = null;
        this.hasPendingInterimUpdate = false;
        const msg = err instanceof Error ? err.message : String(err);
        callbacks.onStateChange("listening", `Aviso al insertar en la hoja: ${msg}`);
        return;
      }
    }
  }

  async stop(
    lang: DictationLang,
    modelId: string,
    bridgeOrGetter: VoiceBridgeSource,
    callbacks: VoiceCallbacks,
  ): Promise<void> {
    this.getBridge = toBridgeGetter(bridgeOrGetter);

    if (this.mode === "web-speech") {
      this.keepListening = false;
      this.mode = "none";
      this.clearRestartTimer();
      this.detachAndStopRecognition(false);

      await this.drainPromise.catch(() => {});

      const bridge = this.getBridge();
      if (this.liveSpan) {
        callbacks.onCommittedText(this.liveSpan.text);
        this.liveSpan = null;
      } else if (this.pendingInterim && bridge) {
        const clean = applyVoiceCommands(this.pendingInterim);
        if (clean) {
          try {
            const caret = await getCaretPos(bridge);
            const addSpace =
              !startsWithPunctuation(clean) &&
              !clean.startsWith("\n") &&
              (await needsSpaceBeforeCaret(bridge, caret, this.lastWrittenTail));
            const finalWrite = (addSpace ? " " : "") + clean;
            await runTextInsert(bridge, finalWrite);
            this.lastWrittenTail = finalWrite.slice(-1);
            callbacks.onCommittedText(clean);
          } catch {
            // Best effort final flush
          }
        }
      }

      this.runGen += 1;
      this.resetPendingState();
      callbacks.onInterimText("");
      callbacks.onStateChange("idle", "Dictado finalizado en la hoja.");
      return;
    }

    if (this.mode === "tauri-cpal") {
      this.mode = "none";
      callbacks.onStateChange("processing", "Procesando audio local con Whisper…");
      try {
        const res = await voiceStopAndTranscribe(lang, modelId);
        if (res.needsModel) {
          callbacks.onStateChange(
            "error",
            "Descarga primero un modelo Whisper (tiny/base) en el panel de Dictado para transcribir sin conexión.",
          );
          return;
        }
        if (res.needsBinary) {
          callbacks.onStateChange(
            "error",
            `Audio grabado (${res.durationMs} ms). Coloca whisper-cli.exe en la carpeta de modelos de TYHCO o compila con --features native-whisper para transcripción Whisper offline.`,
          );
          return;
        }
        const clean = applyVoiceCommands(res.text);
        if (clean) {
          callbacks.onCommittedText(clean);
          const bridge = this.getBridge();
          if (bridge) {
            const caret = await getCaretPos(bridge);
            const addSpace =
              !startsWithPunctuation(clean) &&
              !clean.startsWith("\n") &&
              (await needsSpaceBeforeCaret(bridge, caret, this.lastWrittenTail));
            const finalWrite = (addSpace ? " " : "") + clean;
            await runTextInsert(bridge, finalWrite);
            this.lastWrittenTail = finalWrite.slice(-1);
          }
          callbacks.onStateChange("idle", `Insertado (${res.engine}, ${res.durationMs} ms).`);
        } else {
          callbacks.onStateChange("idle", "Audio demasiado corto o en silencio.");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        callbacks.onStateChange("error", msg);
      }
    }
  }
}
