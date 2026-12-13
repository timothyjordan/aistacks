import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import {
  AGENT_REGISTRY,
  agentByName,
  commandsDirFor,
  sharedSkillsDir,
  type AgentEntry,
  type PathCtx,
} from './registry.js';
import { detectAgents, defaultAgents } from './detect.js';
import {
  assertLocalContainment,
  isPathInside,
  isSafeSkillName,
  LocalContainmentError,
  nodeFs,
  type SkillFs,
} from './fsFacade.js';
import {
  computeInstallPlan,
  computeUninstallPlan,
  hasRemainingSymlinkRef,
  skillsDirFor,
  type PlanEntry,
  type SkillMode,
  type SkillScope,
} from './plan.js';
import { promptsPicker, type Picker } from './prompt.js';
import { loadCatalog, type CatalogSkill } from './catalog.js';
import { resolveSkillsRoot, resolveCommandsRoot } from './source.js';
import { loadCommands, computeCommandPlan, applyCommand, planCommandUninstall } from './commands.js';
import {
  MANIFEST_DIR,
  addSkills,
  effectiveSkillMode,
  manifestPath,
  readManifest,
  removeManifest,
  removeSkills,
  writeManifest,
  type Manifest,
  type ManifestSkill,
} from './manifest.js';
import { VERSION } from '../version.js';

export type SkillAction = 'install' | 'update' | 'uninstall';

export interface SkillRunOptions {
  action?: SkillAction;
  global?: boolean;
  local?: boolean;
  link?: boolean;
  copy?: boolean;
  agent?: string[];
  /** Explicit skill names from positional args. */
  skills?: string[];
  /** Install/uninstall every catalog skill without prompting. */
  all?: boolean;
  check?: boolean;
  force?: boolean;
  yes?: boolean;
  output?: 'text' | 'json';
}

export interface SkillRunDeps {
  ctx: PathCtx;
  fs: SkillFs;
  picker: Picker;
  catalog: CatalogSkill[];
  log: (msg: string) => void;
  /** Whether we may prompt (a real TTY). Tests pass false or a scripted picker. */
  interactive: boolean;
  /** Bundled slash-commands root. Defaults to the package's commands/ dir. */
  commandsRoot?: string;
}

export interface SkillRunResult {
  action: SkillAction;
  scope: SkillScope;
  mode: SkillMode;
  plan: PlanEntry[];
  applied: PlanEntry[];
  drift: boolean;
  cancelled: boolean;
  exitCode: number;
}

const INTERACTIVE_JSON_CONFIRM_ERROR =
  'Confirmation required in interactive JSON mode; pass --yes to apply or --check to inspect the plan.';

/** Build real deps for the CLI; tests inject their own. */
export function defaultDeps(opts: SkillRunOptions): SkillRunDeps {
  const fs = nodeFs();
  const catalog = loadCatalog(fs, resolveSkillsRoot(process.env));
  return {
    ctx: { home: homedir(), cwd: process.cwd(), env: process.env },
    fs,
    picker: promptsPicker(),
    catalog,
    log: (m) => console.log(m),
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY) && !opts.yes,
    commandsRoot: resolveCommandsRoot(process.env),
  };
}

function resolveScope(opts: SkillRunOptions): SkillScope {
  return opts.local ? 'local' : 'global';
}

function resolveAgentsFromNames(names: string[]): AgentEntry[] {
  const out: AgentEntry[] = [];
  const seen = new Set<string>();
  for (const n of names) {
    const a = agentByName(n);
    if (!a) {
      throw new Error(`unknown agent "${n}". Known: ${AGENT_REGISTRY.map((x) => x.name).join(', ')}`);
    }
    if (seen.has(a.name)) continue;
    seen.add(a.name);
    out.push(a);
  }
  return out;
}

/** Resolve requested skill names against the catalog (errors on unknowns, deduplicates repeats). */
function resolveSkillsFromNames(names: string[], catalog: CatalogSkill[]): CatalogSkill[] {
  const out: CatalogSkill[] = [];
  const seen = new Set<string>();
  for (const n of names) {
    const s = catalog.find((c) => c.name === n);
    if (!s) {
      throw new Error(`unknown skill "${n}". Run "aistacks install --help" or omit to pick interactively.`);
    }
    if (seen.has(s.name)) continue;
    seen.add(s.name);
    out.push(s);
  }
  return out;
}

function applyEntry(entry: PlanEntry, fs: SkillFs, localCwd?: string): void {
  if (localCwd) {
    if (entry.op === 'write') {
      // entry.path is <skillsDir>/<skill>/SKILL.md; assert on <skillsDir> so a leaf
      // per-skill symlink can be safely unlinked (not followed) when replacing with a copy.
      assertLocalContainment(fs, localCwd, dirname(dirname(entry.path)));
    } else if (entry.op === 'symlink') {
      assertLocalContainment(fs, localCwd, dirname(entry.path));
      if (entry.linkTarget) assertLocalContainment(fs, localCwd, dirname(entry.linkTarget));
    } else if (entry.op === 'remove') {
      assertLocalContainment(fs, localCwd, dirname(entry.path));
    }
  }
  if (entry.op === 'write') {
    const parent = dirname(entry.path);
    const parentKind = fs.lstatKind(parent);
    if (parentKind === 'symlink' || parentKind === 'file') {
      fs.rm(parent); // replace symlink or regular file at skillDir so mkdirp/writeText succeeds
    }
    if (fs.lstatKind(entry.path) === 'dir') {
      fs.rm(entry.path);
    }
    fs.writeText(entry.path, entry.sourceText ?? '');
  } else if (entry.op === 'symlink' && entry.linkTarget) {
    fs.symlinkDir(entry.linkTarget, entry.path);
  } else if (entry.op === 'remove') {
    fs.rm(entry.path);
  }
}

