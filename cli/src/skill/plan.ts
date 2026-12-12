import { join } from 'node:path';
import {
  AGENT_REGISTRY,
  localSkillsDir,
  sharedSkillsDir,
  SKILL_FILENAME,
  type AgentEntry,
  type PathCtx,
} from './registry.js';
import { isSkillNamed, isOwnedSkill } from './frontmatter.js';
import { manifestPath, readManifest } from './manifest.js';
import type { CatalogSkill, Family } from './catalog.js';
import { assertLocalContainment, isPathInside, isSafeSkillName, type SkillFs } from './fsFacade.js';

export type SkillMode = 'copy' | 'link';
export type SkillScope = 'global' | 'local';
export type ActionStatus = 'create' | 'update' | 'up-to-date' | 'blocked';

export interface PlanEntry {
  /** The skill this entry installs/removes. */
  skill: string;
  family: Family;
  /** Agent name(s) sharing the target dir, or '(shared)' for the link-mode copy. */
  agent: string;
  /** Human label (may combine agents that share a skills dir). */
  label: string;
  /** What applying this entry does. 'noop' entries are reported but never written. */
  op: 'write' | 'symlink' | 'noop' | 'remove';
  /** The file (write/remove) or symlink path (symlink) this entry acts on. */
  path: string;
  /** For symlink entries: the shared skill dir the link points at. */
  linkTarget?: string;
  /** Source SKILL.md text to write (copy / shared-write entries). */
  sourceText?: string;
  status: ActionStatus;
  reason?: string;
}

export interface InstallPlanInput {
  agents: AgentEntry[];
  mode: SkillMode;
  scope: SkillScope;
  ctx: PathCtx;
  fs: SkillFs;
  /** The skills to install (each carries its source path). */
  skills: CatalogSkill[];
  /** Overwrite a foreign or user-modified target. */
  force: boolean;
}

/** The skills directory an agent reads, for the given scope. */
export function skillsDirFor(agent: AgentEntry, scope: SkillScope, ctx: PathCtx): string {
  return scope === 'global' ? agent.globalSkillsDir(ctx) : localSkillsDir(agent, ctx);
}

/** Group agents that resolve to the same skills directory (they install once). */
function groupBySkillsDir(
  agents: AgentEntry[],
  scope: SkillScope,
  ctx: PathCtx,
): { dir: string; agents: AgentEntry[] }[] {
  const groups = new Map<string, AgentEntry[]>();
  for (const a of agents) {
    const dir = skillsDirFor(a, scope, ctx);
    const list = groups.get(dir);
    if (list) list.push(a);
    else groups.set(dir, [a]);
  }
  return [...groups.entries()].map(([dir, list]) => ({ dir, agents: list }));
}

function labelOf(agents: AgentEntry[]): string {
  return agents.map((a) => a.label).join(', ');
}

/** Classify a copy/shared write at `skillFile` (parent `skillDir`). */
function classifyWrite(
  fs: SkillFs,
  skillDir: string,
  skillFile: string,
  skillName: string,
  isOurs: (name: string) => boolean,
  sourceText: string,
  force: boolean,
): { status: ActionStatus; reason?: string } {
  if (fs.lstatKind(skillDir) === 'symlink') {
    const linked = fs.readText(skillFile);
    if (linked !== null && isSkillNamed(linked, skillName)) {
      return { status: 'update', reason: 'replacing a shared symlink with a copy' };
    }
    return force
      ? { status: 'update', reason: 'overwriting a foreign symlink' }
      : { status: 'blocked', reason: 'a symlink to something else is here (use --force)' };
  }
  const existing = fs.readText(skillFile);
  if (existing === null) return { status: 'create' };
  // A foreign file is one whose frontmatter name is NOT this skill / not ours.
  if (!isSkillNamed(existing, skillName) && !isOwnedSkill(existing, isOurs)) {
    return force
      ? { status: 'update', reason: 'overwriting a non-aistacks file' }
      : { status: 'blocked', reason: 'a different file is here (use --force)' };
  }
  return existing === sourceText ? { status: 'up-to-date' } : { status: 'update' };
}

