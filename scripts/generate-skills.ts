/**
 * generate-skills.ts: IO wrapper that turns provider frontmatter + use-case
 * data into committed SKILL.md files. Run with `npm run generate:skills`
 * (Node strips the TypeScript types). The pure content lives in
 * src/lib/skills.ts; this file only reads the frontmatter, calls the builders,
 * and writes the files so re-running it on unchanged content produces a clean
 * git diff.
 */
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  cpSync,
  existsSync,
} from 'node:fs';
import { basename, join, dirname, resolve } from 'node:path';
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
import { PRIMITIVE_KEYS, MATURITY_VALUES } from '../src/lib/taxonomy.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'src', 'content', 'docs');
// The plugin is a self-contained subdirectory (plugin/) so the marketplace can
// point at it with a `git-subdir` source and Claude Code sparse-clones only the
// plugin, not the whole site. Skills live at plugin/skills/, the plugin manifest
// at plugin/.claude-plugin/plugin.json, and the marketplace manifest stays at the
// repo-root .claude-plugin/marketplace.json (so `/plugin marketplace add
// timothyjordan/aistacks` resolves it).
const PLUGIN_DIR = join(ROOT, 'plugin');
const STATIC_DIR = join(ROOT, 'static-skills');

const PRIMITIVE_KEY_SET = new Set<string>(PRIMITIVE_KEYS);
const MATURITY_VALUE_SET = new Set<string>(MATURITY_VALUES);

const REQUIRED_USE_CASE_FIELDS: readonly (keyof UseCaseInfo)[] = [
  'skillName',
  'title',
  'pageSlug',
  'anchor',
  'trigger',
  'singleProvider',
  'multiVendor',
  'why',
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Parse the YAML frontmatter block out of an MDX string (supporting both LF
 * and CRLF line endings). Throws on missing or non-mapping frontmatter.
 */
export function parseFrontmatter(raw: string, sourceLabel: string): Record<string, unknown> {
  const withoutBom = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  const match = withoutBom.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    throw new Error(`Missing or malformed YAML frontmatter in ${sourceLabel}`);
  }
  let parsed: unknown;
  try {
    parsed = parseYaml(match[1]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid YAML frontmatter in ${sourceLabel}: ${message}`);
  }
  if (!isPlainObject(parsed)) {
    throw new Error(`Invalid YAML frontmatter in ${sourceLabel}: expected a YAML mapping`);
  }
  return parsed;
}

/** Parse and validate the YAML frontmatter block of an MDX file on disk. */
export function readFrontmatter(path: string): Record<string, unknown> {
  const raw = readFileSync(path, 'utf8');
  return parseFrontmatter(raw, path);
}

/** Validate parsed provider frontmatter and convert it into a ProviderInfo. */
export function validateProviderFrontmatter(
  data: Record<string, unknown>,
  sourcePath: string,
  subdir: string,
  slugBase: string,
  providerType: 'platform' | 'primitive',
): ProviderInfo {
  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    throw new Error(`Missing or invalid "title" in frontmatter of ${sourcePath}`);
  }
  if (data.position !== undefined && typeof data.position !== 'string') {
    throw new Error(`Invalid "position" in frontmatter of ${sourcePath}: expected string`);
  }
  if (data.owns !== undefined && typeof data.owns !== 'string') {
    throw new Error(`Invalid "owns" in frontmatter of ${sourcePath}: expected string`);
  }
  if (!isPlainObject(data.primitives)) {
    throw new Error(`Missing or invalid "primitives" mapping in frontmatter of ${sourcePath}`);
  }

  for (const [key, value] of Object.entries(data.primitives)) {
    if (!PRIMITIVE_KEY_SET.has(key)) {
      throw new Error(`Unknown primitive key "${key}" in frontmatter of ${sourcePath}`);
    }
    if (typeof value !== 'string' || !MATURITY_VALUE_SET.has(value)) {
      throw new Error(
        `Invalid maturity "${String(value)}" for primitive "${key}" in frontmatter of ${sourcePath}`,
      );
    }
  }

  return {
    slug: `${subdir}/${slugBase}`,
    title: data.title,
    providerType,
    position: data.position ? String(data.position) : undefined,
    owns: data.owns ? String(data.owns) : undefined,
    primitives: data.primitives as ProviderInfo['primitives'],
  } satisfies ProviderInfo;
}

/** Load every provider page of one type into validated ProviderInfo objects. */
export function loadProviders(
  subdir: string,
  providerType: 'platform' | 'primitive',
  docsRoot: string = DOCS,
): ProviderInfo[] {
  const dir = join(docsRoot, subdir);
  if (!existsSync(dir)) {
    throw new Error(`Provider docs directory not found: ${dir}`);
  }
  const files = readdirSync(dir).filter((f) => f.endsWith('.mdx'));
  if (files.length === 0) {
    throw new Error(`No .mdx provider files found in ${dir}`);
  }
  return files
    .map((file) => {
      const filePath = join(dir, file);
      const data = readFrontmatter(filePath);
      const slugBase = file.replace(/\.mdx$/, '');
      return validateProviderFrontmatter(data, filePath, subdir, slugBase, providerType);
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

/** Parse and validate data/use-cases.json contents. */
export function parseUseCases(raw: string, sourceLabel: string): UseCaseInfo[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON in ${sourceLabel}: ${message}`);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(`Invalid ${sourceLabel}: expected a non-empty JSON array`);
  }

  const seenNames = new Set<string>();
  return parsed.map((entry, index) => {
    if (!isPlainObject(entry)) {
      throw new Error(`Invalid use-case at index ${index} in ${sourceLabel}: expected an object`);
    }
    for (const field of REQUIRED_USE_CASE_FIELDS) {
      const value = entry[field];
      if (typeof value !== 'string' || value.trim().length === 0) {
        throw new Error(
          `Missing or invalid "${field}" in use-case at index ${index} of ${sourceLabel}`,
        );
      }
    }
    if (entry.noCodeOption !== undefined && typeof entry.noCodeOption !== 'string') {
      throw new Error(
        `Invalid "noCodeOption" in use-case at index ${index} of ${sourceLabel}: expected string`,
      );
    }
    const skillName = entry.skillName as string;
    if (seenNames.has(skillName)) {
      throw new Error(`Duplicate skillName "${skillName}" in ${sourceLabel}`);
    }
    seenNames.add(skillName);
    return entry as unknown as UseCaseInfo;
  });
}

