export type EmbeddedAppId = "wordcraft" | "gridcraft" | "deckcraft";

export interface EmbeddedPageApi {
  commands?: () => Promise<unknown>;
  execute?: (method: string, params?: unknown) => Promise<unknown>;
  request?: (method: string, params?: unknown) => Promise<unknown>;
  docInspect?: () => Promise<unknown>;
  uiInspect?: () => Promise<unknown>;
  screenshot?: () => Promise<unknown>;
}

export interface EmbeddedBridgeEntry {
  sessionId: string;
  appId: EmbeddedAppId;
  win: Window;
  sendOpen: (name: string, bytes: Uint8Array) => void;
  runPageCommand: (command: string, params?: unknown) => Promise<unknown>;
  docInspect: () => Promise<unknown>;
  uiInspect: () => Promise<unknown>;
  requestSilentSave?: () => Promise<boolean>;
}

const bridges = new Map<string, EmbeddedBridgeEntry>();
const pendingInitialFiles = new Map<string, { name: string; bytes: Uint8Array }>();

export function registerEmbeddedBridge(entry: EmbeddedBridgeEntry): void {
  bridges.set(entry.sessionId, entry);
}

export function unregisterEmbeddedBridge(sessionId: string): void {
  bridges.delete(sessionId);
}

export function getEmbeddedBridge(sessionId: string): EmbeddedBridgeEntry | undefined {
  return bridges.get(sessionId);
}

/** Wait for the WASM ready handshake, rather than sending commands to a loading iframe. */
export function waitForEmbeddedBridge(
  sessionId: string,
  signal?: AbortSignal,
  timeoutMs = 120_000,
): Promise<EmbeddedBridgeEntry> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(new Error("Envío cancelado."));
    };
    const check = () => {
      if (signal?.aborted) return abort();
      const bridge = bridges.get(sessionId);
      if (bridge) {
        cleanup();
        resolve(bridge);
      } else if (Date.now() - started >= timeoutMs) {
        cleanup();
        reject(new Error("Tucán no terminó de cargar. Vuelve a Colibrí e inténtalo de nuevo."));
      } else {
        timer = setTimeout(check, 100);
      }
    };
    signal?.addEventListener("abort", abort, { once: true });
    check();
  });
}

export function queueInitialFileForSession(
  sessionId: string,
  name: string,
  bytes: Uint8Array,
): void {
  const existing = bridges.get(sessionId);
  if (existing) {
    existing.sendOpen(name, bytes);
    return;
  }
  pendingInitialFiles.set(sessionId, { name, bytes });
}

export function consumeInitialFileForSession(
  sessionId: string,
): { name: string; bytes: Uint8Array } | null {
  const pending = pendingInitialFiles.get(sessionId) ?? null;
  if (pending) {
    pendingInitialFiles.delete(sessionId);
  }
  return pending;
}
