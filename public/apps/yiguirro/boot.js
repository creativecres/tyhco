const BUILD_VER = "20261205-br1";
const CACHE_NAME = "tyhco-wasm-v1";
const DISPLAY_NAME = "Yigüirro";
const APP_ID = "yiguirro";
const WASM_MIME = "application/wasm";
import init from "./app.js?v=20261205-br1";

const loadingEl = document.querySelector("[data-ccr-loading]");
const appName = loadingEl?.getAttribute("data-ccr-app") ?? "wordcraft";
const subEl = loadingEl?.querySelector(".ccr-sub");

async function pruneOldCache(cache, currentUrl) {
  try {
    const keys = await cache.keys();
    const prefix = `${window.location.origin}/apps/${APP_ID}/app_bg.wasm`;
    await Promise.all(
      keys
        .filter((req) => req.url.startsWith(prefix) && req.url !== currentUrl)
        .map((req) => cache.delete(req)),
    );
  } catch {
    // ignore cleanup failures
  }
}

function wrapProgressStream(res, fromCache) {
  const totalBytes = Number(res.headers.get("content-length") || 0);
  let loadedBytes = 0;
  let lastUpdate = 0;

  if (subEl && fromCache) {
    subEl.textContent = `Cargando motor ${DISPLAY_NAME} desde caché local…`;
  }

  const progressStream = new TransformStream({
    transform(chunk, controller) {
      loadedBytes += chunk.byteLength;
      if (!fromCache && subEl) {
        const now = performance.now();
        if (now - lastUpdate >= 140) {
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

function streamDecompressResponse(res, fromCache) {
  const decompressedStream = res.body.pipeThrough(new DecompressionStream("gzip"));
  return wrapProgressStream(
    new Response(decompressedStream, { headers: { "Content-Type": WASM_MIME } }),
    fromCache,
  );
}

async function resolveBrotliWasm(cache) {
  // Served with Content-Encoding: br, so res.body is already the decoded
  // wasm stream handled natively by the network stack.
  const brUrl = new URL(`./app_bg.wasm.br?v=${BUILD_VER}`, import.meta.url);
  if (cache) {
    try {
      const cached = await cache.match(brUrl.href);
      const cachedType = (cached?.headers.get("content-type") || "").toLowerCase();
      if (cached && cached.ok && cached.body && cachedType.includes("wasm")) {
        return wrapProgressStream(cached, true);
      }
    } catch {}
  }

  const res = await fetch(brUrl);
  const encoding = (res.headers.get("content-encoding") || "").toLowerCase();
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || !res.body || !encoding.includes("br") || contentType.includes("text/html")) {
    await res.body?.cancel().catch(() => {});
    return null;
  }

  if (cache) {
    const normalized = new Response(res.clone().body, {
      headers: { "Content-Type": WASM_MIME },
    });
    void cache
      .put(brUrl.href, normalized)
      .then(() => pruneOldCache(cache, brUrl.href))
      .catch(() => {});
  }

  return wrapProgressStream(res, false);
}

async function resolveWasmInput() {
  const gzUrl = new URL(`./app_bg.wasm.gzbin?v=${BUILD_VER}`, import.meta.url);
  const rawFallback = new URL(`./app_bg.wasm?v=${BUILD_VER}`, import.meta.url);

  let cache = null;
  if ("caches" in self) {
    try {
      cache = await caches.open(CACHE_NAME);
    } catch {
      cache = null;
    }
  }

  try {
    const br = await resolveBrotliWasm(cache);
    if (br) {
      return br;
    }
  } catch {
    // fall through to the gzip path
  }

  if (typeof DecompressionStream !== "function") {
    return rawFallback;
  }

  if (cache) {
    try {
      const cached = await cache.match(gzUrl.href);
      const cachedType = (cached?.headers.get("content-type") || "").toLowerCase();
      if (cached && cached.ok && cached.body && !cachedType.includes("text/html")) {
        return streamDecompressResponse(cached, true);
      }
    } catch {
      cache = null;
    }
  }

  try {
    const res = await fetch(gzUrl);
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (!res.ok || !res.body || contentType.includes("text/html")) {
      await res.body?.cancel().catch(() => {});
      return rawFallback;
    }

    if (cache) {
      const forCache = res.clone();
      void cache
        .put(gzUrl.href, forCache)
        .then(() => pruneOldCache(cache, gzUrl.href))
        .catch(() => {});
    }

    return streamDecompressResponse(res, false);
  } catch {
    return rawFallback;
  }
}

resolveWasmInput()
  .then((wasmInput) => init({ module_or_path: wasmInput }))
  .catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    if (loadingEl) {
      loadingEl.innerHTML =
        "<strong>MOTOR YIGÜIRRO WASM NO DISPONIBLE</strong>" +
        `<span class="ccr-sub">${msg}</span>`;
    }
    window.parent?.postMessage(
      { type: `${appName}:failed`, error: msg },
      window.location.origin,
    );
  });
