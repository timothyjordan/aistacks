#!/usr/bin/env node
// Copy the repo's `plugin/skills/` tree into `cli/skills/` so the published package
// ships an offline copy of every SKILL.md. Run from the `build` and `prepack`
// scripts. The bundled copy is generated (gitignored), never committed.
import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..'); // cli/
const source = resolve(pkgRoot, '..', 'plugin', 'skills'); // repo plugin/skills/
const dest = resolve(pkgRoot, 'skills'); // cli/skills/

if (!existsSync(source)) {
  console.error(`bundle-skills: source skills dir not found at ${source}`);
  process.exit(1);
}

rmSync(dest, { recursive: true, force: true });
cpSync(source, dest, { recursive: true });
console.log(`bundle-skills: copied ${source} -> ${dest}`);

// Also bundle the slash commands/ tree (a sibling of skills/) so the package
// ships the installable slash commands too.
const cmdSource = resolve(pkgRoot, '..', 'commands');
const cmdDest = resolve(pkgRoot, 'commands');
rmSync(cmdDest, { recursive: true, force: true });
if (existsSync(cmdSource)) {
  cpSync(cmdSource, cmdDest, { recursive: true });
  console.log(`bundle-skills: copied ${cmdSource} -> ${cmdDest}`);
}
