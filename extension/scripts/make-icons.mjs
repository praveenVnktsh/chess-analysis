// Regenerate icons/icon{16,32,48,128}.png from icons/icon.svg (needs `rsvg-convert`, e.g. `brew install librsvg`).
// Run from extension/: node scripts/make-icons.mjs
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'icons');
for (const size of [16, 32, 48, 128]) {
  const out = path.join(dir, `icon${size}.png`);
  execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', out, path.join(dir, 'icon.svg')]);
  console.log('wrote', out);
}