function assertLocalDirsSafe(
  fs: SkillFs,
  ctx: PathCtx,
  skillDirs: Iterable<string>,
  cmdDirs: Iterable<string> = [],
): void {
  for (const dir of skillDirs) {
    assertLocalContainment(fs, ctx.cwd, dir);
    assertLocalContainment(fs, ctx.cwd, join(dir, MANIFEST_DIR));
    assertLocalContainment(fs, ctx.cwd, manifestPath(dir));
  }
  for (const dir of cmdDirs) {
    assertLocalContainment(fs, ctx.cwd, dir);
  }
}

function handleContainmentError(
  err: LocalContainmentError,
  action: SkillAction,
  scope: SkillScope,
  mode: SkillMode,
  opts: SkillRunOptions,
  log: (msg: string) => void,
): SkillRunResult {
  if (opts.output === 'json') {
    log(JSON.stringify({ action, scope, mode, error: err.message, plan: [], applied: false }, null, 2));
  } else {
    log(`Error: ${err.message}`);
  }
  return base(action, scope, mode, [], [], false, false, 1);
}

function statusGlyph(s: PlanEntry['status']): string {
  return s === 'create' ? '+' : s === 'update' ? '~' : s === 'blocked' ? '!' : '=';
}

/** Verb shown per entry: reflects the operation, with up-to-date as a quiet "ok". */
function entryVerb(e: PlanEntry): string {
  if (e.status === 'up-to-date') return 'ok';
  if (e.status === 'blocked') return 'skip';
  if (e.op === 'symlink') return 'link';
  if (e.op === 'remove') return 'remove';
  return 'write';
}

function renderPlan(plan: PlanEntry[], log: (m: string) => void): void {
  for (const e of plan) {
    const who = e.agent && e.agent !== '(shared)' ? `${e.label}: ` : '';
    const reason = e.reason ? ` (${e.reason})` : '';
    log(`  ${statusGlyph(e.status)} ${entryVerb(e)} ${who}${e.path}${reason}`);
  }
}

interface UnitPlan {
  mode: SkillMode;
  entries: PlanEntry[];
}

function entryManifestTarget(
  e: PlanEntry,
  mode: SkillMode,
  sharedDir: string,
): { dir: string; mode: SkillMode; skill: ManifestSkill } | null {
  if (e.status === 'blocked') return null;
  if (mode === 'copy') {
    return { dir: dirname(dirname(e.path)), mode: 'copy', skill: { name: e.skill, family: e.family } };
  }
  if (e.agent === '(shared)') {
    return { dir: dirname(dirname(e.path)), mode: 'link', skill: { name: e.skill, family: e.family } };
  }
  if (e.linkTarget) {
    return { dir: dirname(e.path), mode: 'link', skill: { name: e.skill, family: e.family } };
  }
  if (dirname(e.path) === sharedDir) {
    // An agent that reads sharedDir directly (e.g. cline/zed globally or
    // codex/antigravity locally) was explicitly targeted in link mode:
    // record this skill in sharedDir as 'copy' so uninstalling a symlinked
    // agent never garbage-collects it out from under the shared-dir agent.
    return { dir: sharedDir, mode: 'copy', skill: { name: e.skill, family: e.family } };
  }
  return null;
}
/**
 * Derive per-directory succeeded skills (status 'create' | 'update' | 'up-to-date',
 * NEVER 'blocked') with each skill's effective mode from the planned entries. In
 * link mode, records both the shared directory and every touched agent directory
 * so uninstall can clean symlinks and scope `--agent` accurately.
 */
function collectSucceededByDir(
  unitPlans: UnitPlan[],
  sharedDir: string,
): Map<string, ManifestSkill[]> {
  const byDir = new Map<string, Map<string, ManifestSkill>>();
  const record = (dir: string, mode: SkillMode, skill: ManifestSkill) => {
    let bucket = byDir.get(dir);
    if (!bucket) {
      bucket = new Map();
      byDir.set(dir, bucket);
    }
    const prev = bucket.get(skill.name);
    // On sharedDir, never downgrade a skill recorded as 'copy' (direct shared-dir
    // agent ownership) to 'link' within the same run.
    const skillMode: SkillMode =
      dir === sharedDir && prev?.mode === 'copy' && mode === 'link' ? 'copy' : mode;
    bucket.set(skill.name, { name: skill.name, family: skill.family, mode: skillMode });
  };

  for (const { mode, entries } of unitPlans) {
    const blockedSharedSkills =
      mode === 'link'
        ? new Set(entries.filter((e) => e.agent === '(shared)' && e.status === 'blocked').map((e) => e.skill))
        : null;
    for (const e of entries) {
      if (blockedSharedSkills?.has(e.skill) && (e.linkTarget || dirname(e.path) === sharedDir)) continue;
      const target = entryManifestTarget(e, mode, sharedDir);
      if (target) record(target.dir, target.mode, target.skill);
    }
  }

  const out = new Map<string, ManifestSkill[]>();
  for (const [dir, skills] of byDir) {
    out.set(dir, [...skills.values()]);
  }
  return out;
}

