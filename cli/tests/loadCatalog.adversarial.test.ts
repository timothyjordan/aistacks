import { describe, it, expect } from 'vitest';
import { loadCatalog } from '../src/skill/catalog.ts';
import type { SkillFs, EntryKind } from '../src/skill/fsFacade.ts';

/**
 * Build an in-memory SkillFs backed by a Map of path -> content.
 *
 * Directories are represented implicitly by the set of file paths: a path `d`
 * is a directory if any stored file path begins with `d + '/'`. Files are the
 * keys of the map. This is enough to satisfy the methods loadCatalog needs
 * (listDir, readText, exists, lstatKind) while still implementing the whole
 * SkillFs facade.
 */
function makeFs(files: Record<string, string>): SkillFs {
  const map = new Map<string, string>(Object.entries(files));

  const norm = (p: string) => p.replace(/\/+$/, '');

  const isFile = (p: string) => map.has(norm(p));

  const isDir = (p: string) => {
    const prefix = norm(p) + '/';
    for (const key of map.keys()) {
      if (key.startsWith(prefix)) return true;
    }
    return false;
  };

  const fs: SkillFs = {
    exists(p: string): boolean {
      return isFile(p) || isDir(p);
    },
    lstatKind(p: string): EntryKind {
      if (isFile(p)) return 'file';
      if (isDir(p)) return 'dir';
      return 'none';
    },
    readText(p: string): string | null {
      const v = map.get(norm(p));
      return v === undefined ? null : v;
    },
    readlink(_p: string): string | null {
      return null;
    },
    writeText(p: string, content: string): void {
      map.set(norm(p), content);
    },
    mkdirp(_dir: string): void {
      // directories are implicit; nothing to do
    },
    symlinkDir(_target: string, _linkPath: string): void {
      // not needed for loadCatalog
    },
    rm(p: string): void {
      const target = norm(p);
      map.delete(target);
      const prefix = target + '/';
      for (const key of [...map.keys()]) {
        if (key.startsWith(prefix)) map.delete(key);
      }
    },
    listDir(dir: string): string[] {
      const prefix = norm(dir) + '/';
      const names = new Set<string>();
      for (const key of map.keys()) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          const head = rest.split('/')[0];
          if (head) names.add(head);
        }
      }
      return [...names];
    },
  };

  return fs;
}

