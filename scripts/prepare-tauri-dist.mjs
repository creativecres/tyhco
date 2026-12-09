import { execSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execSync('npm run build', { cwd: root, stdio: 'inherit' });

function removeWasmBr(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      removeWasmBr(full);
    } else if (entry.endsWith('.wasm.br')) {
      rmSync(full, { force: true });
    }
  }
}

removeWasmBr(join(root, 'dist', 'apps'));
const releasesDir = join(root, 'dist', 'releases');
if (existsSync(releasesDir)) {
  rmSync(releasesDir, { recursive: true, force: true });
}