function loadUseCases(filePath: string): UseCaseInfo[] {
  if (!existsSync(filePath)) {
    throw new Error(`Use-cases file not found: ${filePath}`);
  }
  return parseUseCases(readFileSync(filePath, 'utf8'), filePath);
}

function writeSkill(skill: GeneratedSkill, skillsDir: string): void {
  const dir = join(skillsDir, skill.family, skill.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), skill.content, 'utf8');
}

/**
 * Copy hand-authored skills (e.g. the guided composer) from static-skills/ into
 * the staged skills directory before it is swapped into plugin/skills/.
 */
function copyStaticSkills(staticDir: string, targetSkillsDir: string): number {
  if (!existsSync(staticDir)) return 0;
  let count = 0;
  for (const family of readdirSync(staticDir, { withFileTypes: true })) {
    if (!family.isDirectory()) continue;
    for (const skill of readdirSync(join(staticDir, family.name), { withFileTypes: true })) {
      if (!skill.isDirectory()) continue;
      cpSync(
        join(staticDir, family.name, skill.name),
        join(targetSkillsDir, family.name, skill.name),
        { recursive: true },
      );
      count += 1;
    }
  }
  return count;
}

/**
 * Replace `targetDir` with `stagingDir` on the same filesystem without ever
 * leaving `targetDir` wiped if an error occurs before or during the swap.
 */
export function replaceDirectoryAtomically(stagingDir: string, targetDir: string): void {
  const parent = dirname(targetDir);
  const hadTarget = existsSync(targetDir);
  const backupDir = join(parent, `.${basename(targetDir)}-backup-${process.pid}-${Date.now()}`);

  if (hadTarget) {
    renameSync(targetDir, backupDir);
  }
  try {
    renameSync(stagingDir, targetDir);
  } catch (err) {
    if (hadTarget && existsSync(backupDir) && !existsSync(targetDir)) {
      try {
        renameSync(backupDir, targetDir);
      } catch {
        // Best-effort restore; rethrow the original swap error.
      }
    }
    throw err;
  }
  if (hadTarget) {
    rmSync(backupDir, { recursive: true, force: true });
  }
}

export interface GenerateOptions {
  root?: string;
  docsDir?: string;
  pluginDir?: string;
  staticDir?: string;
  useCasesPath?: string;
}

