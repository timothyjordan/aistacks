/**
 * Slash-command installation. Parallel to the skill installer but much smaller:
 * a slash command is a single Markdown file, and only some agents have a commands
 * convention (see registry `globalCommandsDir`). We copy each bundled command
 * into each supporting agent's commands dir, marked with an ownership sentinel so
 * we recognize our files and never overwrite or remove a user's command.
 */
import { dirname, join } from 'node:path';
import { assertLocalContainment, isPathInside, isSafeSkillName, type SkillFs } from './fsFacade.js';
import { commandsDirFor, type AgentEntry, type PathCtx } from './registry.js';
import type { SkillScope } from './plan.js';

/** Trailing sentinel that marks a command file as installed by us (safe: after frontmatter/body). */
export const COMMAND_MARKER = '<!-- installed by aistacks -->';

export interface BundledCommand {
  /** File name without the .md extension (the slash-command name). */
  name: string;
  /** File content as authored (without our ownership marker). */
  content: string;
}

export type CommandStatus = 'create' | 'update' | 'up-to-date' | 'blocked';

export interface CommandPlanEntry {
  agent: string;
  label: string;
  command: string;
  path: string;
  status: CommandStatus;
  reason?: string;
  /** Full file content to write (marker included), for create/update. */
  content: string;
}

const TRAILING_MARKER_RE = /(?:^|\r?\n)<!-- installed by aistacks -->[ \t]*(?:\r?\n)*$/;

/** True if a file on disk was installed by us (carries our marker). */
export function isOurs(text: string): boolean {
  return text.includes(COMMAND_MARKER);
}

/** True if a file ends with our standalone ownership marker line (as written by `withMarker`). */
export function hasTrailingMarker(text: string): boolean {
  return TRAILING_MARKER_RE.test(text);
}

/** Append our ownership marker (idempotently) so the written file is recognizably ours. */
export function withMarker(content: string): string {
  if (content.includes(COMMAND_MARKER)) return content;
  return content.endsWith('\n') ? `${content}${COMMAND_MARKER}\n` : `${content}\n${COMMAND_MARKER}\n`;
}

/** Load the bundled slash commands from a commands root (*.md files). */
export function loadCommands(fs: SkillFs, root: string): BundledCommand[] {
  const out: BundledCommand[] = [];
  for (const n of fs.listDir(root).sort()) {
    if (!n.endsWith('.md')) continue;
    const name = n.replace(/\.md$/, '');
    if (!isSafeSkillName(name)) continue;
    const fullPath = join(root, n);
    if (!isPathInside(fullPath, root)) continue;
    const kind = fs.lstatKind(fullPath);
    if (kind !== 'file' && kind !== 'symlink') continue;
    const raw = fs.readText(fullPath);
    if (raw === null) {
      if (kind === 'symlink') continue;
      throw new Error(`Unable to read bundled command "${name}" at "${fullPath}"`);
    }
    // Normalize away any marker so re-bundling stays stable.
    const content = raw.replace(new RegExp(`\\n?${COMMAND_MARKER}\\n?`, 'g'), '\n').replace(/\n+$/, '\n');
    out.push({ name, content });
  }
  return out;
}

export interface CommandPlanInput {
  agents: AgentEntry[];
  scope: SkillScope;
  ctx: PathCtx;
  fs: SkillFs;
  commands: BundledCommand[];
  force: boolean;
  /**
   * Optional per-agent set of selected/installed skill names. When supplied,
   * each bundled command is planned for an agent ONLY when its matching skill
   * name (`cmd.name`) is in that agent's skill set.
   */
  selectedSkillsByAgent?: ReadonlyMap<string, ReadonlySet<string>>;
}

