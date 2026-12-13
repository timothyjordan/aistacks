import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { constants as osConstants, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultDeps, runSkill, type SkillRunDeps, type SkillRunOptions } from '../src/skill/run.ts';
import { detectAgents, defaultAgents } from '../src/skill/detect.ts';
import { nodeFs } from '../src/skill/fsFacade.ts';
import { loadCatalog } from '../src/skill/catalog.ts';
import { resolveSkillsRoot } from '../src/skill/source.ts';
import { parseFrontmatter } from '../src/skill/frontmatter.ts';
import { promptsPicker, type Picker } from '../src/skill/prompt.ts';
import { createProgram, parseOutputFormat, skillRunOptsFrom } from '../src/program.ts';
import { VERSION } from '../src/version.ts';

const here = dirname(fileURLToPath(import.meta.url));
const cliRoot = resolve(here, '..');
const binPath = resolve(cliRoot, 'bin/aistacks.mjs');

const fs = nodeFs();
const catalog = loadCatalog(fs, resolveSkillsRoot(process.env));

const failPicker: Picker = {
  selectSkills: () => {
    throw new Error('picker.selectSkills should not be called');
  },
  selectAgents: () => {
    throw new Error('picker.selectAgents should not be called');
  },
  selectMode: () => {
    throw new Error('picker.selectMode should not be called');
  },
  confirm: () => {
    throw new Error('picker.confirm should not be called');
  },
};

