/**
 * generate-skills.ts: IO wrapper that turns provider frontmatter + use-case
 * data into committed SKILL.md files. Run with `npm run generate:skills`
 * (node strips the TypeScript types). The pure content lives in
 * src/lib/skills.ts; this file only reads the frontmatter, calls the builders,
 * and writes the files, so re-running it on unchanged content produces a clean
 * git diff. Skills are the single-source-of-truth siblings of the rendered
 * pages: regenerate them whenever a provider's frontmatter changes.
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import {
  buildProviderSkill,
  buildComposeStackSkill,
  buildChoosePrimitiveSkill,
  buildApplicationSkill,
  CHOOSE_SKILLS,
  type ProviderInfo,
  type UseCaseInfo,
  type GeneratedSkill,
} from '../src/lib/skills.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'src', 'content', 'docs');
// The plugin is a self-contained subdirectory (plugin/) so the marketplace can
// point at it with a `git-subdir` source and Claude Code sparse-clones only the
// plugin, not the whole site. Skills live at plugin/skills/, the plugin manifest
// at plugin/.claude-plugin/plugin.json, and the marketplace manifest stays at the
// repo-root .claude-plugin/marketplace.json (so `/plugin marketplace add
// timothyjordan/aistacks` resolves it).
const PLUGIN_DIR = join(ROOT, 'plugin');
const SKILLS_DIR = join(PLUGIN_DIR, 'skills');

/** Parse the YAML frontmatter block out of an MDX file. */
function readFrontmatter(path: string): Record<string, unknown> {
  const raw = readFileSync(path, 'utf8');
  const match = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  return (parseYaml(match[1]) as Record<string, unknown>) ?? {};
}

/** Load every provider page of one type into ProviderInfo objects. */
function loadProviders(subdir: string, providerType: 'platform' | 'primitive'): ProviderInfo[] {
  const dir = join(DOCS, subdir);
  return readdirSync(dir)
    .filter((f) => f.endsWith('.mdx'))
    .map((file) => {
      const data = readFrontmatter(join(dir, file));
      const slugBase = file.replace(/\.mdx$/, '');
      return {
        slug: `${subdir}/${slugBase}`,
        title: String(data.title ?? slugBase),
        providerType,
        position: data.position ? String(data.position) : undefined,
        owns: data.owns ? String(data.owns) : undefined,
        primitives: (data.primitives as ProviderInfo['primitives']) ?? {},
      } satisfies ProviderInfo;
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

function writeSkill(skill: GeneratedSkill): void {
  const dir = join(SKILLS_DIR, skill.family, skill.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), skill.content, 'utf8');
}

const STATIC_DIR = join(ROOT, 'static-skills');

/**
 * Copy hand-authored skills (e.g. the guided composer) from static-skills/ into
 * skills/, since main() wipes skills/ before regenerating. The static tree
 * mirrors skills/<family>/<skill>/SKILL.md. Returns the number copied.
 */
function copyStaticSkills(): number {
  if (!existsSync(STATIC_DIR)) return 0;
  let count = 0;
  for (const family of readdirSync(STATIC_DIR, { withFileTypes: true })) {
    if (!family.isDirectory()) continue;
    for (const skill of readdirSync(join(STATIC_DIR, family.name), { withFileTypes: true })) {
      if (!skill.isDirectory()) continue;
      cpSync(join(STATIC_DIR, family.name, skill.name), join(SKILLS_DIR, family.name, skill.name), {
        recursive: true,
      });
      count += 1;
    }
  }
  return count;
}

function main(): void {
  const platforms = loadProviders('platforms', 'platform');
  const primitives = loadProviders('primitive-providers', 'primitive');
  const useCases = JSON.parse(
    readFileSync(join(ROOT, 'data', 'use-cases.json'), 'utf8'),
  ) as UseCaseInfo[];

  // Specialists first so they outrank do-it-all platforms on score ties.
  const allProviders = [...primitives, ...platforms];

  // Start clean so removed providers don't leave orphan skills behind.
  rmSync(SKILLS_DIR, { recursive: true, force: true });

  const skills: GeneratedSkill[] = [
    // 1. Provider skills: one per platform.
    ...platforms.map(buildProviderSkill),
    // 2. Composition skills: the cross-vendor stack + per-primitive selectors.
    buildComposeStackSkill(allProviders),
    ...CHOOSE_SKILLS.map(({ suffix, primitive }) =>
      buildChoosePrimitiveSkill(suffix, primitive, allProviders),
    ),
    // 3. Application skills: one per use-case archetype.
    ...useCases.map(buildApplicationSkill),
  ];

  for (const skill of skills) writeSkill(skill);

  // Restore hand-authored skills the wipe removed (e.g. the guided composer).
  const staticCount = copyStaticSkills();

  writeMarketplace(skills.length + staticCount);

  const byFamily = skills.reduce<Record<string, number>>((acc, s) => {
    acc[s.family] = (acc[s.family] ?? 0) + 1;
    return acc;
  }, {});
  console.log(
    `Generated ${skills.length} skills → providers:${byFamily.providers ?? 0} ` +
      `composition:${byFamily.composition ?? 0} applications:${byFamily.applications ?? 0}` +
      (staticCount ? ` (+${staticCount} authored)` : ''),
  );
}

/**
 * Write the marketplace manifest (repo-root .claude-plugin/) and the plugin
 * manifest (plugin/.claude-plugin/). The marketplace points at the plugin with a
 * `git-subdir` source so adding it sparse-clones only plugin/, not the whole site.
 */
function writeMarketplace(skillCount: number): void {
  const marketplaceDir = join(ROOT, '.claude-plugin');
  mkdirSync(marketplaceDir, { recursive: true });
  const marketplace = {
    name: 'aistacks',
    owner: { name: 'Timothy Jordan', url: 'https://github.com/timothyjordan' },
    metadata: {
      description:
        'Installable, constrained agent skills for building AI agents across cloud providers, ' +
        'generated from the AI Stacks directory. Three families: provider (build-on-X), ' +
        'composition (compose/choose), and application (use-case archetypes).',
      version: '0.1.0',
    },
    plugins: [
      {
        name: 'aistacks-skills',
        // git-subdir → sparse clone of just plugin/, not the whole monorepo.
        source: {
          source: 'git-subdir',
          url: 'timothyjordan/aistacks',
          path: 'plugin',
        },
        description: `${skillCount} agent skills derived from aistacks.dev (regenerated from page frontmatter).`,
        version: '0.1.0',
      },
    ],
  };
  writeFileSync(
    join(marketplaceDir, 'marketplace.json'),
    JSON.stringify(marketplace, null, 2) + '\n',
    'utf8',
  );
  // Plugin manifest inside the plugin dir so plugin/ is the sparse-cloned root.
  const pluginManifestDir = join(PLUGIN_DIR, '.claude-plugin');
  mkdirSync(pluginManifestDir, { recursive: true });
  writeFileSync(
    join(pluginManifestDir, 'plugin.json'),
    JSON.stringify(
      {
        name: 'aistacks-skills',
        version: '0.1.0',
        description: 'Constrained agent skills for building AI agents across cloud providers.',
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
}

main();
