#!/usr/bin/env node
// Copy the repo's `plugin/skills/` and `commands/` trees into `cli/skills/` and
// `cli/commands/` so the published package ships an offline copy of every
// SKILL.md and slash command. Run from the `build`, `pretest`, and `prepack`
// scripts. The bundled copies are generated (gitignored), never committed.
import { cpSync, existsSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, '..'); // cli/
const source = resolve(pkgRoot, '..', 'plugin', 'skills'); // repo plugin/skills/
const dest = resolve(pkgRoot, 'skills'); // cli/skills/
const cmdSource = resolve(pkgRoot, '..', 'commands'); // repo commands/
const cmdDest = resolve(pkgRoot, 'commands'); // cli/commands/

// Fail fast before modifying any destination directory if a required source is missing.
if (!existsSync(source)) {
  console.error(`bundle-skills: source skills dir not found at ${source}`);
  process.exit(1);
}
if (!existsSync(cmdSource)) {
  console.error(`bundle-skills: source commands dir not found at ${cmdSource}`);
  process.exit(1);
}

/**
 * Copy `src` into a sibling staging dir and swap it into `target` so a copy
 * failure never leaves `target` half-written or deleted.
 */
function replaceDirViaStaging(src, target) {
  const parent = dirname(target);
  const staging = mkdtempSync(join(parent, `.bundle-${basename(target)}-staging-`));
  const hadTarget = existsSync(target);
  const backup = join(parent, `.bundle-${basename(target)}-backup-${process.pid}-${Date.now()}`);

  try {
    cpSync(src, staging, { recursive: true });
    if (hadTarget) {
      renameSync(target, backup);
    }
    try {
      renameSync(staging, target);
    } catch (err) {
      if (hadTarget && existsSync(backup) && !existsSync(target)) {
        try {
          renameSync(backup, target);
        } catch {
          // Best-effort restore; rethrow the swap error.
        }
      }
      throw err;
    }
    if (hadTarget) {
      rmSync(backup, { recursive: true, force: true });
    }
  } finally {
    if (existsSync(staging)) {
      rmSync(staging, { recursive: true, force: true });
    }
  }
}

replaceDirViaStaging(source, dest);
console.log(`bundle-skills: copied ${source} -> ${dest}`);

replaceDirViaStaging(cmdSource, cmdDest);
console.log(`bundle-skills: copied ${cmdSource} -> ${cmdDest}`);
