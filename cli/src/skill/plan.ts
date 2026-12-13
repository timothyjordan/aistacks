import { dirname, join, resolve } from 'node:path';
import {
  AGENT_REGISTRY,
  localSkillsDir,
  sharedSkillsDir,
  SKILL_FILENAME,
  type AgentEntry,
  type PathCtx,
} from './registry.js';
import { isSkillNamed, isOwnedSkill } from './frontmatter.js';
import { effectiveSkillMode, manifestPath, readManifest } from './manifest.js';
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
  /** Overwrite foreign/unowned files or symlinks at target paths. */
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
  const dirKind = fs.lstatKind(skillDir);
  if (dirKind === 'symlink') {
    const rawTarget = fs.readlink(skillDir);
    const resolvedTarget = rawTarget !== null ? resolve(dirname(skillDir), rawTarget) : null;
    const linked =
      fs.readText(skillFile) ??
      (resolvedTarget ? fs.readText(join(resolvedTarget, SKILL_FILENAME)) : null);
    if (linked !== null && isSkillNamed(linked, skillName)) {
      return { status: 'update', reason: 'replacing a shared symlink with a copy' };
    }
    return force
      ? { status: 'update', reason: 'overwriting a foreign symlink' }
      : { status: 'blocked', reason: 'a symlink to something else is here (use --force)' };
  }
  if (dirKind === 'file') {
    return force
      ? { status: 'update', reason: 'overwriting a regular file at skill path' }
      : { status: 'blocked', reason: 'a regular file is here (use --force)' };
  }
  if (fs.lstatKind(skillFile) === 'dir') {
    return force
      ? { status: 'update', reason: 'overwriting a directory at SKILL.md' }
      : { status: 'blocked', reason: 'a directory is at SKILL.md (use --force)' };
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
  sharedDir: string,
  sharedSkillDir: string,
  skillName: string,
  isOurs: (name: string) => boolean,
  force: boolean,
): { status: ActionStatus; reason?: string } {
  const kind = fs.lstatKind(skillDir);
  if (kind === 'none') return { status: 'create' };
  if (kind === 'symlink') {
    const rawTarget = fs.readlink(skillDir);
    const resolvedTarget = rawTarget !== null ? resolve(dirname(skillDir), rawTarget) : null;
    if (resolvedTarget !== null && sameResolvedPath(fs, resolvedTarget, sharedSkillDir)) {
      return { status: 'up-to-date' };
    }
    const linked =
      fs.readText(join(skillDir, SKILL_FILENAME)) ??
      (resolvedTarget ? fs.readText(join(resolvedTarget, SKILL_FILENAME)) : null);
    const isOwnedTarget =
      linked !== null
        ? isSkillNamed(linked, skillName) || isOwnedSkill(linked, isOurs)
        : Boolean(resolvedTarget && pointsIntoDir(fs, resolvedTarget, sharedDir));
    if (isOwnedTarget) {
      return { status: 'update', reason: 'repointing the symlink' };
    }
    return force
      ? { status: 'update', reason: 'overwriting a foreign symlink' }
      : { status: 'blocked', reason: 'foreign symlink at target (use --force to replace)' };
  }
  if (kind === 'file') {
    return force
      ? { status: 'update', reason: 'overwriting an existing file' }
      : { status: 'blocked', reason: 'a regular file is here (use --force)' };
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
    const sourceText = fs.readText(skill.path);
    if (sourceText === null) {
      throw new Error(`Unable to read source skill "${skill.name}" at "${skill.path}"`);
    }

    if (mode === 'copy') {
      for (const g of groups) {
        const skillDir = join(g.dir, skill.name);
        const skillFile = join(skillDir, SKILL_FILENAME);
        if (!isPathInside(skillDir, g.dir) || !isPathInside(skillFile, skillDir)) continue;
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
        if (shared.status === 'blocked') {
          entries.push({
            skill: skill.name,
            family: skill.family,
            agent: g.agents.map((a) => a.name).join('+'),
            label: labelOf(g.agents),
            op: 'noop',
            path: sharedSkillDir,
            status: 'blocked',
            reason: 'shared target blocked (use --force to overwrite)',
          });
          continue;
        }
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
      if (shared.status === 'blocked') {
        entries.push({
          skill: skill.name,
          family: skill.family,
          agent: g.agents.map((a) => a.name).join('+'),
          label: labelOf(g.agents),
          op: 'noop',
          path: skillDir,
          linkTarget: sharedSkillDir,
          status: 'blocked',
          reason: 'shared target blocked (use --force to overwrite)',
        });
        continue;
      }
      const { status, reason } = classifyLink(fs, skillDir, sharedDir, sharedSkillDir, skill.name, isOurs, force);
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

function sameResolvedPath(fs: SkillFs, a: string, b: string): boolean {
  const ra = resolve(a);
  const rb = resolve(b);
  if (ra === rb) return true;
  const realA = fs.realpath?.(ra);
  const realB = fs.realpath?.(rb);
  return Boolean(realA && realB && resolve(realA) === resolve(realB));
}

function pointsIntoDir(fs: SkillFs, targetPath: string, baseDir: string): boolean {
  if (isPathInside(targetPath, baseDir)) return true;
  const realBase = fs.realpath?.(resolve(baseDir));
  if (realBase && isPathInside(targetPath, realBase)) return true;
  const realTarget = fs.realpath?.(resolve(targetPath));
  if (realTarget && (isPathInside(realTarget, baseDir) || (realBase && isPathInside(realTarget, realBase)))) {
    return true;
  }
  return false;
}

export function hasRemainingSymlinkRef(
  skillName: string,
  sharedDir: string,
  removedPaths: Set<string>,
  scope: SkillScope,
  ctx: PathCtx,
  fs: SkillFs,
): boolean {
  const expectedTarget = join(sharedDir, skillName);
  const checkedDirs = new Set<string>();
  for (const a of AGENT_REGISTRY) {
    const dir = skillsDirFor(a, scope, ctx);
    if (dir === sharedDir || checkedDirs.has(dir)) continue;
    checkedDirs.add(dir);
    const candidate = join(dir, skillName);
    if (!isPathInside(candidate, dir) || removedPaths.has(candidate)) continue;
    if (scope === 'local') {
      try {
        assertLocalContainment(fs, ctx.cwd, dir);
      } catch {
        continue;
      }
    }
    if (fs.lstatKind(candidate) !== 'symlink') continue;
    const rawTarget = fs.readlink(candidate);
    if (rawTarget === null) continue;
    const resolvedTarget = resolve(dirname(candidate), rawTarget);
    if (sameResolvedPath(fs, resolvedTarget, expectedTarget)) return true;
  }
  return false;
}

/**
 * Find every aistacks skill install at the given scope using the per-directory
 * manifest, then verify the frontmatter name before yielding a `remove`. A dir
 * holding a FOREIGN SKILL.md is never listed, even if the manifest claims it.
 *
 * Agent symlinks are yielded before shared targets so applying the plan never
 * leaves dangling symlinks. When `agents` is explicitly provided, the shared
 * directory is only included if a requested agent uses it directly or if
 * unlinking symlinks leaves a link-mode shared skill with zero remaining
 * symlink references from other agents.
 */
export function computeUninstallPlan(input: UninstallPlanInput): PlanEntry[] {
  const { scope, ctx, fs } = input;
  const isScoped = Boolean(input.agents);
  const agents = input.agents ?? AGENT_REGISTRY;
  const onlySkills = input.skills && input.skills.length > 0 ? new Set(input.skills) : null;
  const sharedDir = sharedSkillsDir(ctx, scope);

  const requestedDirs = new Set<string>();
  for (const a of agents) requestedDirs.add(skillsDirFor(a, scope, ctx));
  const includeSharedDirectly = !isScoped || requestedDirs.has(sharedDir);
  const nonSharedDirs = [...requestedDirs].filter((d) => d !== sharedDir);

  const entries: PlanEntry[] = [];
  const seen = new Set<string>();
  const removedPaths = new Set<string>();
  const unlinkedSharedSkills = new Set<string>();

  // Pass 1: per-agent directories (non-shared) first, so symlinks are removed
  // before their shared targets.
  for (const dir of nonSharedDirs) {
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

      const kind = fs.lstatKind(skillDir);
      if (kind === 'none') continue;
      if (kind === 'symlink') {
        const rawTarget = fs.readlink(skillDir);
        const resolvedTarget = rawTarget !== null ? resolve(dirname(skillDir), rawTarget) : null;
        const linked = fs.readText(skillFile);
        const ownedSymlink =
          linked !== null
            ? isSkillNamed(linked, ms.name)
            : Boolean(resolvedTarget && pointsIntoDir(fs, resolvedTarget, sharedDir));
        if (ownedSymlink) {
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
          removedPaths.add(skillDir);
          if (resolvedTarget && sameResolvedPath(fs, resolvedTarget, join(sharedDir, ms.name))) {
            unlinkedSharedSkills.add(ms.name);
          }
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
        removedPaths.add(skillDir);
      }
    }
  }

  // Pass 2: shared directory (direct target or link-mode garbage collection).
  const shouldInspectShared = includeSharedDirectly || unlinkedSharedSkills.size > 0;
  if (!shouldInspectShared) return entries;

  if (scope === 'local') {
    assertLocalContainment(fs, ctx.cwd, sharedDir);
    assertLocalContainment(fs, ctx.cwd, manifestPath(sharedDir));
  }
  const sharedManifest = readManifest(fs, sharedDir);
  if (!sharedManifest) return entries;

  // Fallback for legacy link-mode installs that wrote a manifest only to
  // sharedDir: during a full/direct shared uninstall, remove any symlinks in
  // non-shared agent dirs pointing at sharedDir/<skill> before deleting the
  // shared copy so no dangling symlinks are left behind.
  if (includeSharedDirectly) {
    const legacyLinkSkills = sharedManifest.skills.filter(
      (ms) => effectiveSkillMode(sharedManifest, ms) === 'link',
    );
    if (legacyLinkSkills.length > 0) {
      for (const dir of nonSharedDirs) {
        for (const ms of legacyLinkSkills) {
          if (!isSafeSkillName(ms.name)) continue;
          if (onlySkills && !onlySkills.has(ms.name)) continue;
          const skillDir = join(dir, ms.name);
          if (!isPathInside(skillDir, dir) || seen.has(skillDir)) continue;
          if (fs.lstatKind(skillDir) !== 'symlink') continue;
          const rawTarget = fs.readlink(skillDir);
          const resolvedTarget = rawTarget !== null ? resolve(dirname(skillDir), rawTarget) : null;
          if (!resolvedTarget || !sameResolvedPath(fs, resolvedTarget, join(sharedDir, ms.name))) continue;
          const skillFile = join(skillDir, SKILL_FILENAME);
          if (!isPathInside(skillFile, skillDir)) continue;
          const linked = fs.readText(skillFile);
          if (linked !== null && !isSkillNamed(linked, ms.name)) continue;
          seen.add(skillDir);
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
          removedPaths.add(skillDir);
          unlinkedSharedSkills.add(ms.name);
        }
      }
    }
  }

  for (const ms of sharedManifest.skills) {
    if (!isSafeSkillName(ms.name)) continue;
    if (onlySkills && !onlySkills.has(ms.name)) continue;

    if (!includeSharedDirectly) {
      // Garbage-collect from sharedDir ONLY for link-mode skills we just
      // unlinked, when sharedDir isn't holding a copy-mode install for this
      // skill and no other agent directory still symlinks to it.
      if (!unlinkedSharedSkills.has(ms.name)) continue;
      if (effectiveSkillMode(sharedManifest, ms) !== 'link') continue;
      if (hasRemainingSymlinkRef(ms.name, sharedDir, removedPaths, scope, ctx, fs)) continue;
    } else if (isScoped) {
      // Even if a shared-dir agent (e.g. cline/codex) was explicitly uninstalled,
      // preserve the shared copy whenever another agent still symlinks to it,
      // regardless of whether sharedDir records it as 'copy' or 'link'.
      if (hasRemainingSymlinkRef(ms.name, sharedDir, removedPaths, scope, ctx, fs)) continue;
    }

    const skillDir = join(sharedDir, ms.name);
    if (!isPathInside(skillDir, sharedDir)) continue;
    const skillFile = join(skillDir, SKILL_FILENAME);
    if (!isPathInside(skillFile, skillDir)) continue;
    if (seen.has(skillDir)) continue;
    seen.add(skillDir);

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
        removedPaths.add(skillDir);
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
      removedPaths.add(skillDir);
    }
  }

  return entries;
}
