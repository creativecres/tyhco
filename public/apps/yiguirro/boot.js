const BUILD_VER = "20261225-mob1";
const CACHE_NAME = "tyhco-wasm-v2";
const DISPLAY_NAME = "Yigüirro";
const APP_ID = "yiguirro";
const WASM_MIME = "application/wasm";

// Cap devicePixelRatio inside WASM canvas to prevent 4K/HiDPI vello_cpu rasterization lag on every keystroke
(function tuneCanvasDpr() {
  try {
    const rawDpr = window.devicePixelRatio || 1;
    let cap = window.innerWidth <= 640 ? 1.0 : 1.25;
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (gl) {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "") : "";
      if (/swiftshader|llvmpipe|softpipe|svga3d|vmsvga|basic render/i.test(renderer)) {
        cap = 1.0;
      }
    } else {
      cap = 1.0;
    }
    if (rawDpr > cap) {
      Object.defineProperty(window, "devicePixelRatio", {
        get: () => cap,
        configurable: true,
      });
    }
  } catch {}
})();

import init from "./app.js?v=20261225-mob1";
import { installTouchBridge } from "../touch-bridge.js?v=20261225-touch2";

installTouchBridge("wordcraft_canvas");

const loadingEl = document.querySelector("[data-ccr-loading]");
const appName = loadingEl?.getAttribute("data-ccr-app") ?? "wordcraft";
const subEl = loadingEl?.querySelector(".ccr-sub");

function isTauriLocalhost() {
  try {
    if (window.location.protocol === "tauri:" || window.location.hostname === "tauri.localhost") {
      return true;
    }
    return Boolean(window.parent && "__TAURI_INTERNALS__" in window.parent);
  } catch {
    return false;
  }
}

async function pruneOldCache(cache, currentKey) {
  try {
    const keys = await cache.keys();
    const prefix = `${window.location.origin}/apps/${APP_ID}/app_bg.wasm`;
    await Promise.all(
      keys
        .filter((req) => req.url.startsWith(prefix) && req.url !== currentKey)
        .map((req) => cache.delete(req)),
    );
    // Clean legacy v1 cache if present
    void caches.delete("tyhco-wasm-v1").catch(() => {});
  } catch {
    // ignore cleanup failures
  }
}

function wrapNetworkProgress(res) {
  const totalBytes = Number(res.headers.get("content-length") || 0);
  let loadedBytes = 0;
  let lastUpdate = 0;

  const progressStream = new TransformStream({
    transform(chunk, controller) {
      loadedBytes += chunk.byteLength;
      if (subEl) {
        const now = performance.now();
        if (now - lastUpdate >= 160) {
          lastUpdate = now;
          const loadedMb = (loadedBytes / 1048576).toFixed(1);
          subEl.textContent =
            totalBytes > 0
              ? `Descargando motor ${DISPLAY_NAME}… ${loadedMb} / ${(totalBytes / 1048576).toFixed(1)} MB`
              : `Descargando motor ${DISPLAY_NAME}… ${loadedMb} MB`;
        }
      }
      controller.enqueue(chunk);
    },
    flush() {
      if (subEl) {
        subEl.textContent = "Compilando e inicializando WebAssembly…";
      }
    },
  });

  return new Response(res.body.pipeThrough(progressStream), {
    headers: { "Content-Type": WASM_MIME },
  });
}

async function bootWasm() {
  const decodedCacheKey = new URL(`./app_bg.wasm?v=${BUILD_VER}`, import.meta.url).href;
  const brUrl = new URL(`./app_bg.wasm.br?v=${BUILD_VER}`, import.meta.url);
  const gzUrl = new URL(`./app_bg.wasm.gzbin?v=${BUILD_VER}`, import.meta.url);
  const rawFallback = new URL(`./app_bg.wasm?v=${BUILD_VER}`, import.meta.url);
  const tauri = isTauriLocalhost();

  let cache = null;
  if ("caches" in self) {
    try {
      cache = await caches.open(CACHE_NAME);
    } catch {
      cache = null;
    }
  }

  // 1. Zero-copy CacheStorage fast-path (native WebAssembly.instantiateStreaming directly from cache)
  if (cache) {
    try {
      const cached = await cache.match(decodedCacheKey);
      const cachedType = (cached?.headers.get("content-type") || "").toLowerCase();
      if (cached && cached.ok && cached.body && cachedType.includes("wasm")) {
        if (subEl) {
          subEl.textContent = `Iniciando motor ${DISPLAY_NAME} desde caché local…`;
        }
        await init({ module_or_path: cached });
        return;
      }
    } catch {
      void cache.delete(decodedCacheKey).catch(() => {});
    }
  }

  // 2. Web Brotli fast-path (skipped on Tauri desktop where .wasm.br is not bundled)
  if (!tauri) {
    try {
      const res = await fetch(brUrl);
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
        if (subEl) {
          subEl.textContent = `Descargando y compilando motor ${DISPLAY_NAME}…`;
        }
        if (cache) {
          const normalized = new Response(res.clone().body, {
            headers: { "Content-Type": WASM_MIME },
          });
          void cache
            .put(decodedCacheKey, normalized)
            .then(() => pruneOldCache(cache, decodedCacheKey))
            .catch(() => {});
        }
        await init({ module_or_path: res });
        return;
      }
      await res.body?.cancel().catch(() => {});
    } catch {
      if (cache) {
        void cache.delete(decodedCacheKey).catch(() => {});
      }
      // fall through to gzip/raw
    }
  }

  // 3. Gzip fallback (or primary on Tauri desktop): decompress once and cache decoded WASM
  if (typeof DecompressionStream === "function") {
    try {
      const res = await fetch(gzUrl);
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const gzLen = Number(res.headers.get("content-length") || 0);
      if (res.ok && res.body && !contentType.includes("text/html") && !(gzLen > 0 && gzLen < 100_000)) {
        if (subEl) {
          subEl.textContent = tauri
            ? `Preparando motor ${DISPLAY_NAME}…`
            : `Descomprimiendo motor ${DISPLAY_NAME}…`;
        }
        const decompressed = res.body.pipeThrough(new DecompressionStream("gzip"));
        if (cache) {
          const [forWasm, forCache] = decompressed.tee();
          void cache
            .put(decodedCacheKey, new Response(forCache, { headers: { "Content-Type": WASM_MIME } }))
            .then(() => pruneOldCache(cache, decodedCacheKey))
            .catch(() => {});
          await init({ module_or_path: new Response(forWasm, { headers: { "Content-Type": WASM_MIME } }) });
          return;
        }
        await init({ module_or_path: new Response(decompressed, { headers: { "Content-Type": WASM_MIME } }) });
        return;
      }
      await res.body?.cancel().catch(() => {});
    } catch {
      if (cache) {
        void cache.delete(decodedCacheKey).catch(() => {});
      }
      // fall through to raw
    }
  }

  await init({ module_or_path: rawFallback });
}

bootWasm().catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (loadingEl) {
      loadingEl.innerHTML =
        `<strong>MOTOR ${DISPLAY_NAME.toUpperCase()} WASM NO DISPONIBLE</strong>` +
        `<span class="ccr-sub">${msg}</span>`;
    }
    window.parent?.postMessage(
      { type: `${appName}:failed`, error: msg },
      window.location.origin,
    );
  });