function syncDirManifest(
  fs: SkillFs,
  dir: string,
  rawSkills: ManifestSkill[],
  sharedDir: string,
  localCwd: string | undefined,
  onlyIfMissingOrIncomplete: boolean,
): void {
  if (rawSkills.length === 0) return;
  if (localCwd) {
    assertLocalContainment(fs, localCwd, join(dir, MANIFEST_DIR));
    assertLocalContainment(fs, localCwd, manifestPath(dir));
  }
  const existing = readManifest(fs, dir);
  const existingByName = new Map(existing?.skills.map((s) => [s.name, s]) ?? []);

  // Preserve existing copy-mode ownership for any skill on sharedSkillsDir
  // (e.g. cline/zed globally or codex/antigravity locally) so a subsequent
  // --link install for another agent never downgrades that skill to 'link'.
  const skills: ManifestSkill[] = rawSkills.map((s) => {
    const incomingMode: SkillMode = s.mode ?? 'copy';
    if (dir === sharedDir && incomingMode === 'link' && existing) {
      const prev = existingByName.get(s.name);
      if (prev && effectiveSkillMode(existing, prev) === 'copy') {
        return { name: s.name, family: s.family, mode: 'copy' };
      }
    }
    return { name: s.name, family: s.family, mode: incomingMode };
  });

  const mergedModes = new Map<string, SkillMode>();
  if (existing) {
    for (const s of existing.skills) {
      mergedModes.set(s.name, effectiveSkillMode(existing, s));
    }
  }
  for (const s of skills) {
    mergedModes.set(s.name, s.mode ?? 'copy');
  }
  const distinctModes = new Set(mergedModes.values());
  const topMode: SkillMode =
    distinctModes.size === 1 ? [...distinctModes][0]! : (existing?.mode ?? skills[0]!.mode ?? 'copy');

  if (onlyIfMissingOrIncomplete && existing) {
    const complete =
      existing.mode === topMode &&
      skills.every((s) => {
        const prev = existingByName.get(s.name);
        return prev !== undefined && effectiveSkillMode(existing, prev) === (s.mode ?? topMode);
      });
    if (complete) return;
  }
  const next = addSkills(existing, VERSION, topMode, skills);
  writeManifest(fs, dir, next);
}

function syncManifests(
  fs: SkillFs,
  succeededByDir: Map<string, ManifestSkill[]>,
  sharedDir: string,
  localCwd: string | undefined,
  onlyIfMissingOrIncomplete: boolean,
): void {
  for (const [dir, rawSkills] of succeededByDir) {
    syncDirManifest(fs, dir, rawSkills, sharedDir, localCwd, onlyIfMissingOrIncomplete);
  }
}

interface UpdateUnit {
  dir: string;
  agents: AgentEntry[];
  mode: SkillMode;
  skills: CatalogSkill[];
}

function groupAgentsByDir(
  agents: AgentEntry[],
  scope: SkillScope,
  ctx: PathCtx,
): Array<{ dir: string; agents: AgentEntry[] }> {
  const groups = new Map<string, AgentEntry[]>();
  for (const a of agents) {
    const dir = skillsDirFor(a, scope, ctx);
    const list = groups.get(dir);
    if (list) list.push(a);
    else groups.set(dir, [a]);
  }
  return [...groups.entries()].map(([dir, list]) => ({ dir, agents: list }));
}

