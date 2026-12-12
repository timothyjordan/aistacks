/**
 * Unit tests for scripts/generate-skills.ts hardening (AUD-009):
 * - CRLF + LF + BOM frontmatter parsing
 * - fail-fast validation on missing/malformed frontmatter & use-cases.json
 * - staged generation + atomic swap so failures never wipe existing plugin/skills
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
  it('preserves existing plugin/skills intact when generation fails on invalid input', () => {
    withTempDir((root) => {
      const platformsDir = join(root, 'src', 'content', 'docs', 'platforms');
      const primDir = join(root, 'src', 'content', 'docs', 'primitive-providers');
      const existingSkill = join(root, 'plugin', 'skills', 'providers', 'existing', 'SKILL.md');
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
      expect(readdirSync(join(root, 'plugin'))).toEqual(['skills']);
    });
  });

  it('stages output, copies authored skills, swaps atomically, and removes stale skills', () => {
    withTempDir((root) => {
      const platformsDir = join(root, 'src', 'content', 'docs', 'platforms');
      const primDir = join(root, 'src', 'content', 'docs', 'primitive-providers');
      const staleSkill = join(root, 'plugin', 'skills', 'providers', 'removed-cloud', 'SKILL.md');
      const authoredSkill = join(root, 'static-skills', 'composition', 'define-agent-stack', 'SKILL.md');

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
      expect(existsSync(join(root, 'plugin', 'skills', 'providers', 'build-on-acme', 'SKILL.md'))).toBe(true);
      expect(
        existsSync(join(root, 'plugin', 'skills', 'composition', 'define-agent-stack', 'SKILL.md')),
      ).toBe(true);
      // No leftover staging or backup dirs.
      expect(readdirSync(join(root, 'plugin')).sort()).toEqual(['.claude-plugin', 'skills']);
    });
  });
});

function dirnameOf(p: string): string {
  return p.slice(0, p.lastIndexOf('/'));
}