/** Plan command writes for every agent that supports commands. Agents without a commands dir are skipped. */
export function computeCommandPlan(input: CommandPlanInput): CommandPlanEntry[] {
  const { agents, scope, ctx, fs, commands, force, selectedSkillsByAgent } = input;
  const plan: CommandPlanEntry[] = [];
  const seenTargets = new Set<string>();
  for (const a of agents) {
    const dir = commandsDirFor(a, scope, ctx);
    if (!dir) continue; // agent has no slash-command convention
    if (scope === 'local') assertLocalContainment(fs, ctx.cwd, dir);
    const allowedSkills = selectedSkillsByAgent?.get(a.name);
    for (const cmd of commands) {
      if (selectedSkillsByAgent && !allowedSkills?.has(cmd.name)) continue;
      if (!isSafeSkillName(cmd.name)) continue;
      const path = join(dir, `${cmd.name}.md`);
      if (!isPathInside(path, dir)) continue;
      if (seenTargets.has(path)) continue;
      seenTargets.add(path);
      const content = withMarker(cmd.content);
      const existing = fs.readText(path);
      let status: CommandStatus;
      let reason: string | undefined;
      if (existing == null) status = 'create';
      else if (existing === content) status = 'up-to-date';
      else if (isOurs(existing) || force) status = 'update';
      else {
        status = 'blocked';
        reason = 'a different command with this name exists (use --force)';
      }
      plan.push({ agent: a.name, label: a.label, command: cmd.name, path, status, reason, content });
    }
  }
  return plan;
}

/** Apply one planned command write. Blocked / up-to-date entries are no-ops. */
export function applyCommand(entry: CommandPlanEntry, fs: SkillFs, localCwd?: string): void {
  if (entry.status === 'create' || entry.status === 'update') {
    if (localCwd) assertLocalContainment(fs, localCwd, dirname(entry.path));
    fs.writeText(entry.path, entry.content);
  }
}

/**
 * Plan removal of our commands (only files that carry our marker).
 *
 * - When `commandNames` is provided, checks only those named `<name>.md` files
 *   (e.g. matching explicitly uninstalled skill names).
 * - When `commandNames` is omitted, scans each target agent's commands directory
 *   for ANY `.md` file containing `COMMAND_MARKER` so legacy/renamed commands
 *   are also cleaned up on a full uninstall.
 */
export function planCommandUninstall(
  agents: AgentEntry[],
  scope: SkillScope,
  ctx: PathCtx,
  fs: SkillFs,
  commandNames?: string[],
): CommandPlanEntry[] {
  const plan: CommandPlanEntry[] = [];
  const seenDirs = new Set<string>();
  const uniqueNames = commandNames ? [...new Set(commandNames)] : undefined;

  for (const a of agents) {
    const dir = commandsDirFor(a, scope, ctx);
    if (!dir) continue;
    if (seenDirs.has(dir)) continue;
    seenDirs.add(dir);
    if (scope === 'local') assertLocalContainment(fs, ctx.cwd, dir);

    if (uniqueNames) {
      for (const name of uniqueNames) {
        if (!isSafeSkillName(name)) continue;
        const path = join(dir, `${name}.md`);
        if (!isPathInside(path, dir)) continue;
        const kind = fs.lstatKind(path);
        if (kind !== 'file') continue;
        const existing = fs.readText(path);
        if (existing != null && isOurs(existing)) {
          plan.push({ agent: a.name, label: a.label, command: name, path, status: 'update', content: '' });
        }
      }
    } else {
      for (const entryName of fs.listDir(dir).sort()) {
        if (!entryName.endsWith('.md')) continue;
        const name = entryName.slice(0, -3);
        if (!isSafeSkillName(name)) continue;
        const path = join(dir, entryName);
        if (!isPathInside(path, dir)) continue;
        const kind = fs.lstatKind(path);
        if (kind !== 'file') continue;
        const existing = fs.readText(path);
        if (existing != null && hasTrailingMarker(existing)) {
          plan.push({ agent: a.name, label: a.label, command: name, path, status: 'update', content: '' });
        }
      }
    }
  }
  return plan;
}
