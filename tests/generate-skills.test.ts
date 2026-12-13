/**
 * Unit tests for scripts/generate-skills.ts hardening (AUD-009):
 * - CRLF + LF + BOM frontmatter parsing
 * - fail-fast validation on missing/malformed frontmatter & use-cases.json
 * - staged generation + atomic swap so failures never wipe existing skills/
 * - duplicate skill slug rejection and clean Apache-2.0 skills/LICENSE emission
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseFrontmatter,
  validateProviderFrontmatter,
  parseUseCases,
  generateSkills,
} from '../scripts/generate-skills.ts';

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'aistacks-gen-skills-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('parseFrontmatter', () => {
  it('parses standard LF frontmatter', () => {
    const raw = '---\ntitle: "Test Cloud"\nprimitives:\n  model: ga\n---\n\nBody';
    expect(parseFrontmatter(raw, 'test.mdx')).toEqual({
      title: 'Test Cloud',
      primitives: { model: 'ga' },
    });
  });

  it('parses CRLF frontmatter and UTF-8 BOM', () => {
    const raw = '\uFEFF---\r\ntitle: "CRLF Cloud"\r\nprimitives:\r\n  runtime: partial\r\n---\r\n\r\nBody';
    expect(parseFrontmatter(raw, 'crlf.mdx')).toEqual({
      title: 'CRLF Cloud',
      primitives: { runtime: 'partial' },
    });
  });

  it('parses frontmatter when closing delimiter is at EOF', () => {
    const raw = '---\r\ntitle: "EOF Cloud"\r\n---';
    expect(parseFrontmatter(raw, 'eof.mdx')).toEqual({ title: 'EOF Cloud' });
  });

  it('fails fast when frontmatter is missing or malformed', () => {
    expect(() => parseFrontmatter('# No frontmatter here', 'bad.mdx')).toThrow(
      /Missing or malformed YAML frontmatter/,
    );
    expect(() => parseFrontmatter('---\n- just\n- a\n- list\n---\n', 'list.mdx')).toThrow(
      /expected a YAML mapping/,
    );
    expect(() => parseFrontmatter('---\ntitle: [unterminated\n---\n', 'broken.mdx')).toThrow(
      /Invalid YAML frontmatter/,
    );
  });
});

describe('validateProviderFrontmatter', () => {
  it('rejects missing title, missing primitives, unknown keys, and invalid maturities', () => {
    expect(() =>
      validateProviderFrontmatter({ primitives: { model: 'ga' } }, 'a.mdx', 'platforms', 'a', 'platform'),
    ).toThrow(/title/);

    expect(() =>
      validateProviderFrontmatter({ title: 'A' }, 'a.mdx', 'platforms', 'a', 'platform'),
    ).toThrow(/primitives/);

    expect(() =>
      validateProviderFrontmatter(
        { title: 'A', primitives: { bogus: 'ga' } },
        'a.mdx',
        'platforms',
        'a',
        'platform',
      ),
    ).toThrow(/Unknown primitive key "bogus"/);

    expect(() =>
      validateProviderFrontmatter(
        { title: 'A', primitives: { model: 'strong' } },
        'a.mdx',
        'platforms',
        'a',
        'platform',
      ),
    ).toThrow(/Invalid maturity "strong"/);
  });
});

describe('parseUseCases', () => {
  const validCase = {
    skillName: 'coding-agent',
    title: 'Coding agent',
    pageSlug: 'coding-agent',
    anchor: 'Sandbox',
    trigger: 'building a coding agent',
    singleProvider: 'Provider A',
    multiVendor: 'Provider A + B',
    why: 'Isolation matters.',
  };

  it('accepts valid use-cases JSON', () => {
    expect(parseUseCases(JSON.stringify([validCase]), 'use-cases.json')).toEqual([validCase]);
  });

  it('rejects invalid JSON, empty arrays, missing fields, and duplicate skillName', () => {
    expect(() => parseUseCases('{not json', 'use-cases.json')).toThrow(/Invalid JSON/);
    expect(() => parseUseCases('[]', 'use-cases.json')).toThrow(/non-empty JSON array/);
    expect(() => parseUseCases(JSON.stringify([{ ...validCase, trigger: '' }]), 'use-cases.json')).toThrow(
      /trigger/,
    );
    expect(() =>
      parseUseCases(JSON.stringify([validCase, validCase]), 'use-cases.json'),
    ).toThrow(/Duplicate skillName/);
  });
});

describe('generateSkills staging and atomic swap', () => {
  it('preserves existing skills/ intact when generation fails on invalid input', () => {
    withTempDir((root) => {
      const platformsDir = join(root, 'src', 'content', 'docs', 'platforms');
      const primDir = join(root, 'src', 'content', 'docs', 'primitive-providers');
      const existingSkill = join(root, 'skills', 'existing', 'SKILL.md');
      mkdirSync(platformsDir, { recursive: true });
      mkdirSync(primDir, { recursive: true });
      mkdirSync(join(root, 'data'), { recursive: true });
      mkdirSync(dirnameOf(existingSkill), { recursive: true });

      writeFileSync(existingSkill, 'SENTINEL CONTENT\n', 'utf8');
      // Malformed platform file (missing frontmatter)
      writeFileSync(join(platformsDir, 'broken.mdx'), '# Broken page\n', 'utf8');
      writeFileSync(
        join(primDir, 'tool.mdx'),
        '---\ntitle: Tool\nprimitives:\n  tools: ga\n---\n',
        'utf8',
      );
      writeFileSync(join(root, 'data', 'use-cases.json'), '[]', 'utf8');

      expect(() => generateSkills({ root })).toThrow(/Missing or malformed YAML frontmatter/);
      // Existing skills directory MUST NOT have been wiped.
      expect(existsSync(existingSkill)).toBe(true);
      expect(readFileSync(existingSkill, 'utf8')).toBe('SENTINEL CONTENT\n');
      // No stray staging or backup directories left behind.
      expect(readdirSync(root).sort()).toEqual(['data', 'skills', 'src']);
    });
  });

  it('stages output, copies authored skills, emits skills/LICENSE and root manifests, swaps atomically, and removes stale skills', () => {
    withTempDir((root) => {
      const platformsDir = join(root, 'src', 'content', 'docs', 'platforms');
      const primDir = join(root, 'src', 'content', 'docs', 'primitive-providers');
      const staleSkill = join(root, 'skills', 'removed-cloud', 'SKILL.md');
      const authoredSkill = join(root, 'static-skills', 'define-agent-stack', 'SKILL.md');

      mkdirSync(platformsDir, { recursive: true });
      mkdirSync(primDir, { recursive: true });
      mkdirSync(join(root, 'data'), { recursive: true });
      mkdirSync(dirnameOf(staleSkill), { recursive: true });
      mkdirSync(dirnameOf(authoredSkill), { recursive: true });

      writeFileSync(staleSkill, 'OLD\n', 'utf8');
      writeFileSync(authoredSkill, '---\nname: define-agent-stack\n---\nAuthored\n', 'utf8');
      // Use CRLF in fixture to verify end-to-end CRLF handling too.
      writeFileSync(
        join(platformsDir, 'acme.mdx'),
        '---\r\ntitle: "Acme: Cloud"\r\nprimitives:\r\n  model: ga\r\n---\r\nBody\r\n',
        'utf8',
      );
      writeFileSync(
        join(primDir, 'spec.mdx'),
        '---\ntitle: Spec\nprimitives:\n  sandbox: ga\n---\nBody\n',
        'utf8',
      );
      writeFileSync(
        join(root, 'data', 'use-cases.json'),
        JSON.stringify([
          {
            skillName: 'sample-agent',
            title: 'Sample agent',
            pageSlug: 'sample',
            anchor: 'Model',
            trigger: 'building a sample agent',
            singleProvider: 'Acme',
            multiVendor: 'Acme + Spec',
            why: 'Testing.',
          },
        ]),
        'utf8',
      );

      const res = generateSkills({ root });
      expect(res.generatedCount).toBe(7); // 1 provider + 5 composition + 1 application
      expect(res.staticCount).toBe(1);
      expect(existsSync(staleSkill)).toBe(false);
      expect(existsSync(join(root, 'skills', 'build-on-acme', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(root, 'skills', 'define-agent-stack', 'SKILL.md'))).toBe(true);

      const skillsLicense = readFileSync(join(root, 'skills', 'LICENSE'), 'utf8');
      expect(skillsLicense).toContain('Apache License');
      expect(skillsLicense).toContain('Copyright 2026 Timothy Jordan and the AI Stacks contributors.');
      expect(skillsLicense).not.toMatch(/CC-BY-SA|ODbL/i);

      const rootPlugin = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'));
      const claudePlugin = JSON.parse(readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
      const marketplace = JSON.parse(
        readFileSync(join(root, '.claude-plugin', 'marketplace.json'), 'utf8'),
      );
      expect(rootPlugin.name).toBe('aistacks');
      expect(rootPlugin.description).toContain('8 scoped agent skills');
      expect(claudePlugin.name).toBe('aistacks');
      expect(claudePlugin.description).toContain('8 scoped agent skills');
      expect(marketplace.plugins[0]).toMatchObject({ name: 'aistacks', source: './' });
      expect(marketplace.plugins[0].description).toContain('8 agent skills');

      // No leftover staging or backup dirs.
      expect(readdirSync(root).filter((n) => n.startsWith('.skills-'))).toEqual([]);
    });
  });

  it('throws and preserves existing skills/ when a static skill duplicates a generated skill slug', () => {
    withTempDir((root) => {
      const platformsDir = join(root, 'src', 'content', 'docs', 'platforms');
      const primDir = join(root, 'src', 'content', 'docs', 'primitive-providers');
      const existingSkill = join(root, 'skills', 'sentinel', 'SKILL.md');
      const collidingStatic = join(root, 'static-skills', 'build-on-acme', 'SKILL.md');

      mkdirSync(platformsDir, { recursive: true });
      mkdirSync(primDir, { recursive: true });
      mkdirSync(join(root, 'data'), { recursive: true });
      mkdirSync(dirnameOf(existingSkill), { recursive: true });
      mkdirSync(dirnameOf(collidingStatic), { recursive: true });

      writeFileSync(existingSkill, 'SENTINEL\n', 'utf8');
      writeFileSync(collidingStatic, '---\nname: build-on-acme\n---\nDuplicate\n', 'utf8');
      writeFileSync(
        join(platformsDir, 'acme.mdx'),
        '---\ntitle: "Acme: Cloud"\nprimitives:\n  model: ga\n---\nBody\n',
        'utf8',
      );
      writeFileSync(
        join(primDir, 'spec.mdx'),
        '---\ntitle: Spec\nprimitives:\n  sandbox: ga\n---\nBody\n',
        'utf8',
      );
      writeFileSync(
        join(root, 'data', 'use-cases.json'),
        JSON.stringify([
          {
            skillName: 'sample-agent',
            title: 'Sample agent',
            pageSlug: 'sample',
            anchor: 'Model',
            trigger: 'building a sample agent',
            singleProvider: 'Acme',
            multiVendor: 'Acme + Spec',
            why: 'Testing.',
          },
        ]),
        'utf8',
      );

      expect(() => generateSkills({ root })).toThrow(/duplicate skill name.*build-on-acme/i);
      expect(readFileSync(existingSkill, 'utf8')).toBe('SENTINEL\n');
      expect(readdirSync(root).filter((n) => n.startsWith('.skills-'))).toEqual([]);
    });
  });

  it('supports a custom skillsDir outside root/skills', () => {
    withTempDir((root) => {
      const platformsDir = join(root, 'src', 'content', 'docs', 'platforms');
      const primDir = join(root, 'src', 'content', 'docs', 'primitive-providers');
      const customSkillsDir = join(root, 'out', 'skills');

      mkdirSync(platformsDir, { recursive: true });
      mkdirSync(primDir, { recursive: true });
      mkdirSync(join(root, 'data'), { recursive: true });

      writeFileSync(
        join(platformsDir, 'acme.mdx'),
        '---\ntitle: "Acme: Cloud"\nprimitives:\n  model: ga\n---\nBody\n',
        'utf8',
      );
      writeFileSync(
        join(primDir, 'spec.mdx'),
        '---\ntitle: Spec\nprimitives:\n  sandbox: ga\n---\nBody\n',
        'utf8',
      );
      writeFileSync(
        join(root, 'data', 'use-cases.json'),
        JSON.stringify([
          {
            skillName: 'sample-agent',
            title: 'Sample agent',
            pageSlug: 'sample',
            anchor: 'Model',
            trigger: 'building a sample agent',
            singleProvider: 'Acme',
            multiVendor: 'Acme + Spec',
            why: 'Testing.',
          },
        ]),
        'utf8',
      );

      generateSkills({ root, skillsDir: customSkillsDir });
      expect(existsSync(join(customSkillsDir, 'build-on-acme', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(customSkillsDir, 'LICENSE'))).toBe(true);
      expect(readdirSync(join(root, 'out')).filter((n) => n.startsWith('.skills-'))).toEqual([]);
    });
  });
});

function dirnameOf(p: string): string {
  return p.slice(0, p.lastIndexOf('/'));
}
