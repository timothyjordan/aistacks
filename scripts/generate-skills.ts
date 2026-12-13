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
  chmodSync,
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
import { PRIMITIVES, PRIMITIVE_KEYS, MATURITY_VALUES } from '../src/lib/taxonomy.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'src', 'content', 'docs');
// Skills live flat under root skills/<name>/SKILL.md alongside root plugin.json,
// .claude-plugin/plugin.json, and .claude-plugin/marketplace.json (source: "./")
// for standard zero-flag `npx skills add` and plugin marketplace discovery.
const SKILLS_DIR = join(ROOT, 'skills');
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

/** Ensure no duplicate skill slugs collide when flattening generated and static skills. */
export function assertUniqueSkillNames(names: readonly string[]): void {
  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) {
      throw new Error(`Duplicate skill name "${name}" across generated and static skills`);
    }
    seen.add(name);
  }
}

/**
 * Build a clean Apache-2.0-only LICENSE text for `skills/LICENSE` by stripping
 * the repo-wide multi-license divider (`---`) and ODbL/CC-BY-SA footer.
 */
export function buildSkillsLicenseText(rootLicenseText: string): string {
  const normalized = rootLicenseText.replace(/\r\n/g, '\n');
  const dividerMatch = normalized.match(/\n---(?:\n|$)/);
  const apacheBody = (dividerMatch ? normalized.slice(0, dividerMatch.index) : normalized).trimEnd();
  return `${apacheBody}\n\nCopyright 2026 Timothy Jordan and the AI Stacks contributors.\n`;
}

function writeSkill(skill: GeneratedSkill, skillsDir: string): void {
  const dir = join(skillsDir, skill.name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), skill.content, 'utf8');
}

function listStaticSkillNames(staticDir: string): string[] {
  if (!existsSync(staticDir)) return [];
  return readdirSync(staticDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Copy hand-authored skills (e.g. the guided composer) from static-skills/<name>/
 * into the staged flat skills directory before it is swapped into skills/.
 */
function copyStaticSkills(
  staticNames: readonly string[],
  staticDir: string,
  targetSkillsDir: string,
): number {
  for (const name of staticNames) {
    cpSync(join(staticDir, name), join(targetSkillsDir, name), { recursive: true });
  }
  return staticNames.length;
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
  skillsDir?: string;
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
  const skillsDir = options.skillsDir ?? join(root, 'skills');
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

  const staticNames = listStaticSkillNames(staticDir);
  assertUniqueSkillNames([...skills.map((s) => s.name), ...staticNames]);

  const licensePath = existsSync(join(root, 'LICENSE'))
    ? join(root, 'LICENSE')
    : join(ROOT, 'LICENSE');
  const skillsLicenseText = buildSkillsLicenseText(readFileSync(licensePath, 'utf8'));

  // 2. Stage all generated + authored skills and skills/LICENSE in a sibling
  //    temp dir on the same filesystem, then swap atomically into skillsDir so
  //    any failure preserves the previous output intact.
  const skillsParent = dirname(skillsDir);
  mkdirSync(skillsParent, { recursive: true });
  const stagingDir = mkdtempSync(join(skillsParent, '.skills-staging-'));
  let staticCount = 0;
  try {
    for (const skill of skills) writeSkill(skill, stagingDir);
    staticCount = copyStaticSkills(staticNames, staticDir, stagingDir);
    writeFileSync(join(stagingDir, 'LICENSE'), skillsLicenseText, 'utf8');
    chmodSync(stagingDir, 0o755);
    replaceDirectoryAtomically(stagingDir, skillsDir);
  } finally {
    if (existsSync(stagingDir)) {
      rmSync(stagingDir, { recursive: true, force: true });
    }
  }

  writeManifests(skills.length, staticCount, platforms.length, primitives.length, root);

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
    skillsDir: SKILLS_DIR,
    staticDir: STATIC_DIR,
  });
  console.log(
    `Generated ${generatedCount} skills -> providers:${byFamily.providers ?? 0} ` +
      `composition:${byFamily.composition ?? 0} applications:${byFamily.applications ?? 0}` +
      (staticCount ? ` (+${staticCount} authored)` : ''),
  );
}

/**
 * Write root `plugin.json`, `.claude-plugin/plugin.json`, and
 * `.claude-plugin/marketplace.json` (`source: "./"`, `name: "aistacks"`).
 */
function writeManifests(
  generatedCount: number,
  staticCount: number,
  platformCount: number,
  primitiveCount: number,
  root: string = ROOT,
): void {
  const total = generatedCount + staticCount;
  writeFileSync(
    join(root, 'plugin.json'),
    JSON.stringify(
      {
        name: 'aistacks',
        displayName: 'AI Stacks',
        version: '0.1.0',
        description:
          `${total} scoped agent skills and a guided stack composer mapping ` +
          `${platformCount} platforms and ${primitiveCount} specialist providers across ` +
          `${PRIMITIVES.length} AI agent primitives.`,
        homepage: 'https://aistacks.dev',
        repository: 'https://github.com/timothyjordan/aistacks',
        suggestedPrompts: [
          "Run /define-agent-stack to choose and document this project's 12-primitive AI agent stack",
          'Compare AI agent providers for durable execution or vector memory',
          'Map our agent architecture to AWS or Cloudflare primitives',
        ],
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  const claudePluginDir = join(root, '.claude-plugin');
  mkdirSync(claudePluginDir, { recursive: true });
  writeFileSync(
    join(claudePluginDir, 'plugin.json'),
    JSON.stringify(
      {
        name: 'aistacks',
        version: '0.1.0',
        description:
          `${total} scoped agent skills and a guided stack composer mapping ` +
          'AI agent stacks across cloud and specialist providers.',
        homepage: 'https://aistacks.dev',
        repository: 'https://github.com/timothyjordan/aistacks',
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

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
        name: 'aistacks',
        source: './',
        description: `${total} agent skills from aistacks.dev (${generatedCount} generated from page frontmatter + ${staticCount} authored).`,
        version: '0.1.0',
      },
    ],
  };
  writeFileSync(
    join(claudePluginDir, 'marketplace.json'),
    JSON.stringify(marketplace, null, 2) + '\n',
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