async function runUpdate(
  opts: SkillRunOptions,
  deps: SkillRunDeps,
  scope: SkillScope,
): Promise<SkillRunResult> {
  const action: SkillAction = 'update';
  const { ctx, fs, catalog, log } = deps;
  const requestedAgents = opts.agent?.length ? resolveAgentsFromNames(opts.agent) : AGENT_REGISTRY;
  const requestedSkillFilter = opts.skills?.length
    ? new Set(resolveSkillsFromNames(opts.skills, catalog).map((s) => s.name))
    : null;
  const explicitMode: SkillMode | undefined = opts.link ? 'link' : opts.copy ? 'copy' : undefined;
  const sharedDir = sharedSkillsDir(ctx, scope);
  const catalogByName = new Map(catalog.map((s) => [s.name, s]));

  const resolveByMode = (manifest: Manifest): Array<{ mode: SkillMode; skills: CatalogSkill[] }> => {
    if (explicitMode) {
      const skills: CatalogSkill[] = [];
      for (const ms of manifest.skills) {
        if (requestedSkillFilter && !requestedSkillFilter.has(ms.name)) continue;
        const skill = catalogByName.get(ms.name);
        if (skill) skills.push(skill);
      }
      return skills.length > 0 ? [{ mode: explicitMode, skills }] : [];
    }
    const copySkills: CatalogSkill[] = [];
    const linkSkills: CatalogSkill[] = [];
    for (const ms of manifest.skills) {
      if (requestedSkillFilter && !requestedSkillFilter.has(ms.name)) continue;
      const skill = catalogByName.get(ms.name);
      if (!skill) continue;
      if (effectiveSkillMode(manifest, ms) === 'link') linkSkills.push(skill);
      else copySkills.push(skill);
    }
    const out: Array<{ mode: SkillMode; skills: CatalogSkill[] }> = [];
    if (copySkills.length > 0) out.push({ mode: 'copy', skills: copySkills });
    if (linkSkills.length > 0) out.push({ mode: 'link', skills: linkSkills });
    return out;
  };

  try {
    const groups = groupAgentsByDir(requestedAgents, scope, ctx);
    const nonSharedGroups = groups.filter((g) => g.dir !== sharedDir);
    const sharedDirGroup = groups.find((g) => g.dir === sharedDir);
    const scanSharedDir = !opts.agent?.length || Boolean(sharedDirGroup);

    if (scope === 'local') {
      const scanDirs = new Set<string>(nonSharedGroups.map((g) => g.dir));
      if (scanSharedDir || explicitMode === 'link') scanDirs.add(sharedDir);
      assertLocalDirsSafe(fs, ctx, scanDirs);
    }

    const units: UpdateUnit[] = [];
    const alreadyUpdatedInShared = new Set<string>();

    for (const g of nonSharedGroups) {
      const manifest = readManifest(fs, g.dir);
      if (!manifest || manifest.skills.length === 0) continue;
      for (const { mode: unitMode, skills } of resolveByMode(manifest)) {
        if (unitMode === 'link') {
          for (const s of skills) alreadyUpdatedInShared.add(s.name);
        }
        units.push({ dir: g.dir, agents: g.agents, mode: unitMode, skills });
      }
    }

    if (scanSharedDir) {
      const sharedManifest = readManifest(fs, sharedDir);
      if (sharedManifest && sharedManifest.skills.length > 0) {
        const defaultSharedAgents =
          sharedDirGroup?.agents ??
          AGENT_REGISTRY.filter((a) => skillsDirFor(a, scope, ctx) === sharedDir);
        for (const { mode: unitMode, skills } of resolveByMode(sharedManifest)) {
          const sharedSkills =
            !opts.agent?.length && unitMode === 'link'
              ? skills.filter((s) => !alreadyUpdatedInShared.has(s.name))
              : skills;
          if (sharedSkills.length === 0) continue;
          const sharedAgents = unitMode === 'link' ? [] : defaultSharedAgents;
          units.push({ dir: sharedDir, agents: sharedAgents, mode: unitMode, skills: sharedSkills });
        }
      }
    }

    if (units.length === 0) {
      const reportMode: SkillMode = explicitMode ?? 'copy';
      if (opts.output === 'json') {
        log(
          JSON.stringify(
            { action, scope, mode: reportMode, plan: [], commands: [], drift: false, applied: false },
            null,
            2,
          ),
        );
      } else {
        log('Nothing installed to update.');
      }
      return base(action, scope, reportMode, [], [], false, false, 0);
    }

    const touchedAgents: AgentEntry[] = [];
    const seenAgentNames = new Set<string>();
    for (const u of units) {
      for (const a of u.agents) {
        if (seenAgentNames.has(a.name)) continue;
        seenAgentNames.add(a.name);
        touchedAgents.push(a);
      }
    }

    if (scope === 'local') {
      const extraSkillDirs = new Set<string>();
      if (units.some((u) => u.mode === 'link')) extraSkillDirs.add(sharedDir);
      const cmdDirs = touchedAgents
        .map((a) => commandsDirFor(a, scope, ctx))
        .filter((d): d is string => Boolean(d));
      assertLocalDirsSafe(fs, ctx, extraSkillDirs, cmdDirs);
    }

    const unitPlans: UnitPlan[] = [];
    const combinedPlan: PlanEntry[] = [];
    const seenFilePaths = new Set<string>();

    for (const u of units) {
      const entries = computeInstallPlan({
        agents: u.agents,
        mode: u.mode,
        scope,
        ctx,
        fs,
        skills: u.skills,
        force: opts.force ?? false,
      });
      unitPlans.push({ mode: u.mode, entries });
      for (const e of entries) {
        // Deduplicate shared target writes across multiple link-mode agents (or
        // mixed link + shared-dir copy updates targeting the same shared file).
        if (e.agent === '(shared)' || dirname(dirname(e.path)) === sharedDir) {
          if (seenFilePaths.has(e.path)) continue;
          seenFilePaths.add(e.path);
        }
        combinedPlan.push(e);
      }
    }

    const modes = new Set(units.map((u) => u.mode));
    const reportMode: SkillMode = explicitMode ?? (modes.size === 1 ? [...modes][0]! : units[0]!.mode);
    const modeLabel = modes.size > 1 ? 'mixed' : reportMode;
    const uniqueSkills = new Map<string, CatalogSkill>();
    const selectedSkillsByAgent = new Map<string, Set<string>>();
    for (const u of units) {
      for (const s of u.skills) uniqueSkills.set(s.name, s);
      for (const a of u.agents) {
        let set = selectedSkillsByAgent.get(a.name);
        if (!set) {
          set = new Set<string>();
          selectedSkillsByAgent.set(a.name, set);
        }
        for (const s of u.skills) set.add(s.name);
      }
    }

    return await finishInstall(
      combinedPlan,
      unitPlans,
      action,
      scope,
      reportMode,
      modeLabel,
      touchedAgents,
      [...uniqueSkills.values()],
      selectedSkillsByAgent,
      opts,
      deps,
    );
  } catch (err) {
    if (err instanceof LocalContainmentError) {
      return handleContainmentError(err, action, scope, explicitMode ?? 'copy', opts, log);
    }
    throw err;
  }
}