const frontmatter = (name: string, description: string) =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\nbody text here\n`;

const noNameFrontmatter = (description: string) =>
  `---\ndescription: ${description}\n---\n\nbody text here\n`;

const ROOT = '/skills';

describe('loadCatalog', () => {
  it('returns one CatalogSkill per SKILL.md across the three families', () => {
    const fs = makeFs({
      [`${ROOT}/providers/anthropic/SKILL.md`]: frontmatter('anthropic', 'Anthropic provider'),
      [`${ROOT}/composition/router/SKILL.md`]: frontmatter('router', 'Route between models'),
      [`${ROOT}/applications/chatbot/SKILL.md`]: frontmatter('chatbot', 'A chatbot app'),
    });

    const catalog = loadCatalog(fs, ROOT);
    expect(catalog).toHaveLength(3);
  });

  it('populates name, description, family, and absolute path from frontmatter and location', () => {
    const fs = makeFs({
      [`${ROOT}/providers/anthropic/SKILL.md`]: frontmatter('anthropic', 'Anthropic provider'),
    });

    const catalog = loadCatalog(fs, ROOT);
    expect(catalog).toEqual([
      {
        family: 'providers',
        name: 'anthropic',
        description: 'Anthropic provider',
        path: `${ROOT}/providers/anthropic/SKILL.md`,
      },
    ]);
  });

  it('orders by family (providers, composition, applications) then by name within a family', () => {
    const fs = makeFs({
      // applications: out-of-order names beta, alpha
      [`${ROOT}/applications/beta/SKILL.md`]: frontmatter('beta', 'b app'),
      [`${ROOT}/applications/alpha/SKILL.md`]: frontmatter('alpha', 'a app'),
      // composition: zeta, mid
      [`${ROOT}/composition/zeta/SKILL.md`]: frontmatter('zeta', 'z comp'),
      [`${ROOT}/composition/mid/SKILL.md`]: frontmatter('mid', 'm comp'),
      // providers: yankee, delta
      [`${ROOT}/providers/yankee/SKILL.md`]: frontmatter('yankee', 'y prov'),
      [`${ROOT}/providers/delta/SKILL.md`]: frontmatter('delta', 'd prov'),
    });

    const catalog = loadCatalog(fs, ROOT);

    expect(catalog.map((s) => `${s.family}/${s.name}`)).toEqual([
      'providers/delta',
      'providers/yankee',
      'composition/mid',
      'composition/zeta',
      'applications/alpha',
      'applications/beta',
    ]);
  });

  it('skips a skill whose SKILL.md frontmatter has no name', () => {
    const fs = makeFs({
      [`${ROOT}/providers/named/SKILL.md`]: frontmatter('named', 'has a name'),
      [`${ROOT}/providers/nameless/SKILL.md`]: noNameFrontmatter('no name here'),
    });

    const catalog = loadCatalog(fs, ROOT);

    expect(catalog).toHaveLength(1);
    expect(catalog.map((s) => s.name)).toEqual(['named']);
    expect(catalog.some((s) => !s.name)).toBe(false);
  });

  it('ignores directories that are not one of the three known families', () => {
    const fs = makeFs({
      [`${ROOT}/providers/anthropic/SKILL.md`]: frontmatter('anthropic', 'Anthropic provider'),
      [`${ROOT}/bogus/intruder/SKILL.md`]: frontmatter('intruder', 'should be ignored'),
      [`${ROOT}/random/another/SKILL.md`]: frontmatter('another', 'also ignored'),
    });

    const catalog = loadCatalog(fs, ROOT);

    expect(catalog).toHaveLength(1);
    expect(catalog.map((s) => s.name)).toEqual(['anthropic']);
    expect(catalog.some((s) => s.family === ('bogus' as unknown))).toBe(false);
  });

  it('combines the rules: known + unknown families, named + nameless, ordered', () => {
    const fs = makeFs({
      [`${ROOT}/applications/widget/SKILL.md`]: frontmatter('widget', 'a widget'),
      [`${ROOT}/applications/orphan/SKILL.md`]: noNameFrontmatter('nameless app'),
      [`${ROOT}/providers/openai/SKILL.md`]: frontmatter('openai', 'openai prov'),
      [`${ROOT}/providers/anthropic/SKILL.md`]: frontmatter('anthropic', 'anthropic prov'),
      [`${ROOT}/composition/glue/SKILL.md`]: frontmatter('glue', 'glue comp'),
      [`${ROOT}/notafamily/sneaky/SKILL.md`]: frontmatter('sneaky', 'ignored'),
    });

    const catalog = loadCatalog(fs, ROOT);

    expect(catalog.map((s) => `${s.family}/${s.name}`)).toEqual([
      'providers/anthropic',
      'providers/openai',
      'composition/glue',
      'applications/widget',
    ]);
  });

  it('returns an empty array when the root is empty', () => {
    const fs = makeFs({});
    expect(loadCatalog(fs, ROOT)).toEqual([]);
  });

  it('returns an empty array when the root is missing', () => {
    const fs = makeFs({
      // content exists but under a totally different root
      ['/elsewhere/providers/x/SKILL.md']: frontmatter('x', 'x'),
    });
    expect(loadCatalog(fs, '/does-not-exist')).toEqual([]);
  });

  it('does not throw when a family dir is missing (only some families present)', () => {
    const fs = makeFs({
      [`${ROOT}/providers/only/SKILL.md`]: frontmatter('only', 'just providers'),
    });
    expect(() => loadCatalog(fs, ROOT)).not.toThrow();
    expect(loadCatalog(fs, ROOT).map((s) => s.name)).toEqual(['only']);
  });

  it('does not throw when a skill dir has no SKILL.md, and excludes it', () => {
    const fs = makeFs({
      // empty/non-SKILL file inside a skill dir
      [`${ROOT}/providers/hasit/SKILL.md`]: frontmatter('hasit', 'present'),
      [`${ROOT}/providers/missing/README.md`]: 'not a skill manifest',
    });

    let catalog: ReturnType<typeof loadCatalog>;
    expect(() => {
      catalog = loadCatalog(fs, ROOT);
    }).not.toThrow();

    expect(catalog!.map((s) => s.name)).toEqual(['hasit']);
  });

  it('does not throw when a SKILL.md is empty, and skips it (no name)', () => {
    const fs = makeFs({
      [`${ROOT}/providers/empty/SKILL.md`]: '',
      [`${ROOT}/providers/good/SKILL.md`]: frontmatter('good', 'good one'),
    });

    let catalog: ReturnType<typeof loadCatalog>;
    expect(() => {
      catalog = loadCatalog(fs, ROOT);
    }).not.toThrow();

    expect(catalog!.map((s) => s.name)).toEqual(['good']);
  });
});
