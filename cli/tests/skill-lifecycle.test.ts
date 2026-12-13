import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runSkill, type SkillRunDeps, type SkillRunOptions } from '../src/skill/run.ts';
import { computeUninstallPlan } from '../src/skill/plan.ts';
import { nodeFs } from '../src/skill/fsFacade.ts';
import { loadCatalog } from '../src/skill/catalog.ts';
import { resolveSkillsRoot } from '../src/skill/source.ts';
import { agentByName, sharedSkillsDir, type PathCtx } from '../src/skill/registry.ts';
import { effectiveSkillMode, readManifest } from '../src/skill/manifest.ts';

const fs = nodeFs();
const catalog = loadCatalog(fs, resolveSkillsRoot(process.env));

const failPicker = {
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
} as unknown as SkillRunDeps['picker'];

function readJson(p: string): any {
  return JSON.parse(readFileSync(p, 'utf8'));
}

describe('AUD-003: CLI skill lifecycle, manifest-driven update, link-mode/scoped uninstall, blocked targets', () => {
  let root: string;
  let home: string;
  let proj: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'aistacks-lifecycle-'));
    home = join(root, 'home');
    proj = join(root, 'proj');
    mkdirSync(home, { recursive: true });
    mkdirSync(proj, { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function makeCtx(): PathCtx {
    return { home, cwd: proj, env: {} };
  }

  function run(opts: SkillRunOptions, logs: string[] = []) {
    const deps: SkillRunDeps = {
      ctx: makeCtx(),
      fs,
      picker: failPicker,
      catalog,
      log: (m) => logs.push(m),
      interactive: false,
    };
    return runSkill(opts, deps);
  }

  describe('manifest-driven update', () => {
    it('reports "Nothing installed to update." and exits 0 when no manifests exist (text & json)', async () => {
      // Even when agent config dirs exist on disk, update must not install anything unrecorded.
      mkdirSync(join(home, '.claude'), { recursive: true });
      mkdirSync(join(home, '.cursor'), { recursive: true });

      const textLogs: string[] = [];
      const textRes = await run({ action: 'update', global: true, yes: true }, textLogs);
      expect(textRes.exitCode).toBe(0);
      expect(textRes.plan).toEqual([]);
      expect(textRes.applied).toEqual([]);
      expect(textRes.drift).toBe(false);
      expect(textLogs).toEqual(['Nothing installed to update.']);
      expect(existsSync(join(home, '.claude', 'skills'))).toBe(false);
      expect(existsSync(join(home, '.cursor', 'skills'))).toBe(false);

      const jsonLogs: string[] = [];
      const jsonRes = await run({ action: 'update', global: true, yes: true, output: 'json' }, jsonLogs);
      expect(jsonRes.exitCode).toBe(0);
      expect(jsonLogs).toHaveLength(1);
      const parsed = JSON.parse(jsonLogs[0]!);
      expect(parsed.plan).toEqual([]);
      expect(parsed.drift).toBe(false);
      expect(parsed.applied).toBe(false);
    });

    it('refreshes only the 1 installed skill in link mode and never installs all 27 catalog skills or converts to copy', async () => {
      // Detect both claude and cursor on disk, but install only 1 skill for claude in link mode.
      mkdirSync(join(home, '.claude'), { recursive: true });
      mkdirSync(join(home, '.cursor'), { recursive: true });

      const installRes = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(installRes.exitCode).toBe(0);

      // Make the shared copy stale while keeping valid frontmatter name.
      const sharedSkillMd = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      writeFileSync(sharedSkillMd, '---\nname: build-on-aws\ndescription: stale\n---\nstale body\n');

      const updateRes = await run({ action: 'update', global: true, yes: true });
      expect(updateRes.exitCode).toBe(0);
      expect(updateRes.mode).toBe('link');
      expect(updateRes.drift).toBe(true);

      // Shared copy refreshed, claude still has ONLY build-on-aws as a symlink.
      expect(readFileSync(sharedSkillMd, 'utf8')).not.toContain('stale body');
      const claudeLink = join(home, '.claude', 'skills', 'build-on-aws');
      expect(lstatSync(claudeLink).isSymbolicLink()).toBe(true);
      expect(existsSync(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe(false);
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe(false);
      expect(existsSync(join(home, '.cursor', 'skills'))).toBe(false);

      // Manifests stay in link mode with only that 1 skill.
      const claudeManifest = readJson(join(home, '.claude', 'skills', '.aistacks', 'installed.json'));
      expect(claudeManifest.mode).toBe('link');
      expect(claudeManifest.skills.map((s: any) => s.name)).toEqual(['build-on-aws']);
      const sharedManifest = readJson(join(home, '.agents', 'skills', '.aistacks', 'installed.json'));
      expect(sharedManifest.mode).toBe('link');
      expect(sharedManifest.skills.map((s: any) => s.name)).toEqual(['build-on-aws']);
    });

    it('preserves distinct installed subsets and modes across agents during update without cross-pollinating', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cursor'],
        skills: ['build-on-vercel', 'choose-inference'],
      });

      // Make one skill stale in each agent.
      const sharedAws = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      const cursorVercel = join(home, '.cursor', 'skills', 'build-on-vercel', 'SKILL.md');
      writeFileSync(sharedAws, '---\nname: build-on-aws\n---\nold aws\n');
      writeFileSync(cursorVercel, '---\nname: build-on-vercel\n---\nold vercel\n');

      const res = await run({ action: 'update', global: true, yes: true });
      expect(res.exitCode).toBe(0);

      // Both refreshed.
      expect(readFileSync(sharedAws, 'utf8')).not.toContain('old aws');
      expect(readFileSync(cursorVercel, 'utf8')).not.toContain('old vercel');

      // Modes preserved: claude is still symlink, cursor is still real copies.
      expect(lstatSync(join(home, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(lstatSync(join(home, '.cursor', 'skills', 'build-on-vercel')).isSymbolicLink()).toBe(false);
      expect(lstatSync(join(home, '.cursor', 'skills', 'choose-inference')).isSymbolicLink()).toBe(false);

      // No unrequested skills leaked across agents.
      expect(existsSync(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe(false);
      expect(existsSync(join(home, '.claude', 'skills', 'choose-inference'))).toBe(false);
      expect(existsSync(join(home, '.cursor', 'skills', 'build-on-aws'))).toBe(false);
    });

    it('deduplicates shared writes when multiple link-mode agents share a skill and honors --agent and --copy/--link overrides', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws'],
      });

      const sharedAws = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      writeFileSync(sharedAws, '---\nname: build-on-aws\n---\nold\n');

      const res = await run({ action: 'update', global: true, yes: true });
      expect(res.exitCode).toBe(0);
      const sharedEntries = res.plan.filter((e) => e.agent === '(shared)');
      expect(sharedEntries).toHaveLength(1);

      // --agent scoped to an agent with no manifest does nothing.
      const windsurfLogs: string[] = [];
      const windsurfRes = await run(
        { action: 'update', global: true, yes: true, agent: ['windsurf'] },
        windsurfLogs,
      );
      expect(windsurfRes.exitCode).toBe(0);
      expect(windsurfLogs).toEqual(['Nothing installed to update.']);

      // Explicit --copy override switches only the requested agent to copy mode.
      const copyRes = await run({
        action: 'update',
        global: true,
        yes: true,
        copy: true,
        agent: ['claude'],
      });
      expect(copyRes.exitCode).toBe(0);
      expect(lstatSync(join(home, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(false);
      expect(lstatSync(join(home, '.cursor', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(readJson(join(home, '.claude', 'skills', '.aistacks', 'installed.json')).mode).toBe('copy');
    });

    it('supports --check drift reporting and refreshes shared-dir agent installs (e.g. cline)', async () => {
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cline'],
        skills: ['build-on-aws'],
      });

      const sharedAws = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      writeFileSync(sharedAws, '---\nname: build-on-aws\n---\nold\n');

      const checkRes = await run({ action: 'update', global: true, check: true });
      expect(checkRes.exitCode).toBe(1);
      expect(checkRes.drift).toBe(true);
      expect(readFileSync(sharedAws, 'utf8')).toContain('old'); // not mutated

      const applyRes = await run({ action: 'update', global: true, yes: true });
      expect(applyRes.exitCode).toBe(0);
      expect(readFileSync(sharedAws, 'utf8')).not.toContain('old');

      const cleanCheck = await run({ action: 'update', global: true, check: true });
      expect(cleanCheck.exitCode).toBe(0);
      expect(cleanCheck.drift).toBe(false);
    });

    it('refuses --local update when an agent dir symlinks outside the project root', async () => {
      const outside = join(root, 'outside');
      mkdirSync(outside, { recursive: true });
      symlinkSync(outside, join(proj, '.claude'));

      const res = await run({ action: 'update', local: true, yes: true, agent: ['claude'] });
      expect(res.exitCode).toBe(1);
      expect(res.applied).toEqual([]);
    });

    it('preserves sharedDir link mode during unscoped update of a legacy link install so full uninstall still cleans agent symlinks', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      // Simulate a legacy pre-PR link install: only ~/.agents/skills has a manifest.
      rmSync(join(home, '.claude', 'skills', '.aistacks'), { recursive: true, force: true });
      const sharedSkillMd = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      writeFileSync(sharedSkillMd, '---\nname: build-on-aws\n---\nold legacy body\n');

      // Unscoped update refreshes the shared copy and keeps shared manifest in 'link' mode.
      const upd = await run({ action: 'update', global: true, yes: true });
      expect(upd.exitCode).toBe(0);
      expect(readFileSync(sharedSkillMd, 'utf8')).not.toContain('old legacy body');
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('link');

      // Subsequent full uninstall removes claude's symlink too (no dangling link left behind).
      const un = await run({ action: 'uninstall', global: true, yes: true });
      expect(un.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });

    it('preserves sharedDir link mode when update --agent targets a shared-dir agent without --copy', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('link');

      // Running update --agent cline without --copy must not flip sharedDir to 'copy'.
      const upd = await run({ action: 'update', global: true, yes: true, agent: ['cline'] });
      expect(upd.exitCode).toBe(0);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('link');

      // Uninstalling claude still garbage-collects sharedDir cleanly.
      const un = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(un.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });

    it('preserves per-skill modes across copy -> link installs in the same agent dir through update and uninstall', async () => {
      // Install build-on-aws as copy, then build-on-vercel as link in the SAME agent dir.
      const i1 = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(i1.exitCode).toBe(0);
      const i2 = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-vercel'],
      });
      expect(i2.exitCode).toBe(0);

      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('symlink');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');

      // Manifest records per-skill effective modes accurately.
      const claudeManifestBefore = readManifest(fs, join(home, '.claude', 'skills'))!;
      expect(claudeManifestBefore).not.toBeNull();
      const byNameBefore = new Map(
        claudeManifestBefore.skills.map((s) => [s.name, effectiveSkillMode(claudeManifestBefore, s)]),
      );
      expect(byNameBefore.get('build-on-aws')).toBe('copy');
      expect(byNameBefore.get('build-on-vercel')).toBe('link');

      // Make both skills stale, then run plain unscoped update.
      const claudeAwsMd = join(home, '.claude', 'skills', 'build-on-aws', 'SKILL.md');
      const sharedVercelMd = join(home, '.agents', 'skills', 'build-on-vercel', 'SKILL.md');
      writeFileSync(claudeAwsMd, '---\nname: build-on-aws\n---\nstale copy\n');
      writeFileSync(sharedVercelMd, '---\nname: build-on-vercel\n---\nstale shared\n');

      const upd = await run({ action: 'update', global: true, yes: true });
      expect(upd.exitCode).toBe(0);

      // Both refreshed WITHOUT converting either skill's mode.
      expect(readFileSync(claudeAwsMd, 'utf8')).not.toContain('stale copy');
      expect(readFileSync(sharedVercelMd, 'utf8')).not.toContain('stale shared');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('symlink');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');

      // Uninstalling claude removes both the copy dir and the symlink AND GCs build-on-vercel from sharedDir.
      const un = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(un.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe('none');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });

    it('preserves per-skill modes across link -> copy installs in the same agent dir through update and uninstall', async () => {
      // Reverse order: build-on-aws as link, then build-on-vercel as copy in claude.
      const i1 = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(i1.exitCode).toBe(0);
      const i2 = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-vercel'],
      });
      expect(i2.exitCode).toBe(0);

      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('symlink');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('dir');

      const sharedAwsMd = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      const claudeVercelMd = join(home, '.claude', 'skills', 'build-on-vercel', 'SKILL.md');
      writeFileSync(sharedAwsMd, '---\nname: build-on-aws\n---\nstale shared\n');
      writeFileSync(claudeVercelMd, '---\nname: build-on-vercel\n---\nstale copy\n');

      // Plain unscoped update keeps build-on-aws as symlink and build-on-vercel as real dir.
      const upd = await run({ action: 'update', global: true, yes: true });
      expect(upd.exitCode).toBe(0);
      expect(readFileSync(sharedAwsMd, 'utf8')).not.toContain('stale shared');
      expect(readFileSync(claudeVercelMd, 'utf8')).not.toContain('stale copy');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('symlink');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe('none');

      // Uninstalling claude cleans both symlink & copy and GCs shared build-on-aws cleanly.
      const un = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(un.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });

    it('normalizes mixed-mode manifest on partial uninstall and preserves per-skill modes on mixed sharedDir', async () => {
      // cline owns build-on-aws in sharedDir (copy); claude links build-on-vercel into sharedDir (link).
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cline'],
        skills: ['build-on-aws'],
      });
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-vercel'],
      });
      // Also install build-on-aws as a copy in claude so claude is mixed too.
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });

      // Unscoped update preserves every skill's mode across both claude and sharedDir.
      const upd = await run({ action: 'update', global: true, yes: true });
      expect(upd.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('symlink');

      // Partially uninstall ONLY build-on-vercel from claude:
      // - removes claude's symlink and GCs build-on-vercel from sharedDir (it was 'link' in sharedDir)
      // - preserves cline's copy-mode build-on-aws in sharedDir and normalizes sharedDir to uniform 'copy'
      // - normalizes claude's manifest to uniform 'copy' for remaining build-on-aws
      const partial = await run({
        action: 'uninstall',
        global: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-vercel'],
      });
      expect(partial.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe('none');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('dir');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('dir');

      const claudeAfter = readManifest(fs, join(home, '.claude', 'skills'))!;
      expect(claudeAfter.mode).toBe('copy');
      expect(claudeAfter.skills).toEqual([{ name: 'build-on-aws', family: 'providers' }]);

      const sharedAfter = readManifest(fs, join(home, '.agents', 'skills'))!;
      expect(sharedAfter.mode).toBe('copy');
      expect(sharedAfter.skills).toEqual([{ name: 'build-on-aws', family: 'providers' }]);
    });
  });

  describe('link-mode manifests, clean uninstall, and --agent scoping', () => {
    it('writes link-mode manifests to every touched agent dir and sharedDir, and scopes --agent uninstall with GC', async () => {
      const installRes = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws'],
      });
      expect(installRes.exitCode).toBe(0);

      // All three directories have link-mode manifests.
      for (const dir of [
        join(home, '.claude', 'skills'),
        join(home, '.cursor', 'skills'),
        join(home, '.agents', 'skills'),
      ]) {
        const m = readManifest(fs, dir);
        expect(m?.mode).toBe('link');
        expect(m?.skills.map((s) => s.name)).toEqual(['build-on-aws']);
      }

      // Uninstall only claude: removes claude symlink + manifest, keeps cursor + shared working!
      const u1 = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(u1.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(lstatSync(join(home, '.cursor', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(existsSync(join(home, '.cursor', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(readManifest(fs, join(home, '.cursor', 'skills'))?.skills.map((s) => s.name)).toEqual(['build-on-aws']);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.skills.map((s) => s.name)).toEqual(['build-on-aws']);

      // Uninstall cursor (last referencing agent): removes cursor symlink + GC's shared copy & manifest!
      const u2 = await run({ action: 'uninstall', global: true, yes: true, agent: ['cursor'] });
      expect(u2.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.cursor', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
      expect(readManifest(fs, join(home, '.cursor', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();

      // Verify order: cursor symlink removed BEFORE shared target.
      const paths = u2.plan.map((e) => e.path);
      expect(paths.indexOf(join(home, '.cursor', 'skills', 'build-on-aws'))).toBeLessThan(
        paths.indexOf(join(home, '.agents', 'skills', 'build-on-aws')),
      );
    });

    it('full link uninstall removes all agent symlinks before shared targets leaving zero dangling symlinks', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });

      const res = await run({ action: 'uninstall', global: true, yes: true });
      expect(res.exitCode).toBe(0);

      for (const skill of ['build-on-aws', 'build-on-vercel']) {
        expect(fs.lstatKind(join(home, '.claude', 'skills', skill))).toBe('none');
        expect(fs.lstatKind(join(home, '.cursor', 'skills', skill))).toBe('none');
        expect(fs.lstatKind(join(home, '.agents', 'skills', skill))).toBe('none');
      }
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.cursor', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();

      // Every symlink entry precedes every shared removal entry.
      const sharedDir = sharedSkillsDir(makeCtx(), 'global');
      const lastSymlinkIdx = Math.max(
        ...res.plan.map((e, i) => (e.reason === 'symlink' ? i : -1)),
      );
      const firstSharedIdx = res.plan.findIndex((e) => e.path.startsWith(sharedDir));
      expect(lastSymlinkIdx).toBeGreaterThanOrEqual(0);
      expect(firstSharedIdx).toBeGreaterThan(lastSymlinkIdx);
    });

    it('removes broken/dangling symlinks pointing into sharedSkillsDir, but never foreign dangling symlinks', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });

      // Manually delete shared target for build-on-aws -> claude symlink is now dangling!
      rmSync(join(home, '.agents', 'skills', 'build-on-aws'), { recursive: true, force: true });

      // Replace build-on-vercel symlink with a dangling FOREIGN symlink outside sharedSkillsDir.
      rmSync(join(home, '.claude', 'skills', 'build-on-vercel'), { recursive: true, force: true });
      symlinkSync(join(root, 'nonexistent-foreign-dir'), join(home, '.claude', 'skills', 'build-on-vercel'));

      const plan = computeUninstallPlan({
        scope: 'global',
        ctx: makeCtx(),
        fs,
        agents: [agentByName('claude')!],
      });
      const removedPaths = plan.map((e) => e.path);
      expect(removedPaths).toContain(join(home, '.claude', 'skills', 'build-on-aws'));
      expect(removedPaths).not.toContain(join(home, '.claude', 'skills', 'build-on-vercel'));
    });

    it('cleans legacy link-mode symlinks on full uninstall even when per-agent manifest is absent', async () => {
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      // Simulate a pre-fix install where only sharedSkillsDir had a manifest.
      rmSync(join(home, '.claude', 'skills', '.aistacks'), { recursive: true, force: true });

      const res = await run({ action: 'uninstall', global: true, yes: true });
      expect(res.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
    });

    it('copy install for claude + cline -> uninstall --agent claude leaves ~/.agents/skills completely untouched', async () => {
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude', 'cline'],
        skills: ['build-on-aws'],
      });

      const sharedSkill = join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md');
      const sharedManifestPath = join(home, '.agents', 'skills', '.aistacks', 'installed.json');
      const sharedManifestBefore = readFileSync(sharedManifestPath, 'utf8');

      const res = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(res.exitCode).toBe(0);

      expect(existsSync(join(home, '.claude', 'skills', 'build-on-aws'))).toBe(false);
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      // ~/.agents/skills (owned by cline) must be completely untouched!
      expect(existsSync(sharedSkill)).toBe(true);
      expect(readFileSync(sharedManifestPath, 'utf8')).toBe(sharedManifestBefore);
    });

    it('does not garbage-collect sharedSkillsDir on --agent link uninstall when sharedSkillsDir holds a copy-mode install', async () => {
      // cline installs copy-mode into ~/.agents/skills; claude symlinks to it.
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cline'],
        skills: ['build-on-aws'],
      });
      mkdirSync(join(home, '.claude', 'skills', '.aistacks'), { recursive: true });
      symlinkSync(
        join(home, '.agents', 'skills', 'build-on-aws'),
        join(home, '.claude', 'skills', 'build-on-aws'),
      );
      writeFileSync(
        join(home, '.claude', 'skills', '.aistacks', 'installed.json'),
        JSON.stringify({
          version: '0.1.0',
          mode: 'link',
          skills: [{ name: 'build-on-aws', family: 'providers' }],
        }),
      );

      const res = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(res.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      // sharedDir copy-mode install for cline is preserved!
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');
    });

    it('preserves sharedSkillsDir copy-mode manifest across subsequent --link install and --agent uninstall (global cline & local codex)', async () => {
      // Global: cline (copy) -> claude (--link) -> uninstall --agent claude
      const g1 = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cline'],
        skills: ['build-on-aws'],
      });
      expect(g1.exitCode).toBe(0);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');

      const g2 = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(g2.exitCode).toBe(0);
      expect(lstatSync(join(home, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(readManifest(fs, join(home, '.claude', 'skills'))?.mode).toBe('link');
      // sharedDir manifest must NOT be downgraded from 'copy' to 'link'.
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');

      const g3 = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(g3.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
      ]);

      // Local: codex (copy) -> claude (--link) -> uninstall --local --agent claude
      const l1 = await run({
        action: 'install',
        local: true,
        copy: true,
        yes: true,
        agent: ['codex'],
        skills: ['build-on-aws'],
      });
      expect(l1.exitCode).toBe(0);
      expect(readManifest(fs, join(proj, '.agents', 'skills'))?.mode).toBe('copy');

      const l2 = await run({
        action: 'install',
        local: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(l2.exitCode).toBe(0);
      expect(readManifest(fs, join(proj, '.agents', 'skills'))?.mode).toBe('copy');

      const l3 = await run({ action: 'uninstall', local: true, yes: true, agent: ['claude'] });
      expect(l3.exitCode).toBe(0);
      expect(fs.lstatKind(join(proj, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(existsSync(join(proj, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(readManifest(fs, join(proj, '.agents', 'skills'))?.mode).toBe('copy');
    });

    it('preserves shared copy when uninstalling copy-mode shared-dir agent while another agent symlinks to it, then GCs when last symlink uninstalls', async () => {
      // cline installs 2 skills in copy mode; claude links only build-on-aws.
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cline'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });
      await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');

      // Uninstall cline: unreferenced build-on-vercel is removed, but build-on-aws
      // stays intact so claude's symlink never dangles; shared manifest becomes 'link'.
      const uCline = await run({ action: 'uninstall', global: true, yes: true, agent: ['cline'] });
      expect(uCline.exitCode).toBe(0);
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe(false);
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(lstatSync(join(home, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(existsSync(join(home, '.claude', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      const sharedAfterCline = readManifest(fs, join(home, '.agents', 'skills'));
      expect(sharedAfterCline?.mode).toBe('link');
      expect(sharedAfterCline?.skills.map((s) => s.name)).toEqual(['build-on-aws']);

      // Now uninstall claude (last referencing agent): cleans both claude symlink AND shared copy!
      const uClaude = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(uClaude.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });

    it('combined --link install for claude + cline keeps shared copy after uninstall --agent claude, then cleans up on uninstall --agent cline', async () => {
      const inst = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cline'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });
      expect(inst.exitCode).toBe(0);
      expect(lstatSync(join(home, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(readManifest(fs, join(home, '.claude', 'skills'))?.mode).toBe('link');
      // Because cline reads ~/.agents/skills directly, sharedDir records mode 'copy'.
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');

      // Uninstall claude: removes claude symlinks, preserves ~/.agents/skills for cline!
      const uClaude = await run({ action: 'uninstall', global: true, yes: true, agent: ['claude'] });
      expect(uClaude.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-vercel'))).toBe('none');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(existsSync(join(home, '.agents', 'skills', 'build-on-vercel', 'SKILL.md'))).toBe(true);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('copy');

      // Uninstall cline: now removes ~/.agents/skills cleanly.
      const uCline = await run({ action: 'uninstall', global: true, yes: true, agent: ['cline'] });
      expect(uCline.exitCode).toBe(0);
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-aws'))).toBe('none');
      expect(fs.lstatKind(join(home, '.agents', 'skills', 'build-on-vercel'))).toBe('none');
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });

    it('local scope copy install for claude + codex -> uninstall --local --agent claude leaves .agents/skills untouched', async () => {
      await run({
        action: 'install',
        local: true,
        copy: true,
        yes: true,
        agent: ['claude', 'codex'],
        skills: ['build-on-aws'],
      });

      const res = await run({ action: 'uninstall', local: true, yes: true, agent: ['claude'] });
      expect(res.exitCode).toBe(0);
      expect(existsSync(join(proj, '.claude', 'skills', 'build-on-aws'))).toBe(false);
      expect(existsSync(join(proj, '.agents', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
      expect(readManifest(fs, join(proj, '.agents', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
      ]);
    });
  });

  describe('per-directory manifest pruning & orphan cleanup', () => {
    it('prunes each directory manifest using only skills removed from that directory', async () => {
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });

      // Replace cursor's build-on-aws with a foreign skill so uninstall skips cursor/build-on-aws
      // while removing claude/build-on-aws, claude/build-on-vercel, and cursor/build-on-vercel.
      writeFileSync(
        join(home, '.cursor', 'skills', 'build-on-aws', 'SKILL.md'),
        '---\nname: foreign-skill\n---\nmine\n',
      );

      const res = await run({ action: 'uninstall', global: true, yes: true });
      expect(res.exitCode).toBe(0);

      // Claude manifest fully removed.
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      // Cursor manifest pruned ONLY build-on-vercel, NOT build-on-aws (which was not removed from cursor).
      expect(readManifest(fs, join(home, '.cursor', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
      ]);
      expect(existsSync(join(home, '.cursor', 'skills', 'build-on-aws', 'SKILL.md'))).toBe(true);
    });

    it('prunes orphaned manifest entries whose skill dirs were manually deleted', async () => {
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });

      // User manually deletes build-on-vercel from disk.
      rmSync(join(home, '.claude', 'skills', 'build-on-vercel'), { recursive: true, force: true });

      // Uninstalling build-on-aws should also prune the orphaned build-on-vercel entry -> manifest deleted.
      const res = await run({
        action: 'uninstall',
        global: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(res.exitCode).toBe(0);
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();

      // Also cleans up when ONLY orphaned entries remain.
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cursor'],
        skills: ['build-on-aws'],
      });
      rmSync(join(home, '.cursor', 'skills', 'build-on-aws'), { recursive: true, force: true });
      const orphanOnly = await run({ action: 'uninstall', global: true, yes: true, agent: ['cursor'] });
      expect(orphanOnly.exitCode).toBe(0);
      expect(readManifest(fs, join(home, '.cursor', 'skills'))).toBeNull();
    });
  });

  describe('blocked install targets and up-to-date manifest sync', () => {
    it('excludes blocked foreign skills from manifests, avoids "Already up to date.", and exits 1', async () => {
      const foreignDir = join(home, '.claude', 'skills', 'build-on-aws');
      mkdirSync(foreignDir, { recursive: true });
      writeFileSync(join(foreignDir, 'SKILL.md'), '---\nname: not-ours\n---\nforeign\n');

      // First run (command install may be actionable, skill is blocked).
      const logs1: string[] = [];
      const res1 = await run(
        { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
        logs1,
      );
      expect(res1.exitCode).toBe(1);
      expect(logs1.join('\n')).not.toContain('Already up to date.');
      expect(logs1.join('\n')).toContain('blocked');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();

      // Second run (zero actionable writes AND zero command writes, still blocked).
      const logs2: string[] = [];
      const res2 = await run(
        { action: 'install', global: true, yes: true, agent: ['claude'], skills: ['build-on-aws'] },
        logs2,
      );
      expect(res2.exitCode).toBe(1);
      expect(logs2.join('\n')).not.toContain('Already up to date.');
      expect(logs2.join('\n')).toContain('blocked');
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
    });

    it('records only succeeded skills per directory when some targets are blocked', async () => {
      // Plant foreign skill in claude for build-on-aws, leave build-on-vercel clean, leave cursor clean.
      const foreignDir = join(home, '.claude', 'skills', 'build-on-aws');
      mkdirSync(foreignDir, { recursive: true });
      writeFileSync(join(foreignDir, 'SKILL.md'), '---\nname: not-ours\n---\nforeign\n');

      const res = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });
      expect(res.exitCode).toBe(1);

      // Claude manifest has ONLY build-on-vercel (blocked build-on-aws omitted).
      expect(readManifest(fs, join(home, '.claude', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-vercel',
      ]);
      // Cursor manifest has BOTH skills.
      expect(readManifest(fs, join(home, '.cursor', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
        'build-on-vercel',
      ]);
    });

    it('ensures manifest is written when all skills are already up-to-date but manifest is missing', async () => {
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cursor'],
        skills: ['build-on-aws'],
      });
      // Delete the manifest while keeping the identical up-to-date skill on disk.
      rmSync(join(home, '.cursor', 'skills', '.aistacks'), { recursive: true, force: true });
      expect(readManifest(fs, join(home, '.cursor', 'skills'))).toBeNull();

      const res = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['cursor'],
        skills: ['build-on-aws'],
      });
      expect(res.exitCode).toBe(0);
      expect(res.applied).toEqual([]);
      expect(readManifest(fs, join(home, '.cursor', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
      ]);
    });

    it('in link mode, excludes blocked agent directory from its manifest while recording succeeded agents & shared', async () => {
      // Plant a foreign directory at claude's build-on-aws target.
      const foreignDir = join(home, '.claude', 'skills', 'build-on-aws');
      mkdirSync(foreignDir, { recursive: true });
      writeFileSync(join(foreignDir, 'SKILL.md'), '---\nname: foreign-dir\n---\nforeign\n');

      const res = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws'],
      });
      expect(res.exitCode).toBe(1);
      // Claude was blocked -> no manifest written for claude.
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      // Cursor and shared succeeded -> both have link-mode manifests.
      expect(readManifest(fs, join(home, '.cursor', 'skills'))?.mode).toBe('link');
      expect(readManifest(fs, join(home, '.cursor', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
      ]);
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.mode).toBe('link');
      expect(readManifest(fs, join(home, '.agents', 'skills'))?.skills.map((s) => s.name)).toEqual([
        'build-on-aws',
      ]);
    });

    it('in link mode, when shared target is blocked by a foreign file, does not symlink agent or record it in manifests', async () => {
      const foreignShared = join(home, '.agents', 'skills', 'build-on-aws');
      mkdirSync(foreignShared, { recursive: true });
      writeFileSync(join(foreignShared, 'SKILL.md'), '---\nname: foreign-shared\n---\nforeign\n');

      const res = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(res.exitCode).toBe(1);
      // Foreign shared file untouched.
      expect(readFileSync(join(foreignShared, 'SKILL.md'), 'utf8')).toContain('foreign');
      // Claude must NOT be symlinked to the foreign shared directory.
      expect(fs.lstatKind(join(home, '.claude', 'skills', 'build-on-aws'))).toBe('none');
      // Neither claude nor sharedDir manifest records the blocked skill.
      expect(readManifest(fs, join(home, '.claude', 'skills'))).toBeNull();
      expect(readManifest(fs, join(home, '.agents', 'skills'))).toBeNull();
    });
  });
});