describe('AUD-011: CLI I/O, flags, JSON output, deduplication, and interactive prompting', () => {
  let root: string;
  let home: string;
  let proj: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'aistacks-aud011-'));
    home = join(root, 'home');
    proj = join(root, 'proj');
    mkdirSync(home, { recursive: true });
    mkdirSync(proj, { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function makeDeps(overrides: Partial<SkillRunDeps> = {}): SkillRunDeps {
    return {
      ctx: { home, cwd: proj, env: {} },
      fs,
      picker: failPicker,
      catalog,
      log: () => {},
      interactive: false,
      ...overrides,
    };
  }

  it('uninstall --check returns exitCode 1 when skills or commands would be removed, and 0 when clean', async () => {
    const clean = await runSkill(
      { action: 'uninstall', global: true, check: true, agent: ['claude'] },
      makeDeps(),
    );
    expect(clean.exitCode).toBe(0);
    expect(clean.drift).toBe(false);

    await runSkill(
      { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(),
    );

    const driftRes = await runSkill(
      { action: 'uninstall', global: true, check: true, agent: ['claude'] },
      makeDeps(),
    );
    expect(driftRes.exitCode).toBe(1);
    expect(driftRes.drift).toBe(true);
    // Must not delete anything on --check.
    expect(existsSync(join(home, '.claude', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);

    // Command-only drift also returns exitCode 1 on uninstall --check.
    await runSkill({ action: 'uninstall', global: true, yes: true, agent: ['claude'] }, makeDeps());
    mkdirSync(join(home, '.claude', 'commands'), { recursive: true });
    writeFileSync(
      join(home, '.claude', 'commands', 'legacy.md'),
      'old\n<!-- installed by aistacks -->\n',
    );
    const cmdDrift = await runSkill(
      { action: 'uninstall', global: true, check: true, agent: ['claude'] },
      makeDeps(),
    );
    expect(cmdDrift.exitCode).toBe(1);
    expect(cmdDrift.drift).toBe(true);
  });

  it('defaultDeps preserves TTY interactive state and respects --yes', () => {
    const expectedTty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
    expect(defaultDeps({ output: 'json' }).interactive).toBe(expectedTty);
    expect(defaultDeps({ output: 'json', yes: true }).interactive).toBe(false);
  });

  it('-o json requires --yes (or --check) before mutating in interactive mode, and applies cleanly with --yes or non-TTY', async () => {
    const skillFile = join(home, '.claude', 'skills', 'build-on-aws', 'SKILL.md');

    // Interactive install -o json without --yes or --check must refuse to mutate and emit valid JSON.
    const installRefusedLogs: string[] = [];
    const rRefused = await runSkill(
      { action: 'install', global: true, agent: ['claude'], skills: ['build-on-aws'], output: 'json' },
      makeDeps({ interactive: true, log: (m) => installRefusedLogs.push(m) }),
    );
    expect(rRefused.exitCode).toBe(1);
    expect(installRefusedLogs).toHaveLength(1);
    const parsedInstallRefused = JSON.parse(installRefusedLogs[0]!);
    expect(parsedInstallRefused.applied).toBe(false);
    expect(parsedInstallRefused.error).toContain('--yes');
    expect(existsSync(skillFile)).toBe(false);

    // Interactive install -o json --yes applies cleanly without prompting.
    const installLogs: string[] = [];
    const r1 = await runSkill(
      { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['build-on-aws'], output: 'json' },
      makeDeps({ interactive: true, log: (m) => installLogs.push(m) }),
    );
    expect(r1.exitCode).toBe(0);
    expect(installLogs).toHaveLength(1);
    const parsedInstall = JSON.parse(installLogs[0]!);
    expect(parsedInstall.action).toBe('install');
    expect(parsedInstall.applied).toBe(true);
    expect(parsedInstall.cancelled).toBe(false);
    expect(existsSync(skillFile)).toBe(true);

    // Already up to date emits single valid JSON, no plain text, exitCode 0 even without --yes.
    const upToDateLogs: string[] = [];
    const r2 = await runSkill(
      { action: 'install', global: true, agent: ['claude'], skills: ['build-on-aws'], output: 'json' },
      makeDeps({ interactive: true, log: (m) => upToDateLogs.push(m) }),
    );
    expect(r2.exitCode).toBe(0);
    expect(upToDateLogs).toHaveLength(1);
    expect(JSON.parse(upToDateLogs[0]!).applied).toBe(false);

    // Uninstall --check emits single valid JSON and exitCode 1 without deleting.
    const checkLogs: string[] = [];
    const r3 = await runSkill(
      { action: 'uninstall', global: true, check: true, agent: ['claude'], output: 'json' },
      makeDeps({ interactive: true, log: (m) => checkLogs.push(m) }),
    );
    expect(r3.exitCode).toBe(1);
    expect(checkLogs).toHaveLength(1);
    const parsedCheck = JSON.parse(checkLogs[0]!);
    expect(parsedCheck.drift).toBe(true);
    expect(parsedCheck.applied).toBe(false);
    expect(existsSync(skillFile)).toBe(true);

    // Interactive uninstall -o json without --yes or --check must NOT delete files!
    const uninstallRefusedLogs: string[] = [];
    const rUninstallRefused = await runSkill(
      { action: 'uninstall', global: true, agent: ['claude'], output: 'json' },
      makeDeps({ interactive: true, log: (m) => uninstallRefusedLogs.push(m) }),
    );
    expect(rUninstallRefused.exitCode).toBe(1);
    expect(uninstallRefusedLogs).toHaveLength(1);
    const parsedUninstallRefused = JSON.parse(uninstallRefusedLogs[0]!);
    expect(parsedUninstallRefused.applied).toBe(false);
    expect(parsedUninstallRefused.error).toContain('--yes');
    expect(existsSync(skillFile)).toBe(true);

    // Interactive uninstall -o json --yes removes cleanly and emits valid JSON with applied: true.
    const uninstallYesLogs: string[] = [];
    const r4 = await runSkill(
      { action: 'uninstall', global: true, yes: true, agent: ['claude'], output: 'json' },
      makeDeps({ interactive: true, log: (m) => uninstallYesLogs.push(m) }),
    );
    expect(r4.exitCode).toBe(0);
    expect(uninstallYesLogs).toHaveLength(1);
    expect(JSON.parse(uninstallYesLogs[0]!).applied).toBe(true);
    expect(existsSync(skillFile)).toBe(false);

    // Non-TTY (interactive: false) uninstall -o json without --yes still applies cleanly for scripts.
    await runSkill(
      { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps({ interactive: false }),
    );
    const nonTtyLogs: string[] = [];
    const r5 = await runSkill(
      { action: 'uninstall', global: true, agent: ['claude'], output: 'json' },
      makeDeps({ interactive: false, log: (m) => nonTtyLogs.push(m) }),
    );
    expect(r5.exitCode).toBe(0);
    expect(nonTtyLogs).toHaveLength(1);
    expect(JSON.parse(nonTtyLogs[0]!).applied).toBe(true);
    expect(existsSync(skillFile)).toBe(false);
  });

  it('--agent claude in an interactive TTY still prompts for skills and mode (and skips agent prompt)', async () => {
    const calls: string[] = [];
    const scriptedPicker: Picker = {
      async selectSkills(cat) {
        calls.push('selectSkills');
        return cat.filter((s) => s.name === 'build-on-aws');
      },
      async selectAgents() {
        calls.push('selectAgents');
        throw new Error('selectAgents should not be called when --agent is given');
      },
      async selectMode() {
        calls.push('selectMode');
        return 'link';
      },
      async confirm() {
        calls.push('confirm');
        return true;
      },
    };

    const res = await runSkill(
      { action: 'install', global: true, agent: ['claude'] },
      makeDeps({ interactive: true, picker: scriptedPicker }),
    );
    expect(res.exitCode).toBe(0);
    expect(res.mode).toBe('link');
    expect(calls).toEqual(['selectSkills', 'selectMode', 'confirm']);
    expect(existsSync(join(home, '.claude', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
    expect(existsSync(join(home, '.claude', 'skills', 'build-on-vercel', 'SKILL.md'))).toBe(false);
  });

  it('--agent claude with --copy skips selectMode while still prompting selectSkills', async () => {
    const calls: string[] = [];
    const scriptedPicker: Picker = {
      async selectSkills(cat) {
        calls.push('selectSkills');
        return cat.filter((s) => s.name === 'build-on-aws');
      },
      async selectAgents() {
        calls.push('selectAgents');
        return [];
      },
      async selectMode() {
        calls.push('selectMode');
        return 'copy';
      },
      async confirm() {
        calls.push('confirm');
        return true;
      },
    };

    const res = await runSkill(
      { action: 'install', global: true, agent: ['claude'], copy: true },
      makeDeps({ interactive: true, picker: scriptedPicker }),
    );
    expect(res.exitCode).toBe(0);
    expect(calls).toEqual(['selectSkills', 'confirm']);
  });

  it('rejects conflicting flags (--global + --local, --copy + --link) and invalid --output', async () => {
    const logs1: string[] = [];
    const r1 = await runSkill(
      { action: 'install', global: true, local: true, yes: true },
      makeDeps({ log: (m) => logs1.push(m) }),
    );
    expect(r1.exitCode).toBe(1);
    expect(logs1.join('\n')).toContain('--global');
    expect(logs1.join('\n')).toContain('--local');

    const logs2: string[] = [];
    const r2 = await runSkill(
      { action: 'install', copy: true, link: true, yes: true, output: 'json' },
      makeDeps({ log: (m) => logs2.push(m) }),
    );
    expect(r2.exitCode).toBe(1);
    const parsed2 = JSON.parse(logs2[0]!);
    expect(parsed2.error).toContain('--copy');
    expect(parsed2.applied).toBe(false);

    const logs3: string[] = [];
    const r3 = await runSkill(
      { action: 'install', output: 'yaml' as unknown as SkillRunOptions['output'] },
      makeDeps({ log: (m) => logs3.push(m) }),
    );
    expect(r3.exitCode).toBe(1);
    expect(logs3.join('\n')).toContain('yaml');

    expect(() => parseOutputFormat('xml')).toThrow(/Invalid --output format/);
    expect(() => skillRunOptsFrom('install', [], { agent: [], global: true, local: true })).toThrow(
      /--global and --local/,
    );
    expect(() => skillRunOptsFrom('install', [], { agent: [], copy: true, link: true })).toThrow(
      /--copy and --link/,
    );
  });

  it('deduplicates repeated --agent and skill names on install and uninstall', async () => {
    const res = await runSkill(
      {
        action: 'install',
        global: true,
        yes: true,
        agent: ['claude', 'claude'],
        skills: ['build-on-aws', 'build-on-aws', 'define-agent-stack', 'define-agent-stack'],
      },
      makeDeps(),
    );
    expect(res.exitCode).toBe(0);
    expect(res.plan).toHaveLength(2);
    expect(res.plan.map((e) => e.skill).sort()).toEqual(['build-on-aws', 'define-agent-stack']);

    const u = await runSkill(
      {
        action: 'uninstall',
        global: true,
        yes: true,
        agent: ['claude', 'claude'],
        skills: ['define-agent-stack', 'define-agent-stack'],
      },
      makeDeps(),
    );
    expect(u.exitCode).toBe(0);
    expect(u.plan).toHaveLength(1);
    expect(existsSync(join(home, '.claude', 'commands', 'define-agent-stack.md'))).toBe(false);
  });

  it('update couples slash commands per agent (only installs command when that agent has define-agent-stack)', async () => {
    await runSkill(
      { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
      makeDeps(),
    );
    const cmdPath = join(home, '.claude', 'commands', 'define-agent-stack.md');
    expect(existsSync(cmdPath)).toBe(false);

    // Updating claude (which only has build-on-aws) must NOT install /define-agent-stack.md.
    const u1 = await runSkill({ action: 'update', global: true, yes: true }, makeDeps());
    expect(u1.exitCode).toBe(0);
    expect(existsSync(cmdPath)).toBe(false);

    // Installing define-agent-stack, then making its command stale, then updating refreshes it.
    await runSkill(
      { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['define-agent-stack'] },
      makeDeps(),
    );
    writeFileSync(cmdPath, 'stale\n<!-- installed by aistacks -->\n');
    const u2 = await runSkill({ action: 'update', global: true, yes: true }, makeDeps());
    expect(u2.exitCode).toBe(0);
    expect(readFileSync(cmdPath, 'utf8')).not.toContain('stale');
  });
});

describe('AUD-014: detectAgents, promptsPicker, nodeFs, parseFrontmatter, and CLI entrypoint', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'aistacks-aud014-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('detectAgents honors default dirs and CLAUDE_CONFIG_DIR, CODEX_HOME, XDG_CONFIG_HOME overrides', () => {
    const home = join(root, 'home');
    const customClaude = join(root, 'custom-claude');
    const customCodex = join(root, 'custom-codex');
    const customXdg = join(root, 'custom-xdg');
    mkdirSync(home, { recursive: true });

    // Fresh machine: detectAgents is empty, defaultAgents falls back to claude.
    const freshCtx = { home, cwd: root, env: {} };
    expect(detectAgents(freshCtx, fs)).toEqual([]);
    expect(defaultAgents(freshCtx, fs).map((a) => a.name)).toEqual(['claude']);

    // Create override dirs and verify detection picks them up.
    mkdirSync(customClaude, { recursive: true });
    mkdirSync(customCodex, { recursive: true });
    mkdirSync(join(customXdg, 'opencode'), { recursive: true });
    mkdirSync(join(customXdg, 'zed'), { recursive: true });
    mkdirSync(join(home, '.cursor'), { recursive: true });

    const envCtx = {
      home,
      cwd: root,
      env: {
        CLAUDE_CONFIG_DIR: customClaude,
        CODEX_HOME: customCodex,
        XDG_CONFIG_HOME: customXdg,
      },
    };
    const names = detectAgents(envCtx, fs).map((a) => a.name);
    expect(names).toContain('claude');
    expect(names).toContain('cursor');
    expect(names).toContain('codex');
    expect(names).toContain('opencode');
    expect(names).toContain('zed');
    expect(defaultAgents(envCtx, fs).map((a) => a.name)).toEqual(names);
  });

  it('nodeFs supports mkdirp, writeText, readText, exists, lstatKind, listDir, symlinkDir, readlink, realpath, rm', () => {
    const dir = join(root, 'sub', 'dir');
    const file = join(dir, 'hello.txt');
    const targetDir = join(root, 'target-dir');
    const linkDir = join(root, 'link-dir');

    expect(fs.exists(file)).toBe(false);
    expect(fs.lstatKind(file)).toBe('none');
    expect(fs.readText(file)).toBeNull();
    expect(fs.listDir(dir)).toEqual([]);

    fs.writeText(file, 'world');
    expect(fs.exists(file)).toBe(true);
    expect(fs.lstatKind(dir)).toBe('dir');
    expect(fs.lstatKind(file)).toBe('file');
    expect(fs.readText(file)).toBe('world');
    expect(fs.listDir(dir)).toEqual(['hello.txt']);

    fs.mkdirp(targetDir);
    fs.symlinkDir(targetDir, linkDir);
    expect(fs.lstatKind(linkDir)).toBe('symlink');
    expect(fs.readlink(linkDir)).toBe(targetDir);
    expect(fs.realpath!(linkDir)).toBe(fs.realpath!(targetDir));

    fs.rm(linkDir);
    expect(fs.lstatKind(linkDir)).toBe('none');
    expect(fs.lstatKind(targetDir)).toBe('dir');
  });

  it('promptsPicker exposes all required interactive Picker methods', () => {
    const picker = promptsPicker();
    expect(typeof picker.selectSkills).toBe('function');
    expect(typeof picker.selectAgents).toBe('function');
    expect(typeof picker.selectMode).toBe('function');
    expect(typeof picker.confirm).toBe('function');
  });

  it('parseFrontmatter unescapes \\" on real choose-inference/SKILL.md and supports multiline YAML (> / |)', () => {
    const chooseInferencePath = join(resolveSkillsRoot(process.env), 'composition', 'choose-inference', 'SKILL.md');
    const raw = readFileSync(chooseInferencePath, 'utf8');
    const fm = parseFrontmatter(raw);
    expect(fm.name).toBe('choose-inference');
    expect(fm.description).toBeDefined();
    expect(fm.description).toContain('"Model / LLM access"');
    expect(fm.description).not.toContain('\\"');

    // Folded block scalar (>)
    const folded = [
      '---',
      'name: folded-skill',
      'description: >',
      '  First sentence of description',
      '  continues on the next line.',
      '---',
      'Body',
    ].join('\n');
    expect(parseFrontmatter(folded)).toEqual({
      name: 'folded-skill',
      description: 'First sentence of description continues on the next line.',
    });

    // Literal block scalar (|)
    const literal = [
      '---',
      'name: literal-skill',
      'description: |-',
      '  Line one',
      '  Line two',
      '---',
    ].join('\n');
    expect(parseFrontmatter(literal)).toEqual({
      name: 'literal-skill',
      description: 'Line one\nLine two',
    });

    // Single-quoted YAML escape ('')
    const singleQuoted = ['---', "name: 'it''s-fine'", "description: 'Use ''quoted'' words'", '---'].join('\n');
    expect(parseFrontmatter(singleQuoted)).toEqual({
      name: "it's-fine",
      description: "Use 'quoted' words",
    });
  });

  it('createProgram parses valid flags and rejects invalid -o on skill and stack commands', async () => {
    let seenSkillOpts: SkillRunOptions | undefined;
    const program = createProgram({
      onSkill: async (opts) => {
        seenSkillOpts = opts;
        return 0;
      },
      onStackApply: async () => 0,
      onStackShow: () => 0,
    });
    program.exitOverride();

    await program.parseAsync([
      'node',
      'aistacks',
      'install',
      'build-on-aws',
      '--agent',
      'claude',
      '--dry-run',
      '-o',
      'json',
    ]);
    expect(seenSkillOpts).toMatchObject({
      action: 'install',
      skills: ['build-on-aws'],
      agent: ['claude'],
      check: true,
      output: 'json',
    });

    await expect(
      createProgram({ onStackShow: () => 0 }).parseAsync(['node', 'aistacks', 'stack', 'show', '-o', 'yaml']),
    ).rejects.toThrow(/Invalid --output format/);

    await expect(
      createProgram({ onStackApply: async () => 0 }).parseAsync(['node', 'aistacks', 'stack', 'apply', '-o', 'xml']),
    ).rejects.toThrow(/Invalid --output format/);
  });

  it('subprocess CLI (bin/aistacks.mjs) prints --version and rejects invalid/conflicting flags with exit 1', () => {
    const tmpRoot = mkdtempSync(join(tmpdir(), 'aistacks-cli-subproc-'));
    try {
      const tmpHome = join(tmpRoot, 'home');
      const tmpProj = join(tmpRoot, 'proj');
      const tmpPkg = join(tmpRoot, 'pkg');
      mkdirSync(tmpHome, { recursive: true });
      mkdirSync(tmpProj, { recursive: true });
      mkdirSync(join(tmpPkg, 'bin'), { recursive: true });

      // Stage a dist-less copy of the launcher pointing at current src/ so a stale
      // cli/dist/cli.js can never mask source changes, and isolate HOME/cwd/env.
      copyFileSync(binPath, join(tmpPkg, 'bin', 'aistacks.mjs'));
      symlinkSync(join(cliRoot, 'src'), join(tmpPkg, 'src'), 'dir');
      symlinkSync(join(cliRoot, 'node_modules'), join(tmpPkg, 'node_modules'), 'dir');
      symlinkSync(join(cliRoot, 'package.json'), join(tmpPkg, 'package.json'), 'file');

      const isolatedBin = join(tmpPkg, 'bin', 'aistacks.mjs');
      const runCli = (args: string[]) =>
        spawnSync(process.execPath, [isolatedBin, ...args], {
          encoding: 'utf8',
          cwd: tmpProj,
          env: {
            ...process.env,
            HOME: tmpHome,
            USERPROFILE: tmpHome,
            CLAUDE_CONFIG_DIR: join(tmpHome, '.claude'),
            CODEX_HOME: join(tmpHome, '.codex'),
            XDG_CONFIG_HOME: join(tmpHome, '.config'),
          },
        });

      const ver = runCli(['--version']);
      expect(ver.status).toBe(0);
      expect(ver.stdout.trim()).toBe(VERSION);

      const conflictScope = runCli(['install', '--global', '--local']);
      expect(conflictScope.status).toBe(1);
      expect(conflictScope.stderr).toContain('--global');

      const conflictMode = runCli(['install', '--copy', '--link']);
      expect(conflictMode.status).toBe(1);
      expect(conflictMode.stderr).toContain('--copy');

      const badOutput = runCli(['install', '-o', 'yaml']);
      expect(badOutput.status).toBe(1);
      expect(badOutput.stderr).toContain('Invalid --output format');

      const badStackOutput = runCli(['stack', 'show', '-o', 'yaml']);
      expect(badStackOutput.status).toBe(1);
      expect(badStackOutput.stderr).toContain('Invalid --output format');
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('subprocess CLI dev launcher (bin/aistacks.mjs) exits 128 + signal when child is killed by SIGTERM', () => {
    if (process.platform === 'win32') return;
    const tmpRoot = mkdtempSync(join(tmpdir(), 'aistacks-cli-sigterm-'));
    try {
      const tmpHome = join(tmpRoot, 'home');
      const tmpProj = join(tmpRoot, 'proj');
      const tmpPkg = join(tmpRoot, 'pkg');
      mkdirSync(tmpHome, { recursive: true });
      mkdirSync(tmpProj, { recursive: true });
      mkdirSync(join(tmpPkg, 'bin'), { recursive: true });
      mkdirSync(join(tmpPkg, 'src'), { recursive: true });
      copyFileSync(binPath, join(tmpPkg, 'bin', 'aistacks.mjs'));
      symlinkSync(join(cliRoot, 'node_modules'), join(tmpPkg, 'node_modules'), 'dir');
      writeFileSync(join(tmpPkg, 'src', 'cli.ts'), "process.kill(process.pid, 'SIGTERM');\n");

      const res = spawnSync(process.execPath, [join(tmpPkg, 'bin', 'aistacks.mjs')], {
        encoding: 'utf8',
        cwd: tmpProj,
        env: {
          ...process.env,
          HOME: tmpHome,
          USERPROFILE: tmpHome,
          CLAUDE_CONFIG_DIR: join(tmpHome, '.claude'),
          CODEX_HOME: join(tmpHome, '.codex'),
          XDG_CONFIG_HOME: join(tmpHome, '.config'),
        },
      });
      expect(res.status).toBe(128 + osConstants.signals.SIGTERM);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