export async function runSkill(opts: SkillRunOptions, deps: SkillRunDeps): Promise<SkillRunResult> {
  const action = opts.action ?? 'install';
  const scope = resolveScope(opts);
  const initialMode: SkillMode = opts.link ? 'link' : 'copy';
  const { ctx, fs, picker, catalog, log } = deps;
  const localCwd = scope === 'local' ? ctx.cwd : undefined;

  if (opts.output !== undefined && opts.output !== 'text' && opts.output !== 'json') {
    log(`Error: Invalid --output format "${String(opts.output)}". Expected "text" or "json".`);
    return base(action, scope, initialMode, [], [], false, false, 1);
  }
  if (opts.global && opts.local) {
    const msg = 'Conflicting flags: cannot combine --global and --local.';
    if (opts.output === 'json') {
      log(JSON.stringify({ action, scope, mode: initialMode, error: msg, plan: [], applied: false }, null, 2));
    } else {
      log(`Error: ${msg}`);
    }
    return base(action, scope, initialMode, [], [], false, false, 1);
  }
  if (opts.copy && opts.link) {
    const msg = 'Conflicting flags: cannot combine --copy and --link.';
    if (opts.output === 'json') {
      log(JSON.stringify({ action, scope, mode: initialMode, error: msg, plan: [], applied: false }, null, 2));
    } else {
      log(`Error: ${msg}`);
    }
    return base(action, scope, initialMode, [], [], false, false, 1);
  }

  if (action === 'uninstall') {
    const agents = opts.agent?.length ? resolveAgentsFromNames(opts.agent) : undefined;
    const skills = opts.skills?.length ? [...new Set(opts.skills)] : undefined;
    try {
      if (scope === 'local') {
        const targetAgents = agents ?? AGENT_REGISTRY;
        const skillDirs = new Set<string>(targetAgents.map((a) => skillsDirFor(a, scope, ctx)));
        if (!agents) skillDirs.add(sharedSkillsDir(ctx, scope));
        const cmdDirs = targetAgents
          .map((a) => commandsDirFor(a, scope, ctx))
          .filter((d): d is string => Boolean(d));
        assertLocalDirsSafe(fs, ctx, skillDirs, cmdDirs);
      }
      const plan = computeUninstallPlan({ scope, ctx, fs, agents, skills });
      // Remove matching bundled commands when uninstalling named skills, or scan
      // for all marker-owned commands on a full (unfiltered) uninstall.
      const cmdRemovals = planCommandUninstall(
        agents ?? AGENT_REGISTRY,
        scope,
        ctx,
        fs,
        skills,
      );
      if (plan.length === 0 && cmdRemovals.length === 0) {
        if (!opts.check) pruneManifests(fs, scope, ctx, agents, skills, []);
        if (opts.output === 'json') {
          log(
            JSON.stringify(
              { action, scope, plan, commands: cmdRemovals, drift: false, applied: false, cancelled: false },
              null,
              2,
            ),
          );
        } else {
          log('Nothing to uninstall.');
        }
        return base(action, scope, 'copy', plan, [], false, false, 0);
      }
      if (opts.output !== 'json') {
        log('Will remove these AI Stacks skills:');
        renderPlan(plan, log);
        for (const c of cmdRemovals) log(`  - remove ${c.label}: ${c.path} (/${c.command})`);
      }
      if (opts.check) {
        if (opts.output === 'json') {
          log(
            JSON.stringify(
              { action, scope, plan, commands: cmdRemovals, drift: true, applied: false, cancelled: false },
              null,
              2,
            ),
          );
        }
        return base(action, scope, 'copy', plan, [], true, false, 1);
      }
      const total = plan.length + cmdRemovals.length;
      if (deps.interactive && !opts.yes) {
        if (opts.output === 'json') {
          log(
            JSON.stringify(
              {
                action,
                scope,
                plan,
                commands: cmdRemovals,
                drift: true,
                applied: false,
                cancelled: false,
                error: INTERACTIVE_JSON_CONFIRM_ERROR,
              },
              null,
              2,
            ),
          );
          return base(action, scope, 'copy', plan, [], true, false, 1);
        }
        if (!(await picker.confirm(`Remove ${total} install(s)?`))) {
          return base(action, scope, 'copy', plan, [], true, true, 0);
        }
      }
      const sharedDir = sharedSkillsDir(ctx, scope);
      const targetedSharedDir = Boolean(agents?.some((a) => skillsDirFor(a, scope, ctx) === sharedDir));
      const onlySkills = skills && skills.length > 0 ? new Set(skills) : null;
      const pruneCtx = { sharedDir, targetedSharedDir, onlySkills };

      const pendingByDir = new Map<string, number>();
      for (const e of plan) {
        const dir = dirname(e.path);
        pendingByDir.set(dir, (pendingByDir.get(dir) ?? 0) + 1);
      }
      const removedByDir = new Map<string, Set<string>>();
      const dirtyDirs = new Set<string>();
      const prunedDirs = new Set<string>();
      let failed = false;
      try {
        for (const e of plan) {
          applyEntry(e, fs, localCwd);
          const dir = dirname(e.path);
          let set = removedByDir.get(dir);
          if (!set) {
            set = new Set<string>();
            removedByDir.set(dir, set);
          }
          set.add(e.skill);
          dirtyDirs.add(dir);

          const remaining = (pendingByDir.get(dir) ?? 1) - 1;
          pendingByDir.set(dir, remaining);
          if (remaining === 0) {
            pruneDirManifest(fs, scope, ctx, dir, set, pruneCtx);
            dirtyDirs.delete(dir);
            prunedDirs.add(dir);
          }
        }
        for (const c of cmdRemovals) {
          if (localCwd) assertLocalContainment(fs, localCwd, dirname(c.path));
          fs.rm(c.path);
        }
      } catch (err) {
        failed = true;
        throw err;
      } finally {
        if (failed) {
          for (const dir of dirtyDirs) {
            const set = removedByDir.get(dir);
            if (!set || set.size === 0) continue;
            try {
              pruneDirManifest(fs, scope, ctx, dir, set, pruneCtx);
            } catch {
              /* preserve original uninstall error */
            }
          }
        } else {
          pruneManifests(fs, scope, ctx, agents, skills, plan, prunedDirs);
        }
      }
      if (opts.output === 'json') {
        log(
          JSON.stringify(
            { action, scope, plan, commands: cmdRemovals, drift: true, applied: true, cancelled: false },
            null,
            2,
          ),
        );
      } else {
        log(`Removed ${total} install(s).`);
      }
      return base(action, scope, 'copy', plan, plan, true, false, 0);
    } catch (err) {
      if (err instanceof LocalContainmentError) {
        return handleContainmentError(err, action, scope, 'copy', opts, log);
      }
      throw err;
    }
  }

  if (catalog.length === 0) {
    const mode: SkillMode = opts.link ? 'link' : 'copy';
    const msg = 'No skills found in skills source. Check AISTACKS_SKILLS_SOURCE or reinstall aistacks.';
    if (opts.output === 'json') {
      log(JSON.stringify({ action, scope, mode, error: msg, plan: [], applied: false }, null, 2));
    } else {
      log(`Error: ${msg}`);
    }
    return base(action, scope, mode, [], [], false, false, 1);
  }

  if (action === 'update') {
    return await runUpdate(opts, deps, scope);
  }

  // install
  let mode: SkillMode = opts.link ? 'link' : 'copy';

  // Choose skills.
  let skills: CatalogSkill[];
  const canPrompt = deps.interactive && !opts.yes && !opts.check && opts.output !== 'json';
  if (opts.skills?.length) {
    skills = resolveSkillsFromNames(opts.skills, catalog);
  } else if (opts.all || !canPrompt) {
    skills = catalog;
  } else {
    const pickedSkills = await picker.selectSkills(catalog);
    if (!pickedSkills || pickedSkills.length === 0) {
      if (opts.output !== 'json') log('No skills selected; nothing to do.');
      return base(action, scope, mode, [], [], false, true, 0);
    }
    skills = pickedSkills;
  }

  // Choose agents.
  let agents: AgentEntry[];
  if (opts.agent?.length) {
    agents = resolveAgentsFromNames(opts.agent);
  } else if (canPrompt && !opts.all) {
    const picked = await picker.selectAgents(detectAgents(ctx, fs), AGENT_REGISTRY);
    if (!picked || picked.length === 0) {
      if (opts.output !== 'json') log('No agents selected; nothing to do.');
      return base(action, scope, mode, [], [], false, true, 0);
    }
    agents = picked;
  } else {
    agents = defaultAgents(ctx, fs);
  }

  // Choose mode (copy vs link) when interactive and not fixed by flags.
  if (canPrompt && !opts.all && !opts.link && !opts.copy) {
    const m = await picker.selectMode(mode);
    if (!m) return base(action, scope, mode, [], [], false, true, 0);
    mode = m;
  }

  try {
    if (scope === 'local') {
      const skillDirs = new Set<string>(agents.map((a) => skillsDirFor(a, scope, ctx)));
      if (mode === 'link') skillDirs.add(sharedSkillsDir(ctx, scope));
      const cmdDirs = agents
        .map((a) => commandsDirFor(a, scope, ctx))
        .filter((d): d is string => Boolean(d));
      assertLocalDirsSafe(fs, ctx, skillDirs, cmdDirs);
    }
    const plan = computeInstallPlan({ agents, mode, scope, ctx, fs, skills, force: opts.force ?? false });
    const skillNameSet = new Set(skills.map((s) => s.name));
    const selectedSkillsByAgent = new Map(agents.map((a) => [a.name, skillNameSet]));
    return await finishInstall(
      plan,
      [{ mode, entries: plan }],
      action,
      scope,
      mode,
      mode,
      agents,
      skills,
      selectedSkillsByAgent,
      opts,
      deps,
    );
  } catch (err) {
    if (err instanceof LocalContainmentError) {
      return handleContainmentError(err, action, scope, mode, opts, log);
    }
    throw err;
  }
}

