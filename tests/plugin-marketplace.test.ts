/**
 * Structural regression test for the flattened skills layout and plugin manifests.
 *
 * Oracle is the alignment spec: all skills live directly under skills/<name>/SKILL.md
 * with a clean Apache-2.0 skills/LICENSE, root plugin.json, root .claude-plugin/plugin.json,
 * and root .claude-plugin/marketplace.json pointing at "./", with no legacy plugin/
 * or commands/ directories.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertUniqueSkillNames, buildSkillsLicenseText } from '../scripts/generate-skills.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

describe('flattened skills layout and plugin manifests', () => {
  it('writes root plugin.json, .claude-plugin/plugin.json, and .claude-plugin/marketplace.json', () => {
    expect(existsSync(join(ROOT, 'plugin.json'))).toBe(true);
    expect(existsSync(join(ROOT, '.claude-plugin', 'plugin.json'))).toBe(true);
    expect(existsSync(join(ROOT, '.claude-plugin', 'marketplace.json'))).toBe(true);

    const rootPlugin = readJson('plugin.json');
    const claudePlugin = readJson('.claude-plugin/plugin.json');
    const mp = readJson('.claude-plugin/marketplace.json');

    expect(rootPlugin.name).toBe('aistacks');
    expect(claudePlugin.name).toBe('aistacks');
    expect(mp.plugins).toHaveLength(1);
    expect(mp.plugins[0]).toMatchObject({ name: 'aistacks', source: './' });
  });

  it('discovers all 27 skills directly under skills/<name>/SKILL.md with no family nesting', () => {
    const skillsRoot = join(ROOT, 'skills');
    const entries = readdirSync(skillsRoot, { withFileTypes: true });
    const skillDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    expect(skillDirs.length).toBeGreaterThanOrEqual(27);
    for (const name of skillDirs) {
      expect(existsSync(join(skillsRoot, name, 'SKILL.md'))).toBe(true);
    }
    expect(skillDirs).toContain('define-agent-stack');
    const advertised = Number(
      /(\d+) agent skills/.exec(readJson('.claude-plugin/marketplace.json').plugins[0].description)?.[1],
    );
    expect(skillDirs.length).toBe(advertised);
  });

  it('ships a clean Apache-2.0-only skills/LICENSE without CC-BY-SA or ODbL footers', () => {
    const text = readFileSync(join(ROOT, 'skills', 'LICENSE'), 'utf8');
    expect(text).toContain('Apache License');
    expect(text).toContain('Version 2.0, January 2004');
    expect(text).toContain('Copyright 2026 Timothy Jordan and the AI Stacks contributors.');
    expect(text).not.toMatch(/CC-BY-SA|ODbL/i);
  });

  it('leaves no legacy plugin/ or commands/ directories', () => {
    expect(existsSync(join(ROOT, 'plugin'))).toBe(false);
    expect(existsSync(join(ROOT, 'commands'))).toBe(false);
  });

  it('throws on duplicate skill slugs across generated and static skills (Review Focus 1)', () => {
    expect(() => assertUniqueSkillNames(['build-on-aws', 'define-agent-stack', 'build-on-aws'])).toThrow(
      /duplicate skill name.*build-on-aws/i,
    );
  });

  it('strips the repo-wide multi-license footer when building skills/LICENSE', () => {
    const rootLicense = readFileSync(join(ROOT, 'LICENSE'), 'utf8');
    const clean = buildSkillsLicenseText(rootLicense);
    expect(clean).toContain('Apache License');
    expect(clean).toContain('Copyright 2026 Timothy Jordan and the AI Stacks contributors.');
    expect(clean).not.toMatch(/CC-BY-SA|ODbL/i);
  });
});
