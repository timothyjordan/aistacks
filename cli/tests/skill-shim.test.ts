import { describe, it, expect, vi } from 'vitest';
import {
  buildSkillsArgs,
  quoteWin32CmdArg,
  resolveNpxInvocation,
  runSkillShim,
  DEFAULT_SKILL_SOURCE,
  type SkillShimAction,
} from '../src/skill-shim.js';

describe('skill shim delegation to npx skills', () => {
  it('maps install with skills, flags, and pass-through args to npx skills add', () => {
    const args = buildSkillsArgs('install', ['build-on-aws', 'define-agent-stack'], {
      global: true,
      copy: true,
      agent: ['claude-code', 'cursor'],
      yes: true,
      extraArgs: ['--full-depth'],
    });
    expect(args).toEqual([
      'skills', 'add', DEFAULT_SKILL_SOURCE,
      '--skill', 'build-on-aws',
      '--skill', 'define-agent-stack',
      '--global', '--copy',
      '--agent', 'claude-code', '--agent', 'cursor',
      '--yes', '--full-depth',
    ]);
  });

  it('supports --source override and --all / --list flags on install', () => {
    expect(buildSkillsArgs('install', [], { source: './local-repo' })).toEqual(['skills', 'add', './local-repo']);
    expect(buildSkillsArgs('install', [], { all: true, list: true })).toEqual([
      'skills', 'add', DEFAULT_SKILL_SOURCE, '--all', '--list',
    ]);
  });

  it('rejects empty --source values without spawning npx', () => {
    expect(() => buildSkillsArgs('install', [], { source: '   ' })).toThrow(/--source/i);
    const spawn = vi.fn();
    const errors: string[] = [];
    const code = runSkillShim('install', [], { source: '   ' }, { spawn, error: (m) => errors.push(m) });
    expect(code).toBe(1);
    expect(spawn).not.toHaveBeenCalled();
    expect(errors.join('\n')).toMatch(/--source/i);
  });

  it('treats --local as a project-scope no-op and rejects --global + --local conflict', () => {
    expect(buildSkillsArgs('install', ['build-on-aws'], { local: true })).toEqual([
      'skills', 'add', DEFAULT_SKILL_SOURCE, '--skill', 'build-on-aws',
    ]);
    expect(buildSkillsArgs('update', [], { local: true, yes: true })).toEqual(['skills', 'update', '--yes']);
    expect(buildSkillsArgs('uninstall', ['build-on-aws'], { local: true })).toEqual([
      'skills', 'remove', '--skill', 'build-on-aws',
    ]);

    expect(() => buildSkillsArgs('install', [], { global: true, local: true })).toThrow(/--global.*--local/i);

    const spawn = vi.fn();
    const errors: string[] = [];
    const code = runSkillShim(
      'install',
      [],
      { global: true, local: true },
      { spawn, error: (m) => errors.push(m) },
    );
    expect(code).toBe(1);
    expect(spawn).not.toHaveBeenCalled();
    expect(errors.join('\n')).toMatch(/--global.*--local/i);
  });

  it('maps update to npx skills update and forwards pass-through args', () => {
    expect(buildSkillsArgs('update', [], { yes: true })).toEqual(['skills', 'update', '--yes']);
    expect(
      buildSkillsArgs('update', [], { global: true, agent: ['claude-code'], extraArgs: ['--verbose'] }),
    ).toEqual(['skills', 'update', '--global', '--agent', 'claude-code', '--verbose']);
  });

  it('maps uninstall with named skills to npx skills remove --skill ... and bare uninstall to interactive remove', () => {
    expect(buildSkillsArgs('uninstall', ['build-on-aws'], { global: true })).toEqual([
      'skills', 'remove', '--skill', 'build-on-aws', '--global',
    ]);
    expect(buildSkillsArgs('uninstall', [], {})).toEqual(['skills', 'remove']);
    expect(
      buildSkillsArgs('uninstall', ['build-on-aws'], {
        agent: ['cursor'],
        yes: true,
        extraArgs: ['--dry'],
      }),
    ).toEqual(['skills', 'remove', '--skill', 'build-on-aws', '--agent', 'cursor', '--yes', '--dry']);
  });

  it('rejects uninstall --all without spawning npx skills remove (Review Focus 5)', () => {
    expect(() => buildSkillsArgs('uninstall', [], { all: true })).toThrow(/--all/i);
    expect(() => buildSkillsArgs('uninstall', [], { extraArgs: ['--all'] })).toThrow(/--all/i);

    for (const opts of [{ all: true }, { extraArgs: ['--all'] }]) {
      const spawn = vi.fn();
      const errors: string[] = [];
      const code = runSkillShim('uninstall', [], opts, { spawn, error: (m) => errors.push(m) });
      expect(code).toBe(1);
      expect(spawn).not.toHaveBeenCalled();
      expect(errors.join('\n')).toMatch(/--all.*other repositories|npx skills remove/i);
    }
  });

  it('rejects removed legacy flags (--link, --force, --check, --dry-run, -o/--output) with migration hint', () => {
    const actions: SkillShimAction[] = ['install', 'update', 'uninstall'];
    const legacyCases: Array<{ label: string; opts: Parameters<typeof runSkillShim>[2] }> = [
      { label: '--link', opts: { extraArgs: ['--link'] } },
      { label: '--force', opts: { extraArgs: ['--force'] } },
      { label: '--check', opts: { extraArgs: ['--check'] } },
      { label: '--dry-run', opts: { extraArgs: ['--dry-run'] } },
      { label: '-o json', opts: { extraArgs: ['-o', 'json'] } },
      { label: '--output=json', opts: { extraArgs: ['--output=json'] } },
      { label: 'link property', opts: { link: true } },
      { label: 'force property', opts: { force: true } },
      { label: 'check property', opts: { check: true } },
      { label: 'dryRun property', opts: { dryRun: true } },
      { label: 'output property', opts: { output: 'json' } },
    ];

    for (const action of actions) {
      for (const testCase of legacyCases) {
        const spawn = vi.fn();
        const errors: string[] = [];
        const code = runSkillShim(action, [], testCase.opts, {
          spawn,
          error: (m) => errors.push(m),
        });
        expect(code, `${action} with ${testCase.label}`).toBe(1);
        expect(spawn, `${action} with ${testCase.label}`).not.toHaveBeenCalled();
        expect(errors.join('\n'), `${action} with ${testCase.label}`).toContain('npx skills add --help');
      }
    }
  });

  it('handles ENOENT and other spawn errors cleanly and propagates child exit codes (Review Focus 5)', () => {
    const errors: string[] = [];
    const err = Object.assign(new Error('spawn npx ENOENT'), { code: 'ENOENT' });
    const code = runSkillShim('install', [], {}, {
      spawn: () => ({ status: null, error: err }),
      error: (m) => errors.push(m),
    });
    expect(code).toBe(1);
    expect(errors.join('\n')).toContain('npx skills add timothyjordan/aistacks');

    const otherErrors: string[] = [];
    const eacces = Object.assign(new Error('spawn npx EACCES'), { code: 'EACCES' });
    expect(
      runSkillShim('update', [], {}, {
        spawn: () => ({ status: null, error: eacces }),
        error: (m) => otherErrors.push(m),
      }),
    ).toBe(1);
    expect(otherErrors.join('\n')).toContain('EACCES');

    expect(runSkillShim('install', [], {}, { spawn: () => ({ status: 0 }) })).toBe(0);
    expect(runSkillShim('install', [], {}, { spawn: () => ({ status: 2 }) })).toBe(2);
    expect(runSkillShim('install', [], {}, { spawn: () => ({ status: null }) })).toBe(1);
  });

  it('resolves POSIX and Windows npx invocations without hitting Node 22 EINVAL or DEP0190', () => {
    const args = ['skills', 'add', DEFAULT_SKILL_SOURCE, '--yes'];

    expect(resolveNpxInvocation('darwin', args)).toEqual({ cmd: 'npx', args });
    expect(resolveNpxInvocation('linux', args)).toEqual({ cmd: 'npx', args });

    // Windows branch 1a: sibling npx-cli.js from npm_execpath
    const winExecPath = 'C:\\Program Files\\nodejs\\node.exe';
    const npmExecPath = 'C:\\Users\\dev\\AppData\\Roaming\\npm\\node_modules\\npm\\bin\\npm-cli.js';
    const siblingNpxCli = 'C:\\Users\\dev\\AppData\\Roaming\\npm\\node_modules\\npm\\bin\\npx-cli.js';
    expect(
      resolveNpxInvocation(
        'win32',
        args,
        { npm_execpath: npmExecPath },
        winExecPath,
        (p) => p === siblingNpxCli,
      ),
    ).toEqual({
      cmd: winExecPath,
      args: [siblingNpxCli, ...args],
    });

    // Windows branch 1b: npx-cli.js next to node.exe
    const nodeBundledNpxCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npx-cli.js';
    expect(
      resolveNpxInvocation(
        'win32',
        args,
        {},
        winExecPath,
        (p) => p === nodeBundledNpxCli,
      ),
    ).toEqual({
      cmd: winExecPath,
      args: [nodeBundledNpxCli, ...args],
    });

    // Windows branch 2: cmd.exe /d /s /c fallback with verbatim quoting when npx-cli.js is absent
    expect(
      resolveNpxInvocation(
        'win32',
        ['skills', 'add', './my repo', '--skill', 'a&b%1'],
        {},
        winExecPath,
        () => false,
      ),
    ).toEqual({
      cmd: 'cmd.exe',
      args: ['/d', '/s', '/c', '"npx.cmd skills add ^"./my repo^" --skill a^&b^%1"'],
      windowsVerbatimArguments: true,
    });

    expect(quoteWin32CmdArg('plain-arg')).toBe('plain-arg');
    expect(quoteWin32CmdArg('')).toBe('^"^"');
    expect(quoteWin32CmdArg('say "hi"')).toBe('^"say \\^"hi\\^"^"');
  });
});