async function finishInstall(
  plan: PlanEntry[],
  unitPlans: UnitPlan[],
  action: SkillAction,
  scope: SkillScope,
  mode: SkillMode,
  modeLabel: string,
  agents: AgentEntry[],
  skills: CatalogSkill[],
  selectedSkillsByAgent: ReadonlyMap<string, ReadonlySet<string>>,
  opts: SkillRunOptions,
  deps: SkillRunDeps,
): Promise<SkillRunResult> {
  const { fs, picker, log } = deps;

  // Slash commands for agents that support them (coupled to matching skill name).
  const commands = loadCommands(fs, deps.commandsRoot ?? resolveCommandsRoot(deps.ctx.env));
  const commandPlan = computeCommandPlan({
    agents,
    scope,
    ctx: deps.ctx,
    fs,
    commands,
    force: opts.force ?? false,
    selectedSkillsByAgent,
  });
  const cmdActionable = commandPlan.filter((e) => e.status === 'create' || e.status === 'update');
  const cmdBlocked = commandPlan.filter((e) => e.status === 'blocked');

  const drift =
    plan.some((e) => e.status === 'create' || e.status === 'update') || cmdActionable.length > 0;
  const blocked = plan.filter((e) => e.status === 'blocked');
  const anyBlocked = blocked.length + cmdBlocked.length;

  if (opts.output !== 'json') {
    log(`AI Stacks skills (${skills.length} skill(s), ${modeLabel}, ${scope})`);
    renderPlan(plan, log);
    for (const b of blocked) log(`  blocked: ${b.path} ${b.reason ?? ''}`.trimEnd());
    for (const c of commandPlan) {
      if (c.status === 'up-to-date') continue;
      const g = c.status === 'create' ? '+' : c.status === 'update' ? '~' : '!';
      log(`  ${g} command ${c.label}: ${c.path} (/${c.command})${c.reason ? ` (${c.reason})` : ''}`);
    }
  }

  // --check / --dry-run: report drift, never write. Exit 1 if anything is out of date.
  if (opts.check) {
    const hasDrift = drift || anyBlocked > 0;
    if (opts.output === 'json') {
      log(
        JSON.stringify(
          { action, scope, mode, plan, commands: commandPlan, drift: hasDrift, applied: false, cancelled: false },
          null,
          2,
        ),
      );
    } else {
      log(hasDrift ? 'Out of date.' : 'Up to date.');
    }
    return base(action, scope, mode, plan, [], hasDrift, false, hasDrift ? 1 : 0);
  }

  const created = plan.filter((e) => e.status === 'create').length;
  const updated = plan.filter((e) => e.status === 'update').length;
  const upToDate = plan.filter((e) => e.status === 'up-to-date').length;
  const localCwd = scope === 'local' ? deps.ctx.cwd : undefined;
  const sharedDir = sharedSkillsDir(deps.ctx, scope);
  const succeededByDir = collectSucceededByDir(unitPlans, sharedDir);
  const blockedSharedSkills = new Set(
    plan.filter((e) => e.agent === '(shared)' && e.status === 'blocked').map((e) => e.skill),
  );

  const actionable = plan.filter(
    (e) => (e.op === 'write' || e.op === 'symlink') && !(e.op === 'symlink' && blockedSharedSkills.has(e.skill)),
  );
  if (actionable.length === 0 && cmdActionable.length === 0) {
    // Ensure manifests exist/are complete for non-blocked up-to-date skills.
    syncManifests(fs, succeededByDir, sharedDir, localCwd, true);
    const hasDrift = anyBlocked > 0;
    if (opts.output === 'json') {
      log(
        JSON.stringify(
          { action, scope, mode, plan, commands: commandPlan, drift: hasDrift, applied: false, cancelled: false },
          null,
          2,
        ),
      );
    } else if (hasDrift) {
      log(`${created} installed, ${updated} updated, ${upToDate} up to date, ${anyBlocked} blocked.`);
    } else {
      log('Already up to date.');
    }
    return base(action, scope, mode, plan, [], hasDrift, false, hasDrift ? 1 : 0);
  }

  if (deps.interactive && !opts.yes) {
    if (opts.output === 'json') {
      log(
        JSON.stringify(
          {
            action,
            scope,
            mode,
            plan,
            commands: commandPlan,
            drift: drift || anyBlocked > 0,
            applied: false,
            cancelled: false,
            error: INTERACTIVE_JSON_CONFIRM_ERROR,
          },
          null,
          2,
        ),
      );
      return base(action, scope, mode, plan, [], drift || anyBlocked > 0, false, 1);
    }
    const ok = await picker.confirm(`Apply ${actionable.length + cmdActionable.length} change(s)?`);
    if (!ok) return base(action, scope, mode, plan, [], drift, true, 0);
  }

  const entryModes = new WeakMap<PlanEntry, SkillMode>();
  for (const u of unitPlans) {
    for (const e of u.entries) entryModes.set(e, u.mode);
  }

  const pendingByDir = new Map<string, number>();
  for (const e of actionable) {
    const target = entryManifestTarget(e, entryModes.get(e) ?? mode, sharedDir);
    if (!target) continue;
    pendingByDir.set(target.dir, (pendingByDir.get(target.dir) ?? 0) + 1);
  }

  const appliedByDir = new Map<string, Map<string, ManifestSkill>>();
  const dirtyDirs = new Set<string>();
  const flushedDirs = new Set<string>();
  let failed = false;

  try {
    for (const e of actionable) {
      applyEntry(e, fs, localCwd);
      const target = entryManifestTarget(e, entryModes.get(e) ?? mode, sharedDir);
      if (!target) continue;
      let bucket = appliedByDir.get(target.dir);
      if (!bucket) {
        bucket = new Map();
        appliedByDir.set(target.dir, bucket);
      }
      const prev = bucket.get(target.skill.name);
      const skillMode: SkillMode =
        target.dir === sharedDir && prev?.mode === 'copy' && target.mode === 'link' ? 'copy' : target.mode;
      bucket.set(target.skill.name, { name: target.skill.name, family: target.skill.family, mode: skillMode });
      dirtyDirs.add(target.dir);

      const remaining = (pendingByDir.get(target.dir) ?? 1) - 1;
      pendingByDir.set(target.dir, remaining);
      if (remaining === 0) {
        // Flush this directory's manifest as soon as all its entries succeed.
        const fullSkills = succeededByDir.get(target.dir) ?? [...bucket.values()];
        syncDirManifest(fs, target.dir, fullSkills, sharedDir, localCwd, false);
        dirtyDirs.delete(target.dir);
        flushedDirs.add(target.dir);
      }
    }
    for (const c of cmdActionable) applyCommand(c, fs, localCwd);
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    if (failed) {
      // Flush manifests for any directories that had succeeded mutations before the error.
      for (const dir of dirtyDirs) {
        const bucket = appliedByDir.get(dir);
        if (!bucket || bucket.size === 0) continue;
        const planned = succeededByDir.get(dir);
        const plannedByName = planned ? new Map(planned.map((s) => [s.name, s])) : null;
        const skills = [...bucket.values()].map((s) => plannedByName?.get(s.name) ?? s);
        try {
          syncDirManifest(fs, dir, skills, sharedDir, localCwd, false);
        } catch {
          /* preserve original apply error */
        }
      }
    } else {
      // Record ONLY non-blocked succeeded skills for any remaining directories
      // (e.g., dirs that only had up-to-date skills).
      for (const [dir, skillsForDir] of succeededByDir) {
        if (flushedDirs.has(dir)) continue;
        syncDirManifest(fs, dir, skillsForDir, sharedDir, localCwd, false);
      }
    }
  }

  if (opts.output === 'json') {
    log(
      JSON.stringify(
        { action, scope, mode, plan, commands: commandPlan, drift: drift || anyBlocked > 0, applied: true, cancelled: false },
        null,
        2,
      ),
    );
  } else {
    const blockedNote = anyBlocked > 0 ? `, ${anyBlocked} blocked` : '';
    const cmdNote = cmdActionable.length ? `, ${cmdActionable.length} command(s)` : '';
    log(`${created} installed, ${updated} updated, ${upToDate} up to date${blockedNote}${cmdNote}.`);
  }
  return base(action, scope, mode, plan, actionable, drift || anyBlocked > 0, false, anyBlocked > 0 ? 1 : 0);
}

