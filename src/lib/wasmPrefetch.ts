import { isTauriRuntime } from "./ipc";

export const WASM_BUILD_VER = "20261224-perf6";
export const WASM_CACHE_NAME = "tyhco-wasm-v2";

export type WasmModuleId = "yiguirro" | "hormiga" | "tucan";

const inFlight = new Map<WasmModuleId, AbortController>();
const warmed = new Set<WasmModuleId>();

export function cancelWasmPrefetch(mod: string): void {
  if (!isWasmModule(mod)) return;
  const ctrl = inFlight.get(mod);
  if (ctrl) {
    ctrl.abort();
    inFlight.delete(mod);
  }
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

function getConnection(): NetworkInformationLike | undefined {
  return (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
}

function shouldSkipPrefetch(): boolean {
  if (typeof window === "undefined") return true;
  if (!("caches" in window)) return true;
  // On Tauri desktop, WASM assets are bundled locally on disk; background prefetching
  // wastes CPU/RAM while the user is launching or typing.
  if (isTauriRuntime()) return true;
  if (getConnection()?.saveData) return true;
  return false;
}

function isFastConnection(): boolean {
  const type = getConnection()?.effectiveType;
  return type === undefined || type === "4g";
}

export function isWasmModule(mod: string): mod is WasmModuleId {
  return mod === "yiguirro" || mod === "hormiga" || mod === "tucan";
}

export function prefetchModuleWasm(mod: string): void {
  if (!isWasmModule(mod)) return;
  if (warmed.has(mod) || inFlight.has(mod) || shouldSkipPrefetch()) return;

  const controller = new AbortController();
  inFlight.set(mod, controller);
  const { signal } = controller;
  const decodedKey = new URL(`/apps/${mod}/app_bg.wasm?v=${WASM_BUILD_VER}`, window.location.origin).href;
  const brUrl = new URL(`/apps/${mod}/app_bg.wasm.br?v=${WASM_BUILD_VER}`, window.location.origin).href;
  const gzUrl = new URL(`/apps/${mod}/app_bg.wasm.gzbin?v=${WASM_BUILD_VER}`, window.location.origin).href;
  const jsUrl = new URL(`/apps/${mod}/app.js?v=${WASM_BUILD_VER}`, window.location.origin).href;

  void (async () => {
    try {
      const cache = await window.caches.open(WASM_CACHE_NAME);
      if (await cache.match(decodedKey)) {
        warmed.add(mod);
        return;
      }

      void fetch(jsUrl, { priority: "low", signal } as RequestInit).catch(() => {});

      let cachedFromBr = false;
      try {
        const res = await fetch(brUrl, { priority: "low", signal } as RequestInit);
        const encoding = (res.headers.get("content-encoding") || "").toLowerCase();
        const contentType = (res.headers.get("content-type") || "").toLowerCase();
        const brLen = Number(res.headers.get("content-length") || 0);

        if (
          res.ok &&
          res.body &&
          encoding.includes("br") &&
          !contentType.includes("text/html") &&
          !(brLen > 0 && brLen < 100_000)
        ) {
          const normalized = new Response(res.body, {
            headers: { "Content-Type": "application/wasm" },
          });
          await cache.put(decodedKey, normalized);
          cachedFromBr = true;
        } else {
          await res.body?.cancel().catch(() => {});
        }
      } catch {
        // Fall through to gzbin if Brotli download/decoding fails
      }

      if (!cachedFromBr) {
        const gzRes = await fetch(gzUrl, { priority: "low", signal } as RequestInit);
        const gzType = (gzRes.headers.get("content-type") || "").toLowerCase();
        if (!gzRes.ok || !gzRes.body || gzType.includes("text/html")) {
          return;
        }
        const gzLen = Number(gzRes.headers.get("content-length") || 0);
        if (gzLen > 0 && gzLen < 100_000) {
          return;
        }
        if (typeof DecompressionStream === "function") {
          const decoded = gzRes.body.pipeThrough(new DecompressionStream("gzip"));
          await cache.put(
            decodedKey,
            new Response(decoded, { headers: { "Content-Type": "application/wasm" } }),
          );
        }
      }

      const keys = await cache.keys();
      const prefix = `${window.location.origin}/apps/${mod}/app_bg.wasm`;
      await Promise.all(
        keys
          .filter((req) => req.url.startsWith(prefix) && req.url !== decodedKey)
          .map((req) => cache.delete(req)),
      );
      warmed.add(mod);
    } catch {
      // Ignore background prefetch errors (offline/vite-dev)
    } finally {
      inFlight.delete(mod);
    }
  })();
}

export function scheduleIdleWasmWarmup(): () => void {
  if (shouldSkipPrefetch() || !isFastConnection()) return () => {};
  let cancelled = false;
  let idleHandle: number | null = null;

  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  // Only warm up Yigüirro gently on fast web connections; Hormiga and Tucán
  // prefetch on hover/focus so we never saturate CPU/bandwidth during startup.
  const timer = window.setTimeout(() => {
    if (cancelled) return;
    const run = () => {
      if (!cancelled) {
        prefetchModuleWasm("yiguirro");
      }
    };
    if (typeof w.requestIdleCallback === "function") {
      idleHandle = w.requestIdleCallback(run, { timeout: 3000 });
    } else {
      run();
    }
  }, 4000);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
    if (idleHandle !== null) {
      w.cancelIdleCallback?.(idleHandle);
    }
  };
}
