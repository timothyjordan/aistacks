import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { existsSync } from 'node:fs';

/** Env var pointing at an alternate skills root (tests / advanced use). */
export const SKILLS_SOURCE_ENV = 'AISTACKS_SKILLS_SOURCE';
/** Env var pointing at an alternate slash-commands root. */
export const COMMANDS_SOURCE_ENV = 'AISTACKS_COMMANDS_SOURCE';

/**
 * Resolve the bundled skills root shipped alongside this CLI. This module lives
 * at `src/skill/source.ts` in dev and `dist/skill/source.js` once built; both
 * sit two levels under the package root, where `skills/` is bundled (see
 * package.json `files` + scripts/bundle-skills.mjs). Falls back to the repo's
 * top-level `skills/` (dev before a build). An absolute path in
 * `AISTACKS_SKILLS_SOURCE` overrides everything.
 */
export function resolveSkillsRoot(env: Record<string, string | undefined> = process.env): string {
  const override = env[SKILLS_SOURCE_ENV]?.trim();
  if (override) return override;
  const here = dirname(fileURLToPath(import.meta.url));
  const pkgRoot = resolve(here, '..', '..'); // package root (cli/)
  const bundled = resolve(pkgRoot, 'skills');
  if (existsSync(bundled)) return bundled;
  // Dev fallback: the repo's skills/ alongside cli/.
  return resolve(pkgRoot, '..', 'skills');
}

/** Resolve the bundled slash-commands root (mirrors resolveSkillsRoot for commands/). */
export function resolveCommandsRoot(env: Record<string, string | undefined> = process.env): string {
  const override = env[COMMANDS_SOURCE_ENV]?.trim();
  if (override) return override;
  const here = dirname(fileURLToPath(import.meta.url));
  const pkgRoot = resolve(here, '..', '..');
  const bundled = resolve(pkgRoot, 'commands');
  if (existsSync(bundled)) return bundled;
  return resolve(pkgRoot, '..', 'commands');
}