interface PruneContext {
  sharedDir: string;
  targetedSharedDir: boolean;
  onlySkills: Set<string> | null;
}

function pruneDirManifest(
  fs: SkillFs,
  scope: SkillScope,
  ctx: PathCtx,
  dir: string,
  removedSkills: Set<string>,
  pruneCtx: PruneContext,
): void {
  if (scope === 'local') {
    assertLocalContainment(fs, ctx.cwd, dir);
    assertLocalContainment(fs, ctx.cwd, join(dir, MANIFEST_DIR));
    assertLocalContainment(fs, ctx.cwd, manifestPath(dir));
  }
  const manifest = readManifest(fs, dir);
  if (!manifest) return;
  const drop = new Set<string>(removedSkills);
  for (const ms of manifest.skills) {
    if (!isSafeSkillName(ms.name)) continue;
    const skillDir = join(dir, ms.name);
    if (!isPathInside(skillDir, dir)) continue;
    if (fs.lstatKind(skillDir) === 'none') drop.add(ms.name);
  }
  let next = drop.size > 0 ? removeSkills(manifest, [...drop]) : manifest;
  let changed = drop.size > 0;

  // If a shared-dir agent (e.g. cline/codex) was explicitly uninstalled while
  // any remaining copy-mode skill in sharedDir was kept solely because other
  // agents still symlink to it, transition those skills from 'copy' to 'link'
  // so uninstalling the last symlink consumer later garbage-collects them.
  if (next && dir === pruneCtx.sharedDir && pruneCtx.targetedSharedDir && next.skills.length > 0) {
    let transitioned = false;
    const updatedSkills: ManifestSkill[] = next.skills.map((ms) => {
      const curMode = effectiveSkillMode(next!, ms);
      if (
        curMode === 'copy' &&
        (!pruneCtx.onlySkills || pruneCtx.onlySkills.has(ms.name)) &&
        hasRemainingSymlinkRef(ms.name, pruneCtx.sharedDir, new Set(), scope, ctx, fs)
      ) {
        transitioned = true;
        return { name: ms.name, family: ms.family, mode: 'link' };
      }
      return { name: ms.name, family: ms.family, mode: curMode };
    });
    if (transitioned) {
      const distinct = new Set(updatedSkills.map((s) => s.mode!));
      const nextMode: SkillMode = distinct.size === 1 ? [...distinct][0]! : next.mode;
      next = addSkills(null, next.version, nextMode, updatedSkills);
      changed = true;
    }
  }

  if (!changed) return;
  if (next) writeManifest(fs, dir, next);
  else removeManifest(fs, dir);
}

