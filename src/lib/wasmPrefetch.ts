export const WASM_BUILD_VER = "20261205-br1";
export const WASM_CACHE_NAME = "tyhco-wasm-v1";

export type WasmModuleId = "yiguirro" | "hormiga" | "tucan";

const ALL_MODULES: WasmModuleId[] = ["yiguirro", "hormiga", "tucan"];
const inFlight = new Set<WasmModuleId>();
const warmed = new Set<WasmModuleId>();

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

  inFlight.add(mod);
  const brUrl = new URL(`/apps/${mod}/app_bg.wasm.br?v=${WASM_BUILD_VER}`, window.location.origin).href;
  const gzUrl = new URL(`/apps/${mod}/app_bg.wasm.gzbin?v=${WASM_BUILD_VER}`, window.location.origin).href;
  const jsUrl = new URL(`/apps/${mod}/app.js?v=${WASM_BUILD_VER}`, window.location.origin).href;

  void (async () => {
    try {
      const cache = await window.caches.open(WASM_CACHE_NAME);
      if (await cache.match(brUrl)) {
        warmed.add(mod);
        return;
      }

      void fetch(jsUrl, { priority: "low" } as RequestInit).catch(() => {});

      const res = await fetch(brUrl, { priority: "low" } as RequestInit);
      const encoding = (res.headers.get("content-encoding") || "").toLowerCase();
      const contentType = (res.headers.get("content-type") || "").toLowerCase();

      if (res.ok && encoding.includes("br") && !contentType.includes("text/html")) {
        // The network layer decoded the body already; store normalized so
        // boot.js reads decoded wasm from cache.
        const normalized = new Response(res.body, {
          headers: { "Content-Type": "application/wasm" },
        });
        await cache.put(brUrl, normalized);
      } else {
        await res.body?.cancel().catch(() => {});
        const gzRes = await fetch(gzUrl, { priority: "low" } as RequestInit);
        const gzType = (gzRes.headers.get("content-type") || "").toLowerCase();
        if (!gzRes.ok || gzType.includes("text/html")) {
          return;
        }
        const gzLen = Number(gzRes.headers.get("content-length") || 0);
        if (gzLen > 0 && gzLen < 100_000) {
          return;
        }
        await cache.put(gzUrl, gzRes);
      }

      const keys = await cache.keys();
      const prefix = `${window.location.origin}/apps/${mod}/app_bg.wasm`;
      await Promise.all(
        keys
          .filter((req) => req.url.startsWith(prefix) && req.url !== brUrl && req.url !== gzUrl)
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
  if (shouldSkipPrefetch()) return () => {};
  let cancelled = false;
  const timers: number[] = [];
  const idleHandles: number[] = [];

  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  const schedule = (cb: () => void) => {
    if (typeof w.requestIdleCallback === "function") {
      idleHandles.push(w.requestIdleCallback(cb, { timeout: 2000 }));
    } else {
      cb();
    }
  };

  ALL_MODULES.forEach((mod, index) => {
    // Stagger module warmups so the first one (yiguirro) is not competing
    // for bandwidth with the rest; extra modules only on fast connections.
    timers.push(
      window.setTimeout(
        () => {
          if (cancelled) return;
          const run = () => {
            if (cancelled) return;
            if (index > 0 && !isFastConnection()) return;
            prefetchModuleWasm(mod);
          };
          if (index === 0) {
            schedule(run);
          } else {
            run();
          }
        },
        1800 + index * 2500,
      ),
    );
  });

  return () => {
    cancelled = true;
    timers.forEach((t) => window.clearTimeout(t));
    idleHandles.forEach((id) => w.cancelIdleCallback?.(id));
  };
}
