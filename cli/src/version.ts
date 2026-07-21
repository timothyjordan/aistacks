// CLI identity, read from package.json so the manifest version and `--version`
// always match what shipped. Resolved relative to this module (src/ in dev,
// dist/ once built): both sit one level under the package root.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

function readPkg(): { name: string; version: string } {
  const here = dirname(fileURLToPath(import.meta.url));
  const pkgPath = resolve(here, '..', 'package.json');
  try {
    const raw = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: string; version?: string };
    return { name: raw.name ?? 'aistacks', version: raw.version ?? '0.0.0' };
  } catch {
    return { name: 'aistacks', version: '0.0.0' };
  }
}

const pkg = readPkg();
export const NAME = pkg.name;
export const VERSION = pkg.version;