/**
 * After an uninstall, prune ONLY the skills removed from each specific directory,
 * plus any orphaned manifest entries whose skill dir is already missing ('none')
 * on disk. Deletes the manifest when empty.
 */
function pruneManifests(
  fs: SkillFs,
  scope: SkillScope,
  ctx: PathCtx,
  agents: AgentEntry[] | undefined,
  skillsFilter: string[] | undefined,
  removed: PlanEntry[],
  skipDirs: Set<string> = new Set(),
): void {
  const removedByDir = new Map<string, Set<string>>();
  for (const e of removed) {
    const dir = dirname(e.path);
    let set = removedByDir.get(dir);
    if (!set) {
      set = new Set<string>();
      removedByDir.set(dir, set);
    }
    set.add(e.skill);
  }

  const sharedDir = sharedSkillsDir(ctx, scope);
  const targetedSharedDir = Boolean(agents?.some((a) => skillsDirFor(a, scope, ctx) === sharedDir));
  const onlySkills = skillsFilter && skillsFilter.length > 0 ? new Set(skillsFilter) : null;
  const pruneCtx: PruneContext = { sharedDir, targetedSharedDir, onlySkills };

  const dirs = new Set<string>();
  for (const a of agents ?? AGENT_REGISTRY) dirs.add(skillsDirFor(a, scope, ctx));
  if (!agents) dirs.add(sharedDir);
  for (const dir of removedByDir.keys()) dirs.add(dir);

  for (const dir of dirs) {
    if (skipDirs.has(dir)) continue;
    pruneDirManifest(fs, scope, ctx, dir, removedByDir.get(dir) ?? new Set(), pruneCtx);
  }
}

function base(
  action: SkillAction,
  scope: SkillScope,
  mode: SkillMode,
  plan: PlanEntry[],
  applied: PlanEntry[],
  drift: boolean,
  cancelled: boolean,
  exitCode: number,
): SkillRunResult {
  return { action, scope, mode, plan, applied, drift, cancelled, exitCode };
}