export function generateSkills(options: GenerateOptions = {}): {
  generatedCount: number;
  staticCount: number;
  byFamily: Record<string, number>;
} {
  const root = options.root ?? ROOT;
  const docsDir = options.docsDir ?? join(root, 'src', 'content', 'docs');
  const pluginDir = options.pluginDir ?? join(root, 'plugin');
  const skillsDir = join(pluginDir, 'skills');
  const staticDir = options.staticDir ?? join(root, 'static-skills');
  const useCasesPath = options.useCasesPath ?? join(root, 'data', 'use-cases.json');

  // 1. Validate all inputs and build every skill in memory before touching disk.
  const platforms = loadProviders('platforms', 'platform', docsDir);
  const primitives = loadProviders('primitive-providers', 'primitive', docsDir);
  const useCases = loadUseCases(useCasesPath);

  const allProviders = [...primitives, ...platforms];

  const skills: GeneratedSkill[] = [
    // 1. Provider skills: one per platform.
    ...platforms.map(buildProviderSkill),
    // 2. Composition skills: multi-vendor directory + per-primitive selectors.
    buildComposeStackSkill(allProviders),
    ...CHOOSE_SKILLS.map(({ suffix, primitive }) =>
      buildChoosePrimitiveSkill(suffix, primitive, allProviders),
    ),
    // 3. Application skills: one per use-case archetype.
    ...useCases.map(buildApplicationSkill),
  ];

  // 2. Stage all generated + authored skills in a sibling temp dir, then swap
  //    into plugin/skills so any failure preserves the previous output intact.
  mkdirSync(pluginDir, { recursive: true });
  const stagingDir = mkdtempSync(join(pluginDir, '.skills-staging-'));
  let staticCount = 0;
  try {
    for (const skill of skills) writeSkill(skill, stagingDir);
    staticCount = copyStaticSkills(staticDir, stagingDir);
    replaceDirectoryAtomically(stagingDir, skillsDir);
  } finally {
    if (existsSync(stagingDir)) {
      rmSync(stagingDir, { recursive: true, force: true });
    }
  }

  writeMarketplace(skills.length, staticCount, root, pluginDir);

  const byFamily = skills.reduce<Record<string, number>>((acc, s) => {
    acc[s.family] = (acc[s.family] ?? 0) + 1;
    return acc;
  }, {});

  return { generatedCount: skills.length, staticCount, byFamily };
}

function main(): void {
  const { generatedCount, staticCount, byFamily } = generateSkills({
    root: ROOT,
    docsDir: DOCS,
    pluginDir: PLUGIN_DIR,
    staticDir: STATIC_DIR,
  });
  console.log(
    `Generated ${generatedCount} skills -> providers:${byFamily.providers ?? 0} ` +
      `composition:${byFamily.composition ?? 0} applications:${byFamily.applications ?? 0}` +
      (staticCount ? ` (+${staticCount} authored)` : ''),
  );
}

/**
 * Write the marketplace manifest (repo-root .claude-plugin/) and the plugin
 * manifest (plugin/.claude-plugin/). The marketplace points at the plugin with a
 * `git-subdir` source so adding it sparse-clones only plugin/, not the whole site.
 */
function writeMarketplace(
  generatedCount: number,
  staticCount: number,
  root: string = ROOT,
  pluginDir: string = PLUGIN_DIR,
): void {
  const total = generatedCount + staticCount;
  const marketplaceDir = join(root, '.claude-plugin');
  mkdirSync(marketplaceDir, { recursive: true });
  const marketplace = {
    name: 'aistacks',
    owner: { name: 'Timothy Jordan', url: 'https://github.com/timothyjordan' },
    metadata: {
      description:
        'Installable, scoped agent skills for mapping AI agent stacks across cloud providers, ' +
        'backed by the AI Stacks directory. Three families: provider (build-on-X), ' +
        'composition (compose/choose/define), and application (use-case archetypes).',
      version: '0.1.0',
    },
    plugins: [
      {
        name: 'aistacks-skills',
        // git-subdir -> sparse clone of just plugin/, not the whole monorepo.
        source: {
          source: 'git-subdir',
          url: 'timothyjordan/aistacks',
          path: 'plugin',
        },
        description: `${total} agent skills from aistacks.dev (${generatedCount} generated from page frontmatter + ${staticCount} authored).`,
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
  const pluginManifestDir = join(pluginDir, '.claude-plugin');
  mkdirSync(pluginManifestDir, { recursive: true });
  writeFileSync(
    join(pluginManifestDir, 'plugin.json'),
    JSON.stringify(
      {
        name: 'aistacks-skills',
        version: '0.1.0',
        description: 'Scoped agent skills for mapping AI agent stacks across cloud providers.',
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
}

function isExecutedDirectly(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
  }
}

if (isExecutedDirectly()) {
  main();
}