/** Classify a per-agent symlink (`skillDir` -> `sharedSkillDir`). */
function classifyLink(
  fs: SkillFs,
  skillDir: string,
  sharedSkillDir: string,
  skillName: string,
  isOurs: (name: string) => boolean,
  force: boolean,
): { status: ActionStatus; reason?: string } {
  const kind = fs.lstatKind(skillDir);
  if (kind === 'none') return { status: 'create' };
  if (kind === 'symlink') {
    return fs.readlink(skillDir) === sharedSkillDir
      ? { status: 'up-to-date' }
      : { status: 'update', reason: 'repointing the symlink' };
  }
  const existing = fs.readText(join(skillDir, SKILL_FILENAME));
  if (existing !== null && (isSkillNamed(existing, skillName) || isOwnedSkill(existing, isOurs))) {
    return { status: 'update', reason: 'replacing a copy with a symlink' };
  }
  return force
    ? { status: 'update', reason: 'overwriting an existing directory' }
    : { status: 'blocked', reason: 'a directory is here (use --force)' };
}

/**
 * Compute the ordered list of actions an install/update would take: one entry
 * per skill per agent-group (plus one shared-copy entry per skill in link mode).
 */
export function computeInstallPlan(input: InstallPlanInput): PlanEntry[] {
  const { agents, mode, scope, ctx, fs, skills, force } = input;
  const catalogNames = new Set(skills.map((s) => s.name));
  const isOurs = (name: string) => catalogNames.has(name);
  const groups = groupBySkillsDir(agents, scope, ctx);
  const entries: PlanEntry[] = [];

  if (scope === 'local') {
    for (const g of groups) assertLocalContainment(fs, ctx.cwd, g.dir);
    if (mode === 'link') assertLocalContainment(fs, ctx.cwd, sharedSkillsDir(ctx, scope));
  }

  for (const skill of skills) {
    if (!isSafeSkillName(skill.name)) continue;
    const sourceText = fs.readText(skill.path) ?? '';

    if (mode === 'copy') {
      for (const g of groups) {
        const skillDir = join(g.dir, skill.name);
        const skillFile = join(skillDir, SKILL_FILENAME);
        if (!isPathInside(skillDir, g.dir) || !isPathInside(skillFile, skillDir)) continue;
        if (scope === 'local') assertLocalContainment(fs, ctx.cwd, skillFile);
        const { status, reason } = classifyWrite(fs, skillDir, skillFile, skill.name, isOurs, sourceText, force);
        entries.push({
          skill: skill.name,
          family: skill.family,
          agent: g.agents.map((a) => a.name).join('+'),
          label: labelOf(g.agents),
          op: status === 'up-to-date' || status === 'blocked' ? 'noop' : 'write',
          path: skillFile,
          sourceText,
          status,
          reason,
        });
      }
      continue;
    }

    // link mode: one shared real copy of this skill, each agent symlinks to it.
    const sharedDir = sharedSkillsDir(ctx, scope);
    const sharedSkillDir = join(sharedDir, skill.name);
    const sharedSkillFile = join(sharedSkillDir, SKILL_FILENAME);
    if (!isPathInside(sharedSkillDir, sharedDir) || !isPathInside(sharedSkillFile, sharedSkillDir)) continue;
    if (scope === 'local') assertLocalContainment(fs, ctx.cwd, sharedSkillFile);
    const shared = classifyWrite(fs, sharedSkillDir, sharedSkillFile, skill.name, isOurs, sourceText, force);
    entries.push({
      skill: skill.name,
      family: skill.family,
      agent: '(shared)',
      label: `shared (${skill.name})`,
      op: shared.status === 'up-to-date' || shared.status === 'blocked' ? 'noop' : 'write',
      path: sharedSkillFile,
      sourceText,
      status: shared.status,
      reason: shared.reason,
    });

    for (const g of groups) {
      if (g.dir === sharedDir) {
        entries.push({
          skill: skill.name,
          family: skill.family,
          agent: g.agents.map((a) => a.name).join('+'),
          label: labelOf(g.agents),
          op: 'noop',
          path: sharedSkillDir,
          status: 'up-to-date',
          reason: 'reads the shared skill directly',
        });
        continue;
      }
      const skillDir = join(g.dir, skill.name);
      if (!isPathInside(skillDir, g.dir)) continue;
      if (scope === 'local') assertLocalContainment(fs, ctx.cwd, skillDir);
      const { status, reason } = classifyLink(fs, skillDir, sharedSkillDir, skill.name, isOurs, force);
      entries.push({
        skill: skill.name,
        family: skill.family,
        agent: g.agents.map((a) => a.name).join('+'),
        label: labelOf(g.agents),
        op: status === 'up-to-date' || status === 'blocked' ? 'noop' : 'symlink',
        path: skillDir,
        linkTarget: sharedSkillDir,
        status,
        reason,
      });
    }
  }
  return entries;
}

