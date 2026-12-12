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
import { assertLocalContainment, LocalContainmentError, nodeFs, type SkillFs } from './fsFacade.js';
import {
  computeInstallPlan,
  computeUninstallPlan,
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
  manifestPath,
  readManifest,
  removeManifest,
  removeSkills,
  writeManifest,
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
  return names.map((n) => {
    const a = agentByName(n);
    if (!a) {
      throw new Error(`unknown agent "${n}". Known: ${AGENT_REGISTRY.map((x) => x.name).join(', ')}`);
    }
    return a;
  });
}

/** Resolve requested skill names against the catalog (errors on unknowns). */
function resolveSkillsFromNames(names: string[], catalog: CatalogSkill[]): CatalogSkill[] {
  return names.map((n) => {
    const s = catalog.find((c) => c.name === n);
    if (!s) {
      throw new Error(`unknown skill "${n}". Run "aistacks install --help" or omit to pick interactively.`);
    }
    return s;
  });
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
    if (fs.lstatKind(parent) === 'symlink') fs.rm(parent); // convert a shared symlink into a real copy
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
    log(JSON.stringify({ action, scope, mode, error: err.message, plan: [], applied: [] }, null, 2));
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

/**
 * The set of skills-directories an install touches, with the manifest records to
 * write into each. In copy mode that is each agent's dir; in link mode the
 * shared dir holds the real copies (so the manifest lives there).
 */
function manifestTargets(
  agents: AgentEntry[],
  mode: SkillMode,
  scope: SkillScope,
  ctx: PathCtx,
): string[] {
  if (mode === 'link') return [sharedSkillsDir(ctx, scope)];
  const dirs = new Set<string>();
  for (const a of agents) dirs.add(skillsDirFor(a, scope, ctx));
  return [...dirs];
}

function updateManifests(
  fs: SkillFs,
  dirs: string[],
  mode: SkillMode,
  skills: CatalogSkill[],
  localCwd?: string,
): void {
  const records: ManifestSkill[] = skills.map((s) => ({ name: s.name, family: s.family }));
  for (const dir of dirs) {
    if (localCwd) {
      assertLocalContainment(fs, localCwd, join(dir, MANIFEST_DIR));
      assertLocalContainment(fs, localCwd, manifestPath(dir));
    }
    const next = addSkills(readManifest(fs, dir), VERSION, mode, records);
    writeManifest(fs, dir, next);
  }
}

export async function runSkill(opts: SkillRunOptions, deps: SkillRunDeps): Promise<SkillRunResult> {
  const action = opts.action ?? 'install';
  const scope = resolveScope(opts);
  const { ctx, fs, picker, catalog, log } = deps;
  const localCwd = scope === 'local' ? ctx.cwd : undefined;

  if (action === 'uninstall') {
    const agents = opts.agent?.length ? resolveAgentsFromNames(opts.agent) : undefined;
    const skills = opts.skills?.length ? opts.skills : undefined;
    try {
      if (scope === 'local') {
        const targetAgents = agents ?? AGENT_REGISTRY;
        const skillDirs = new Set<string>(targetAgents.map((a) => skillsDirFor(a, scope, ctx)));
        skillDirs.add(sharedSkillsDir(ctx, scope));
        const cmdDirs = targetAgents
          .map((a) => commandsDirFor(a, scope, ctx))
          .filter((d): d is string => Boolean(d));
        assertLocalDirsSafe(fs, ctx, skillDirs, cmdDirs);
      }
      const plan = computeUninstallPlan({ scope, ctx, fs, agents, skills });
      // Only remove our slash commands on a full (unfiltered) uninstall.
      const cmdRemovals = skills
        ? []
        : planCommandUninstall(
            agents ?? AGENT_REGISTRY,
            scope,
            ctx,
            fs,
            loadCommands(fs, deps.commandsRoot ?? resolveCommandsRoot(ctx.env)).map((c) => c.name),
          );
      if (opts.output === 'json') log(JSON.stringify({ action, scope, plan, commands: cmdRemovals }, null, 2));
      if (plan.length === 0 && cmdRemovals.length === 0) {
        if (opts.output !== 'json') log('Nothing to uninstall.');
        return base(action, scope, 'copy', plan, [], false, false, 0);
      }
      if (opts.output !== 'json') {
        log('Will remove these AI Stacks skills:');
        renderPlan(plan, log);
        for (const c of cmdRemovals) log(`  - remove ${c.label}: ${c.path} (/${c.command})`);
      }
      if (opts.check) return base(action, scope, 'copy', plan, [], true, false, 0);
      const total = plan.length + cmdRemovals.length;
      if (deps.interactive && !opts.yes && !(await picker.confirm(`Remove ${total} install(s)?`))) {
        return base(action, scope, 'copy', plan, [], true, true, 0);
      }
      for (const e of plan) applyEntry(e, fs, localCwd);
      for (const c of cmdRemovals) {
        if (localCwd) assertLocalContainment(fs, localCwd, dirname(c.path));
        fs.rm(c.path);
      }
      pruneManifests(fs, scope, ctx, agents, plan);
      if (opts.output !== 'json') log(`Removed ${total} install(s).`);
      return base(action, scope, 'copy', plan, plan, true, false, 0);
    } catch (err) {
      if (err instanceof LocalContainmentError) {
        return handleContainmentError(err, action, scope, 'copy', opts, log);
      }
      throw err;
    }
  }

  // install / update
  let mode: SkillMode = opts.link ? 'link' : 'copy';

  // Choose skills.
  let skills: CatalogSkill[];
  const canPrompt = deps.interactive && !opts.yes && !opts.check && !opts.agent?.length;
  if (opts.skills?.length) {
    skills = resolveSkillsFromNames(opts.skills, catalog);
  } else if (opts.all || !canPrompt) {
    skills = catalog;
  } else {
    const pickedSkills = await picker.selectSkills(catalog);
    if (!pickedSkills || pickedSkills.length === 0) {
      log('No skills selected; nothing to do.');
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
      log('No agents selected; nothing to do.');
      return base(action, scope, mode, [], [], false, true, 0);
    }
    agents = picked;
    if (!opts.link && !opts.copy) {
      const m = await picker.selectMode(mode);
      if (!m) return base(action, scope, mode, [], [], false, true, 0);
      mode = m;
    }
  } else {
    agents = defaultAgents(ctx, fs);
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
    return await finishInstall(plan, action, scope, mode, agents, skills, opts, deps);
  } catch (err) {
    if (err instanceof LocalContainmentError) {
      return handleContainmentError(err, action, scope, mode, opts, log);
    }
    throw err;
  }
}

async function finishInstall(
  plan: PlanEntry[],
  action: SkillAction,
  scope: SkillScope,
  mode: SkillMode,
  agents: AgentEntry[],
  skills: CatalogSkill[],
  opts: SkillRunOptions,
  deps: SkillRunDeps,
): Promise<SkillRunResult> {
  const { fs, picker, log } = deps;

  // Slash commands for agents that support them (skipped for the rest).
  const commands = loadCommands(fs, deps.commandsRoot ?? resolveCommandsRoot(deps.ctx.env));
  const commandPlan = computeCommandPlan({
    agents,
    scope,
    ctx: deps.ctx,
    fs,
    commands,
    force: opts.force ?? false,
  });
  const cmdActionable = commandPlan.filter((e) => e.status === 'create' || e.status === 'update');
  const cmdBlocked = commandPlan.filter((e) => e.status === 'blocked');

  const drift =
    plan.some((e) => e.status === 'create' || e.status === 'update') || cmdActionable.length > 0;
  const blocked = plan.filter((e) => e.status === 'blocked');
  const anyBlocked = blocked.length + cmdBlocked.length;

  if (opts.output === 'json') {
    log(JSON.stringify({ action, scope, mode, plan, commands: commandPlan }, null, 2));
  } else {
    log(`AI Stacks skills (${skills.length} skill(s), ${mode}, ${scope})`);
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
    if (opts.output !== 'json') log(drift || anyBlocked ? 'Out of date.' : 'Up to date.');
    return base(action, scope, mode, plan, [], drift || anyBlocked > 0, false, drift || anyBlocked ? 1 : 0);
  }

  const created = plan.filter((e) => e.status === 'create').length;
  const updated = plan.filter((e) => e.status === 'update').length;
  const upToDate = plan.filter((e) => e.status === 'up-to-date').length;

  const actionable = plan.filter((e) => e.op === 'write' || e.op === 'symlink');
  if (actionable.length === 0 && cmdActionable.length === 0) {
    if (opts.output !== 'json') log('Already up to date.');
    return base(action, scope, mode, plan, [], false, false, 0);
  }

  if (deps.interactive && !opts.yes) {
    const ok = await picker.confirm(`Apply ${actionable.length + cmdActionable.length} change(s)?`);
    if (!ok) return base(action, scope, mode, plan, [], drift, true, 0);
  }

  const localCwd = scope === 'local' ? deps.ctx.cwd : undefined;
  for (const e of actionable) applyEntry(e, fs, localCwd);
  for (const c of cmdActionable) applyCommand(c, fs, localCwd);
  // Record every requested skill (whether created or already up to date) in the
  // manifest so uninstall finds them all.
  updateManifests(fs, manifestTargets(agents, mode, scope, deps.ctx), mode, skills, localCwd);

  if (opts.output !== 'json') {
    const cmdNote = cmdActionable.length ? `, ${cmdActionable.length} command(s)` : '';
    log(`${created} installed, ${updated} updated, ${upToDate} up to date${cmdNote}.`);
  }
  return base(action, scope, mode, plan, actionable, drift, false, 0);
}

/** After an uninstall, drop removed skills from each touched manifest (or delete it when empty). */
function pruneManifests(
  fs: SkillFs,
  scope: SkillScope,
  ctx: PathCtx,
  agents: AgentEntry[] | undefined,
  removed: PlanEntry[],
): void {
  const dirs = new Set<string>();
  for (const a of agents ?? AGENT_REGISTRY) dirs.add(skillsDirFor(a, scope, ctx));
  dirs.add(sharedSkillsDir(ctx, scope));
  const removedNames = removed.map((e) => e.skill);
  for (const dir of dirs) {
    if (scope === 'local') {
      assertLocalContainment(fs, ctx.cwd, dir);
      assertLocalContainment(fs, ctx.cwd, join(dir, MANIFEST_DIR));
      assertLocalContainment(fs, ctx.cwd, manifestPath(dir));
    }
    const manifest = readManifest(fs, dir);
    if (!manifest) continue;
    const next = removeSkills(manifest, removedNames);
    if (next) writeManifest(fs, dir, next);
    else removeManifest(fs, dir);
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
