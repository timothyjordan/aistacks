import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { constants as osConstants, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createProgram,
  parseOutputFormat,
  skillShimOptsFrom,
  splitSkillsAndExtraArgs,
} from '../src/program.ts';
import { SKILLS_CLI_PACKAGE, type SkillShimAction, type SkillShimOptions } from '../src/skill-shim.ts';
import type { StackApplyOptions, StackShowOptions } from '../src/stack/run.ts';
import { VERSION } from '../src/version.ts';

const here = dirname(fileURLToPath(import.meta.url));
const cliRoot = resolve(here, '..');
const binPath = resolve(cliRoot, 'bin/aistacks.mjs');

describe('CLI I/O, flags, program wiring, and entrypoint', () => {
  it('parseOutputFormat accepts text/json/undefined and rejects other values', () => {
    expect(parseOutputFormat(undefined)).toBe('text');
    expect(parseOutputFormat('text')).toBe('text');
    expect(parseOutputFormat('json')).toBe('json');
    expect(() => parseOutputFormat('xml')).toThrow(/Invalid --output format/);
    expect(() => parseOutputFormat('yaml')).toThrow(/Invalid --output format/);
  });

  it('splitSkillsAndExtraArgs splits skill names from trailing pass-through flags', () => {
    expect(splitSkillsAndExtraArgs(['build-on-aws', 'define-agent-stack'], true)).toEqual({
      skills: ['build-on-aws', 'define-agent-stack'],
      extraArgs: [],
    });
    expect(splitSkillsAndExtraArgs(['build-on-aws', '--full-depth', '--foo', 'bar'], true)).toEqual({
      skills: ['build-on-aws'],
      extraArgs: ['--full-depth', '--foo', 'bar'],
    });
    expect(splitSkillsAndExtraArgs(['--verbose', 'extra'], false)).toEqual({
      skills: [],
      extraArgs: ['--verbose', 'extra'],
    });
  });

  it('createProgram wires install, update, and uninstall flags and pass-through args to onSkill', async () => {
    let captured:
      | { action: SkillShimAction; skills: string[]; opts: SkillShimOptions }
      | undefined;

    const makeProg = () => {
      const p = createProgram({
        onSkill: async (action, skills, opts) => {
          captured = { action, skills, opts };
          return 0;
        },
        onStackApply: async () => 0,
        onStackShow: () => 0,
      });
      p.exitOverride();
      return p;
    };

    await makeProg().parseAsync([
      'node',
      'aistacks',
      'install',
      'build-on-aws',
      'define-agent-stack',
      '--source',
      './local-repo',
      '-g',
      '--copy',
      '-a',
      'claude-code',
      '--agent',
      'cursor',
      '--all',
      '-y',
      '--list',
      '--full-depth',
    ]);
    expect(captured).toEqual({
      action: 'install',
      skills: ['build-on-aws', 'define-agent-stack'],
      opts: {
        source: './local-repo',
        global: true,
        copy: true,
        agent: ['claude-code', 'cursor'],
        all: true,
        yes: true,
        list: true,
        extraArgs: ['--full-depth'],
      },
    });

    await makeProg().parseAsync(['node', 'aistacks', 'install', 'build-on-aws', '--local']);
    expect(captured).toEqual({
      action: 'install',
      skills: ['build-on-aws'],
      opts: {
        local: true,
        agent: [],
        extraArgs: [],
      },
    });

    await makeProg().parseAsync(['node', 'aistacks', 'update', '-y', '--verbose']);
    expect(captured).toEqual({
      action: 'update',
      skills: [],
      opts: {
        yes: true,
        agent: [],
        extraArgs: ['--verbose'],
      },
    });

    await makeProg().parseAsync(['node', 'aistacks', 'uninstall', 'build-on-aws', '-g']);
    expect(captured).toEqual({
      action: 'uninstall',
      skills: ['build-on-aws'],
      opts: {
        global: true,
        agent: [],
        extraArgs: [],
      },
    });
  });

  it('createProgram rejects conflicting flags, removed custom flags, and uninstall --all', async () => {
    expect(() => skillShimOptsFrom('install', { agent: [], global: true, local: true })).toThrow(
      /--global and --local/,
    );

    const makeProg = () => {
      const p = createProgram({
        onSkill: async () => 0,
      });
      p.exitOverride();
      return p;
    };

    await expect(
      makeProg().parseAsync(['node', 'aistacks', 'install', '--global', '--local']),
    ).rejects.toThrow(/--global and --local/);

    for (const badArgs of [
      ['install', '--link'],
      ['install', '--force'],
      ['install', '--check'],
      ['install', '--dry-run'],
      ['install', '-o', 'json'],
      ['update', '--output=json'],
      ['uninstall', '--dry-run'],
    ]) {
      await expect(makeProg().parseAsync(['node', 'aistacks', ...badArgs])).rejects.toThrow(
        `npx ${SKILLS_CLI_PACKAGE} add --help`,
      );
    }

    await expect(
      makeProg().parseAsync(['node', 'aistacks', 'uninstall', '--all']),
    ).rejects.toThrow(/npx skills remove/i);
  });

  it('createProgram wires Three-Tier stack apply and stack show flags and rejects invalid -o', async () => {
    let seenApply: StackApplyOptions | undefined;
    let seenShow: StackShowOptions | undefined;

    const makeProg = () => {
      const p = createProgram({
        onStackApply: async (opts) => {
          seenApply = opts;
          return 0;
        },
        onStackShow: (opts) => {
          seenShow = opts;
          return 0;
        },
      });
      p.exitOverride();
      return p;
    };

    await makeProg().parseAsync([
      'node',
      'aistacks',
      'stack',
      'apply',
      '--from',
      'stack.yaml',
      '--stack-file',
      '.agents/references/custom.md',
      '--agents-file',
      'CLAUDE.md',
      '--check',
      '-o',
      'json',
    ]);
    expect(seenApply).toEqual({
      from: 'stack.yaml',
      stackFile: '.agents/references/custom.md',
      agentsFile: 'CLAUDE.md',
      file: undefined,
      inline: undefined,
      noAgentsMd: undefined,
      check: true,
      output: 'json',
    });

    await makeProg().parseAsync([
      'node',
      'aistacks',
      'stack',
      'apply',
      '--file',
      '/other/AGENTS.md',
      '--inline',
    ]);
    expect(seenApply).toMatchObject({
      file: '/other/AGENTS.md',
      inline: true,
      noAgentsMd: undefined,
      output: 'text',
    });

    await makeProg().parseAsync([
      'node',
      'aistacks',
      'stack',
      'apply',
      '--no-agents-md',
    ]);
    expect(seenApply?.noAgentsMd).toBe(true);

    await makeProg().parseAsync([
      'node',
      'aistacks',
      'stack',
      'show',
      '--stack-file',
      'custom-stack.md',
      '--agents-file',
      'CUSTOM.md',
      '--file',
      'ALIAS.md',
      '--inline',
      '-o',
      'json',
    ]);
    expect(seenShow).toEqual({
      stackFile: 'custom-stack.md',
      agentsFile: 'CUSTOM.md',
      file: 'ALIAS.md',
      inline: true,
      output: 'json',
    });

    await expect(
      makeProg().parseAsync(['node', 'aistacks', 'stack', 'show', '-o', 'yaml']),
    ).rejects.toThrow(/Invalid --output format/);

    await expect(
      makeProg().parseAsync(['node', 'aistacks', 'stack', 'apply', '-o', 'xml']),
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
          },
        });

      const ver = runCli(['--version']);
      expect(ver.status).toBe(0);
      expect(ver.stdout.trim()).toBe(VERSION);

      const conflictScope = runCli(['install', '--global', '--local']);
      expect(conflictScope.status).toBe(1);
      expect(conflictScope.stderr).toContain('--global');
      expect(conflictScope.stderr).toContain('--local');

      const removedFlag = runCli(['install', '--link']);
      expect(removedFlag.status).toBe(1);
      expect(removedFlag.stderr).toContain(`npx ${SKILLS_CLI_PACKAGE} add --help`);

      const uninstallAll = runCli(['uninstall', '--all']);
      expect(uninstallAll.status).toBe(1);
      expect(uninstallAll.stderr).toMatch(/npx skills remove/i);

      const badStackOutput = runCli(['stack', 'show', '-o', 'yaml']);
      expect(badStackOutput.status).toBe(1);
      expect(badStackOutput.stderr).toContain('Invalid --output format');

      const badApplyOutput = runCli(['stack', 'apply', '-o', 'xml']);
      expect(badApplyOutput.status).toBe(1);
      expect(badApplyOutput.stderr).toContain('Invalid --output format');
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
        },
      });
      expect(res.status).toBe(128 + osConstants.signals.SIGTERM);
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