export interface UninstallPlanInput {
  scope: SkillScope;
  ctx: PathCtx;
  fs: SkillFs;
  /** Restrict to these agents; defaults to the whole registry. */
  agents?: AgentEntry[];
  /** Restrict to these skill names; defaults to every skill in each manifest. */
  skills?: string[];
}

/**
 * Find every aistacks skill install at the given scope using the per-directory
 * manifest, then verify the frontmatter name before yielding a `remove`. A dir
 * holding a FOREIGN SKILL.md is never listed, even if the manifest claims it.
 */
export function computeUninstallPlan(input: UninstallPlanInput): PlanEntry[] {
  const { scope, ctx, fs } = input;
  const agents = input.agents ?? AGENT_REGISTRY;
  const onlySkills = input.skills && input.skills.length > 0 ? new Set(input.skills) : null;

  const dirs = new Set<string>();
  for (const a of agents) dirs.add(skillsDirFor(a, scope, ctx));
  dirs.add(sharedSkillsDir(ctx, scope));

  const entries: PlanEntry[] = [];
  const seen = new Set<string>();
  for (const dir of dirs) {
    if (scope === 'local') {
      assertLocalContainment(fs, ctx.cwd, dir);
      assertLocalContainment(fs, ctx.cwd, manifestPath(dir));
    }
    const manifest = readManifest(fs, dir);
    if (!manifest) continue;
    for (const ms of manifest.skills) {
      if (!isSafeSkillName(ms.name)) continue;
      if (onlySkills && !onlySkills.has(ms.name)) continue;
      const skillDir = join(dir, ms.name);
      if (!isPathInside(skillDir, dir)) continue;
      const skillFile = join(skillDir, SKILL_FILENAME);
      if (!isPathInside(skillFile, skillDir)) continue;
      if (seen.has(skillDir)) continue;
      seen.add(skillDir);

      if (scope === 'local') {
        assertLocalContainment(fs, ctx.cwd, skillDir);
        assertLocalContainment(fs, ctx.cwd, skillFile);
      }

      const kind = fs.lstatKind(skillDir);
      if (kind === 'none') continue;
      if (kind === 'symlink') {
        const linked = fs.readText(skillFile);
        if (linked !== null && isSkillNamed(linked, ms.name)) {
          entries.push({
            skill: ms.name,
            family: ms.family,
            agent: '',
            label: skillDir,
            op: 'remove',
            path: skillDir,
            status: 'update',
            reason: 'symlink',
          });
        }
        continue;
      }
      const existing = fs.readText(skillFile);
      if (existing !== null && isSkillNamed(existing, ms.name)) {
        entries.push({
          skill: ms.name,
          family: ms.family,
          agent: '',
          label: skillDir,
          op: 'remove',
          path: skillDir,
          status: 'update',
        });
      }
    }
  }
  return entries;
}
