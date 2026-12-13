import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILLS_CLI_PACKAGE } from '../src/skill-shim.js';

const here = dirname(fileURLToPath(import.meta.url));
const cliRoot = resolve(here, '..');
const binPath = resolve(cliRoot, 'bin/aistacks.mjs');

const STACK_YAML = [
  'version: 1',
  'archetype: coding-agent',
  'strategy: multi-vendor',
  'primitives:',
  '  model: { provider: anthropic, choice: "Claude Opus 4.x", maturity: GA }',
  '  triggers: { provider: none, why: "IDE only" }',
  'build:',
  '  - "Wire the loop."',
].join('\n');

describe('CLI end-to-end integration via bin/aistacks.mjs', () => {
  let root: string;
  let home: string;
  let proj: string;
  let pkgDir: string;
  let binDir: string;
  let emptyDir: string;
  let npxLogPath: string;
  let isolatedBin: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'aistacks-cli-it-'));
    home = join(root, 'home');
    proj = join(root, 'proj');
    pkgDir = join(root, 'pkg');
    binDir = join(root, 'fake-bin');
    emptyDir = join(root, 'empty-bin');
    npxLogPath = join(root, 'npx-invocations.jsonl');

    mkdirSync(home, { recursive: true });
    mkdirSync(proj, { recursive: true });
    mkdirSync(join(pkgDir, 'bin'), { recursive: true });
    mkdirSync(binDir, { recursive: true });
    mkdirSync(emptyDir, { recursive: true });

    // Stage a dist-less launcher pointing at current src/ so stale dist/ cannot mask edits.
    copyFileSync(binPath, join(pkgDir, 'bin', 'aistacks.mjs'));
    symlinkSync(join(cliRoot, 'src'), join(pkgDir, 'src'), 'dir');
    symlinkSync(join(cliRoot, 'node_modules'), join(pkgDir, 'node_modules'), 'dir');
    symlinkSync(join(cliRoot, 'package.json'), join(pkgDir, 'package.json'), 'file');
    isolatedBin = join(pkgDir, 'bin', 'aistacks.mjs');

    if (process.platform !== 'win32') {
      const fakeNpxJs = join(binDir, 'fake-npx.mjs');
      writeFileSync(
        fakeNpxJs,
        [
          "import { appendFileSync } from 'node:fs';",
          'const logPath = process.env.FAKE_NPX_LOG;',
          'if (logPath) appendFileSync(logPath, JSON.stringify(process.argv.slice(2)) + "\\n");',
          'const code = Number(process.env.FAKE_NPX_EXIT_CODE ?? 0);',
          'process.exit(code);',
        ].join('\n'),
      );
      const fakeNpxSh = join(binDir, 'npx');
      writeFileSync(fakeNpxSh, `#!/bin/sh\nexec "${process.execPath}" "${fakeNpxJs}" "$@"\n`);
      chmodSync(fakeNpxSh, 0o755);
    }
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function runCli(args: string[], extraEnv: Record<string, string> = {}) {
    return spawnSync(process.execPath, [isolatedBin, ...args], {
      encoding: 'utf8',
      cwd: proj,
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        FAKE_NPX_LOG: npxLogPath,
        ...extraEnv,
      },
    });
  }

  function readNpxCalls(): string[][] {
    if (!existsSync(npxLogPath)) return [];
    return readFileSync(npxLogPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as string[]);
  }

  it('delegates install, update, and uninstall to npx skills and propagates exit codes', () => {
    if (process.platform === 'win32') return;

    const rInstall = runCli([
      'install',
      'build-on-aws',
      'define-agent-stack',
      '--global',
      '--copy',
      '--agent',
      'claude-code',
      '--yes',
      '--full-depth',
    ]);
    expect(rInstall.status).toBe(0);

    const rLocal = runCli(['install', '--source', './local-pack', '--local']);
    expect(rLocal.status).toBe(0);

    const rUpdate = runCli(['update', '--yes']);
    expect(rUpdate.status).toBe(0);

    const rUninstall = runCli(['uninstall', 'build-on-aws', '--global']);
    expect(rUninstall.status).toBe(0);

    expect(readNpxCalls()).toEqual([
      [
        '--yes',
        SKILLS_CLI_PACKAGE,
        'add',
        'timothyjordan/aistacks',
        '--skill',
        'build-on-aws',
        '--skill',
        'define-agent-stack',
        '--global',
        '--copy',
        '--agent',
        'claude-code',
        '--yes',
        '--full-depth',
      ],
      [SKILLS_CLI_PACKAGE, 'add', './local-pack'],
      ['--yes', SKILLS_CLI_PACKAGE, 'update', '--yes'],
      [SKILLS_CLI_PACKAGE, 'remove', '--skill', 'build-on-aws', '--global'],
    ]);

    const rFail = runCli(['install', 'build-on-aws'], { FAKE_NPX_EXIT_CODE: '3' });
    expect(rFail.status).toBe(3);
  });

  it('blocks uninstall --all without invoking npx and handles missing npx (ENOENT) cleanly', () => {
    if (process.platform === 'win32') return;

    const rAll = runCli(['uninstall', '--all']);
    expect(rAll.status).toBe(1);
    expect(rAll.stderr).toMatch(/npx skills remove/i);
    const rStar = runCli(['uninstall', '*']);
    expect(rStar.status).toBe(1);
    expect(rStar.stderr).toMatch(/npx skills remove/i);
    expect(readNpxCalls()).toEqual([]);

    const rNoNpx = runCli(['install'], { PATH: emptyDir });
    expect(rNoNpx.status).toBe(1);
    expect(rNoNpx.stderr).toContain(`npx ${SKILLS_CLI_PACKAGE} add timothyjordan/aistacks`);
    expect(rNoNpx.stderr).not.toContain('at runSkillShim');
  });

  it('runs Three-Tier stack apply, --check, --no-agents-md, --inline, and stack show end-to-end', () => {
    writeFileSync(join(proj, 'stack.yaml'), STACK_YAML);
    writeFileSync(
      join(proj, 'AGENTS.md'),
      '# AGENTS.md\n\n<!-- reporig:start -->\n## Rules\n<!-- reporig:end -->\n',
    );

    const applyRes = runCli(['stack', 'apply', '--from', 'stack.yaml']);
    expect(applyRes.status).toBe(0);

    const tier3Path = join(proj, '.agents', 'references', 'agent-stack.md');
    const agentsPath = join(proj, 'AGENTS.md');
    expect(existsSync(tier3Path)).toBe(true);
    expect(readFileSync(tier3Path, 'utf8')).toContain('Claude Opus 4.x');

    const agentsContent = readFileSync(agentsPath, 'utf8');
    expect(agentsContent).toContain('.agents/references/agent-stack.md');
    expect(agentsContent.indexOf('<!-- aistacks:stack:end -->')).toBeLessThan(
      agentsContent.indexOf('<!-- reporig:start -->'),
    );

    const checkClean = runCli(['stack', 'apply', '--from', 'stack.yaml', '--check']);
    expect(checkClean.status).toBe(0);

    // Drift on Tier 3 file alone causes --check to exit 1 without mutating files.
    const savedTier3 = readFileSync(tier3Path, 'utf8');
    writeFileSync(tier3Path, savedTier3.replace('Claude Opus 4.x', 'Claude Sonnet 4.x'));
    const checkDrift = runCli(['stack', 'apply', '--from', 'stack.yaml', '--check']);
    expect(checkDrift.status).toBe(1);
    expect(readFileSync(tier3Path, 'utf8')).toContain('Claude Sonnet 4.x');

    // Re-apply reconciles Tier 3 back to stack.yaml.
    expect(runCli(['stack', 'apply', '--from', 'stack.yaml']).status).toBe(0);
    const showRes = runCli(['stack', 'show', '-o', 'json']);
    expect(showRes.status).toBe(0);
    const shown = JSON.parse(showRes.stdout);
    expect(shown.primitives.model.choice).toBe('Claude Opus 4.x');

    // --no-agents-md writes Tier 3 to a custom path without touching a separate AGENTS.md.
    const altProj = join(root, 'alt-proj');
    mkdirSync(altProj, { recursive: true });
    writeFileSync(join(altProj, 'stack.yaml'), STACK_YAML);
    const noAgentsRes = runCli([
      'stack',
      'apply',
      '--from',
      join(altProj, 'stack.yaml'),
      '--stack-file',
      join(altProj, 'custom-stack.md'),
      '--agents-file',
      join(altProj, 'AGENTS.md'),
      '--no-agents-md',
    ]);
    expect(noAgentsRes.status).toBe(0);
    expect(existsSync(join(altProj, 'custom-stack.md'))).toBe(true);
    expect(existsSync(join(altProj, 'AGENTS.md'))).toBe(false);

    // --inline writes directly to AGENTS.md and stack show --inline reads it.
    const inlineRes = runCli([
      'stack',
      'apply',
      '--from',
      join(altProj, 'stack.yaml'),
      '--file',
      join(altProj, 'AGENTS.md'),
      '--inline',
    ]);
    expect(inlineRes.status).toBe(0);
    expect(readFileSync(join(altProj, 'AGENTS.md'), 'utf8')).toContain('```yaml aistacks-stack');
    const showInline = runCli([
      'stack',
      'show',
      '--file',
      join(altProj, 'AGENTS.md'),
      '--inline',
      '-o',
      'json',
    ]);
    expect(showInline.status).toBe(0);
    expect(JSON.parse(showInline.stdout).primitives.model.provider).toBe('anthropic');
  });
});
