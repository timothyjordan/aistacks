/**
 * Structural regression test for the Claude Code plugin marketplace layout.
 *
 * Oracle is the plugin-marketplace spec, NOT generate-skills.ts: for the sparse
 * `git-subdir` source to fetch only the plugin (not the whole Astro monorepo),
 * (a) the marketplace manifest must stay at the repo-root .claude-plugin/ so
 * `/plugin marketplace add timothyjordan/aistacks` resolves it, (b) the plugin
 * `source` must be a git-subdir object pointing at the `plugin/` subdir, and
 * (c) that subdir must be a self-contained plugin (its own .claude-plugin/
 * plugin.json plus skills/). This guards against regressing the relocation
 * (e.g. reverting `source` to "./" or moving skills back to the repo root).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

describe('plugin marketplace layout (git-subdir)', () => {
  it('keeps the marketplace manifest at the repo root .claude-plugin/', () => {
    expect(existsSync(join(ROOT, '.claude-plugin', 'marketplace.json'))).toBe(true);
  });

  it('exposes exactly one plugin sourced via a sparse git-subdir at plugin/', () => {
    const mp = readJson('.claude-plugin/marketplace.json');
    expect(Array.isArray(mp.plugins)).toBe(true);
    expect(mp.plugins).toHaveLength(1);
    const { source } = mp.plugins[0];
    // Must be the object form, not the old relative "./" string that dragged the
    // whole repo.
    expect(typeof source).toBe('object');
    expect(source).toMatchObject({
      source: 'git-subdir',
      url: 'timothyjordan/aistacks',
      path: 'plugin',
    });
  });

  it('makes plugin/ a self-contained plugin (its own plugin.json)', () => {
    expect(existsSync(join(ROOT, 'plugin', '.claude-plugin', 'plugin.json'))).toBe(true);
    const plugin = readJson('plugin/.claude-plugin/plugin.json');
    expect(plugin.name).toBe('aistacks-skills');
    // The marketplace entry and the plugin manifest must agree on the name.
    expect(readJson('.claude-plugin/marketplace.json').plugins[0].name).toBe(plugin.name);
  });

  it('discovers every skill under plugin/skills/<family>/<name>/SKILL.md', () => {
    const skillsRoot = join(ROOT, 'plugin', 'skills');
    expect(existsSync(skillsRoot)).toBe(true);
    const skillDirs = readdirSync(skillsRoot, { withFileTypes: true })
      .filter((f) => f.isDirectory())
      .flatMap((family) =>
        readdirSync(join(skillsRoot, family.name), { withFileTypes: true })
          .filter((s) => s.isDirectory())
          .map((s) => join(skillsRoot, family.name, s.name, 'SKILL.md')),
      );
    expect(skillDirs.length).toBeGreaterThan(0);
    for (const f of skillDirs) expect(existsSync(f)).toBe(true);
    // The marketplace description advertises the skill count; keep it honest.
    const advertised = Number(
      /(\d+) agent skills/.exec(readJson('.claude-plugin/marketplace.json').plugins[0].description)?.[1],
    );
    expect(skillDirs.length).toBe(advertised);
  });

  it('leaves no stale plugin content at the repo root', () => {
    expect(existsSync(join(ROOT, 'skills'))).toBe(false);
    expect(existsSync(join(ROOT, '.claude-plugin', 'plugin.json'))).toBe(false);
  });
});
