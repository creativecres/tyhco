import { execSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.argv.includes('--skip-build')) {
  execSync('npm run build', { cwd: root, stdio: 'inherit' });
}

const webDist = join(root, 'dist');
const tauriDist = join(root, 'dist-tauri');

if (existsSync(tauriDist)) {
  rmSync(tauriDist, { recursive: true, force: true });
}

// Mirror dist/ -> dist-tauri/ excluding .wasm.br (only needed for HTTP Content-Encoding)
// and releases/ (avoid embedding installers inside themselves), while keeping dist/ 100% intact for web deploys.
cpSync(webDist, tauriDist, {
  recursive: true,
  filter(src) {
    const rel = relative(webDist, src).replace(/\\/g, '/');
    if (rel === 'releases' || rel.startsWith('releases/')) {
      return false;
    }
    if (rel.endsWith('.wasm.br')) {
      return false;
    }
    return true;
  },
});

console.log('[prepare-tauri-dist] Prepared dist-tauri/ without modifying dist/ (.wasm.br preserved).');
