import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseArg = process.argv.find((a) => a.startsWith("--url="));
const BASE_URL = (baseArg ? baseArg.slice("--url=".length) : "https://tyhco.creativecr.es").replace(/\/+$/, "");

const APPS = ["yiguirro", "hormiga", "tucan"];

function readLocalVersion(relPath, regex) {
  const txt = fs.readFileSync(path.join(root, relPath), "utf8");
  const match = txt.match(regex);
  return match ? match[1] : null;
}

const expectedWasmVer = readLocalVersion("src/lib/wasmPrefetch.ts", /WASM_BUILD_VER\s*=\s*"([^"]+)"/);
const expectedSwVer = readLocalVersion("public/sw.js", /SHELL_VER\s*=\s*"([^"]+)"/);

let passed = 0;
let failed = 0;

function ok(label, detail = "") {
  passed++;
  console.log(`  [PASS] ${label}${detail ? ` (${detail})` : ""}`);
}

function fail(label, detail = "") {
  failed++;
  console.error(`  [FAIL] ${label}${detail ? ` — ${detail}` : ""}`);
}

async function check(label, fn) {
  try {
    await fn();
  } catch (err) {
    fail(label, err instanceof Error ? err.message : String(err));
  }
}

console.log(`\nVerifying Tyhco production at ${BASE_URL}...\n`);

// 1. Root index.html
await check("Root /", async () => {
  const res = await fetch(`${BASE_URL}/`);
  const html = await res.text();
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  if (!html.includes("Tyhco")) throw new Error("Missing 'Tyhco' in HTML");
  ok("Root /", `HTTP 200, ${(html.length / 1024).toFixed(1)} KB`);
});

// 2. Service Worker
await check("Service Worker /sw.js", async () => {
  const res = await fetch(`${BASE_URL}/sw.js`);
  const txt = await res.text();
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const cc = res.headers.get("cache-control") || "";
  if (!cc.includes("must-revalidate")) throw new Error(`Unexpected Cache-Control: ${cc}`);
  if (expectedSwVer && !txt.includes(expectedSwVer)) {
    throw new Error(`Expected SHELL_VER=${expectedSwVer} not found in live /sw.js`);
  }
  ok("Service Worker /sw.js", `SHELL_VER=${expectedSwVer}, ${cc}`);
});

// 3. Touch Bridge & Office Shortcuts Guard
await check("Touch Bridge /apps/touch-bridge.js", async () => {
  const res = await fetch(`${BASE_URL}/apps/touch-bridge.js`);
  const txt = await res.text();
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  if (!txt.includes("dispatchSynthPointer")) throw new Error("Missing PointerEvent touch fix");
  if (!txt.includes("GUARDED_MOD_KEYS")) throw new Error("Missing Office shortcut guard");
  ok("Touch Bridge /apps/touch-bridge.js", "PointerEvent + Office shortcuts present");
});

// 4. WASM Apps (boot.js, .wasm.br, .wasm.gzbin, 404 guard)
for (const app of APPS) {
  await check(`${app} boot.js`, async () => {
    const res = await fetch(`${BASE_URL}/apps/${app}/boot.js`);
    const txt = await res.text();
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    if (expectedWasmVer && !txt.includes(expectedWasmVer)) {
      throw new Error(`Expected BUILD_VER=${expectedWasmVer} not found in live ${app}/boot.js`);
    }
    ok(`${app} boot.js`, `BUILD_VER=${expectedWasmVer}`);
  });

  await check(`${app} app_bg.wasm.br`, async () => {
    const q = expectedWasmVer ? `?v=${expectedWasmVer}` : "";
    const res = await fetch(`${BASE_URL}/apps/${app}/app_bg.wasm.br${q}`, {
      method: "HEAD",
      headers: { "Accept-Encoding": "br, gzip" },
    });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const enc = (res.headers.get("content-encoding") || "").toLowerCase();
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const len = Number(res.headers.get("content-length") || 0);
    if (!enc.includes("br")) throw new Error(`Missing Content-Encoding: br (got '${enc}')`);
    if (!ct.includes("application/wasm")) throw new Error(`Wrong Content-Type: '${ct}'`);
    if (len < 1_000_000) throw new Error(`Suspiciously small .wasm.br: ${len} bytes`);
    ok(`${app} app_bg.wasm.br`, `${(len / 1048576).toFixed(2)} MB, br, application/wasm`);
  });

  await check(`${app} app_bg.wasm.gzbin`, async () => {
    const q = expectedWasmVer ? `?v=${expectedWasmVer}` : "";
    const res = await fetch(`${BASE_URL}/apps/${app}/app_bg.wasm.gzbin${q}`, { method: "HEAD" });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const len = Number(res.headers.get("content-length") || 0);
    if (len < 1_000_000) throw new Error(`Suspiciously small .wasm.gzbin: ${len} bytes`);
    ok(`${app} app_bg.wasm.gzbin`, `${(len / 1048576).toFixed(2)} MB`);
  });
}

// 5. Missing file under /apps/ must return 404 (never index.html with 200)
await check("404 guard on /apps/yiguirro/__nonexistent__.wasm.br", async () => {
  const res = await fetch(`${BASE_URL}/apps/yiguirro/__nonexistent__.wasm.br`, { method: "HEAD" });
  if (res.status !== 404) throw new Error(`Expected HTTP 404, got HTTP ${res.status}`);
  ok("404 guard on /apps/*", "HTTP 404");
});

// 6. downloads.json & all 7 Windows installers
await check("downloads.json & Windows installers", async () => {
  const res = await fetch(`${BASE_URL}/downloads.json`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const pkgs = Array.isArray(data.packages) ? data.packages : [];
  if (pkgs.length < 7) throw new Error(`Expected >= 7 packages, got ${pkgs.length}`);
  ok("downloads.json", `${pkgs.length} packages`);

  for (const pkg of pkgs) {
    await check(`Installer ${pkg.filename}`, async () => {
      const probe = await fetch(pkg.href, {
        method: "GET",
        headers: { Range: "bytes=0-0" },
      });
      await probe.body?.cancel().catch(() => {});
      if (probe.status !== 206 && probe.status !== 200) {
        throw new Error(`HTTP ${probe.status} at ${pkg.href}`);
      }
      const cr = probe.headers.get("content-range") || "";
      const match = cr.match(/\/(\d+)$/);
      const len = match ? Number(match[1]) : Number(probe.headers.get("content-length") || 0);
      if (len < 50_000_000) throw new Error(`Unexpected size: ${len} bytes (status ${probe.status}, range '${cr}')`);
      ok(`Installer ${pkg.filename}`, `${(len / 1048576).toFixed(2)} MB (HTTP ${probe.status})`);
    });
  }
});

// 7. Legacy 301 redirect nido.creativecr.es -> tyhco.creativecr.es
if (BASE_URL === "https://tyhco.creativecr.es") {
  await check("301 redirect nido.creativecr.es -> tyhco.creativecr.es", async () => {
    const res = await fetch("https://nido.creativecr.es/", { redirect: "manual" });
    const loc = res.headers.get("location") || "";
    if (res.status !== 301 || !loc.startsWith("https://tyhco.creativecr.es")) {
      throw new Error(`Expected 301 -> https://tyhco.creativecr.es, got ${res.status} -> ${loc}`);
    }
    ok("301 redirect nido.creativecr.es", `301 -> ${loc}`);
  });
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.\n`);
process.exit(failed > 0 ? 1 : 0);
