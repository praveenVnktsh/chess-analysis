// Lets Node scripts import the app's TypeScript sources directly (src/**).
//
// Node (>= 23.6 / 22.18) strips TypeScript types natively, but the app is written for a
// bundler: imports have no extension ('../openings'), point at directories ('./index'),
// and import JSON without `with { type: 'json' }`. These synchronous module hooks resolve
// such specifiers the way Vite does, so the CLI uses exactly the same code as the browser.
//
// Usage: import './ts-hooks.mjs' BEFORE dynamically importing any src/*.ts module.

import { registerHooks } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const isFile = (p) => existsSync(p) && statSync(p).isFile();

registerHooks({
  resolve(specifier, context, nextResolve) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (relative && context.parentURL?.startsWith('file:') && context.parentURL.endsWith('.ts')) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      const candidates = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')];
      const hit = candidates.find(isFile);
      if (hit) {
        const url = pathToFileURL(hit).href;
        if (hit.endsWith('.json')) return { url, format: 'json-as-esm', shortCircuit: true };
        return { url, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (context.format === 'json-as-esm') {
      const text = readFileSync(fileURLToPath(url), 'utf8');
      return { format: 'module', source: `export default ${text};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
