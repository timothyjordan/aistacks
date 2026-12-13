import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nodeFs, type SkillFs } from '../src/skill/fsFacade.js';
import { computeInstallPlan } from '../src/skill/plan.js';
import { loadCommands } from '../src/skill/commands.js';
import { loadCatalog } from '../src/skill/catalog.js';
import { resolveSkillsRoot } from '../src/skill/source.js';
import { agentByName, type PathCtx } from '../src/skill/registry.js';
import { effectiveSkillMode, readManifest } from '../src/skill/manifest.js';
import { runSkill, type SkillRunDeps, type SkillRunOptions } from '../src/skill/run.js';

const realFs = nodeFs();
const catalog = loadCatalog(realFs, resolveSkillsRoot(process.env));
const failPicker = {
  selectSkills: () => {
    throw new Error('picker should not be called');
  },
  selectAgents: () => {
    throw new Error('picker should not be called');
  },
  selectMode: () => {
    throw new Error('picker should not be called');
  },
  confirm: () => {
    throw new Error('picker should not be called');
  },
} as unknown as SkillRunDeps['picker'];

const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

describe('AUD-006 & AUD-008: link-mode ownership, atomic fs, I/O error safety, and manifest flushing', () => {
  let root: string;
  let home: string;
  let proj: string;
  const chmodRestore: Array<{ path: string; mode: number }> = [];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'aistacks-aud006-008-'));
    home = join(root, 'home');
    proj = join(root, 'proj');
    mkdirSync(home, { recursive: true });
    mkdirSync(proj, { recursive: true });
    chmodRestore.length = 0;
  });

  afterEach(() => {
    for (const { path, mode } of chmodRestore.reverse()) {
      try {
        chmodSync(path, mode);
      } catch {
        /* ignore cleanup errors */
      }
    }
    rmSync(root, { recursive: true, force: true });
  });

  function makeDeps(overrides: Partial<SkillRunDeps> = {}, logs: string[] = []): SkillRunDeps {
    return {
      ctx: { home, cwd: proj, env: {} },
      fs: realFs,
      picker: failPicker,
      catalog,
      log: (m) => logs.push(m),
      interactive: false,
      ...overrides,
    };
  }

  function run(opts: SkillRunOptions, overrides: Partial<SkillRunDeps> = {}, logs: string[] = []) {
    return runSkill(opts, makeDeps(overrides, logs));
  }

  describe('AUD-006: link-mode ownership checks and blocked shared target propagation', () => {
    it('blocks replacing a foreign symlink in link mode without --force, and replaces it with --force', async () => {
      const foreignDir = join(root, 'custom-skill');
      mkdirSync(foreignDir, { recursive: true });
      writeFileSync(join(foreignDir, 'SKILL.md'), '---\nname: my-custom-skill\n---\nkeep me\n');

      const claudeSkills = join(home, '.claude', 'skills');
      mkdirSync(claudeSkills, { recursive: true });
      const claudeLink = join(claudeSkills, 'build-on-aws');
      symlinkSync(foreignDir, claudeLink);

      const blocked = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(blocked.exitCode).toBe(1);
      const claudeEntry = blocked.plan.find((e) => e.path === claudeLink);
      expect(claudeEntry?.status).toBe('blocked');
      expect(claudeEntry?.op).toBe('noop');
      expect(claudeEntry?.reason).toContain('foreign symlink');
      // Foreign symlink preserved and untouched; claude manifest not written.
      expect(realFs.readlink(claudeLink)).toBe(foreignDir);
      expect(readManifest(realFs, claudeSkills)).toBeNull();
      expect(readFileSync(join(foreignDir, 'SKILL.md'), 'utf8')).toContain('keep me');

      const forced = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        force: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(forced.exitCode).toBe(0);
      expect(realFs.readlink(claudeLink)).toBe(join(home, '.agents', 'skills', 'build-on-aws'));
      // Original foreign target directory was never modified or deleted.
      expect(readFileSync(join(foreignDir, 'SKILL.md'), 'utf8')).toContain('keep me');
    });

    it('allows repointing an owned symlink (matching frontmatter or dangling inside sharedDir) without --force', async () => {
      const ownedElsewhere = join(root, 'old-owned-aws');
      mkdirSync(ownedElsewhere, { recursive: true });
      writeFileSync(join(ownedElsewhere, 'SKILL.md'), '---\nname: build-on-aws\n---\nold owned\n');

      const claudeSkills = join(home, '.claude', 'skills');
      const cursorSkills = join(home, '.cursor', 'skills');
      mkdirSync(claudeSkills, { recursive: true });
      mkdirSync(cursorSkills, { recursive: true });
      // Claude has a symlink pointing to an owned SKILL.md elsewhere.
      symlinkSync(ownedElsewhere, join(claudeSkills, 'build-on-aws'));
      // Cursor has a dangling symlink pointing inside sharedDir.
      symlinkSync(join(home, '.agents', 'skills', 'old-location'), join(cursorSkills, 'build-on-aws'));

      const res = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws'],
      });
      expect(res.exitCode).toBe(0);
      const sharedTarget = join(home, '.agents', 'skills', 'build-on-aws');
      expect(realFs.readlink(join(claudeSkills, 'build-on-aws'))).toBe(sharedTarget);
      expect(realFs.readlink(join(cursorSkills, 'build-on-aws'))).toBe(sharedTarget);
    });

    it('blocks all dependent agent symlinks and shared-dir agents when sharedSkillDir holds a foreign file', async () => {
      const sharedAws = join(home, '.agents', 'skills', 'build-on-aws');
      mkdirSync(sharedAws, { recursive: true });
      writeFileSync(join(sharedAws, 'SKILL.md'), '---\nname: someone-elses\n---\nforeign shared\n');

      const res = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude', 'cursor', 'cline'],
        skills: ['build-on-aws'],
      });
      expect(res.exitCode).toBe(1);
      expect(res.applied).toEqual([]);
      expect(res.plan.every((e) => e.status === 'blocked' && e.op === 'noop')).toBe(true);
      // No symlinks created pointing to the foreign shared directory, and no manifests written.
      expect(existsSync(join(home, '.claude', 'skills', 'build-on-aws'))).toBe(false);
      expect(existsSync(join(home, '.cursor', 'skills', 'build-on-aws'))).toBe(false);
      expect(readManifest(realFs, join(home, '.agents', 'skills'))).toBeNull();
      expect(readManifest(realFs, join(home, '.claude', 'skills'))).toBeNull();
      expect(readFileSync(join(sharedAws, 'SKILL.md'), 'utf8')).toContain('foreign shared');

      // With --force, shared copy is replaced and symlinks are created.
      const forced = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        force: true,
        agent: ['claude', 'cursor', 'cline'],
        skills: ['build-on-aws'],
      });
      expect(forced.exitCode).toBe(0);
      expect(lstatSync(join(home, '.claude', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
      expect(lstatSync(join(home, '.cursor', 'skills', 'build-on-aws')).isSymbolicLink()).toBe(true);
    });

    it('reports a self-referential symlink loop as blocked without throwing ELOOP, and replaces it under --force', async () => {
      const claudeSkills = join(home, '.claude', 'skills');
      mkdirSync(claudeSkills, { recursive: true });
      const loopLink = join(claudeSkills, 'build-on-aws');
      symlinkSync('build-on-aws', loopLink);

      // readText on the loop returns null instead of throwing ELOOP.
      expect(realFs.readText(join(loopLink, 'SKILL.md'))).toBeNull();

      const blocked = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(blocked.exitCode).toBe(1);
      const claudeEntry = blocked.plan.find((e) => e.path === loopLink);
      expect(claudeEntry?.status).toBe('blocked');
      expect(claudeEntry?.op).toBe('noop');

      const forced = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        force: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(forced.exitCode).toBe(0);
      expect(realFs.readlink(loopLink)).toBe(join(home, '.agents', 'skills', 'build-on-aws'));
    });
  });

  describe('AUD-008: atomic writeText, readlink normalization, safe symlinkDir, and I/O errors', () => {
    it('writeText writes atomically, preserves existing file mode, replaces leaf symlinks without following, and leaves no temp files', () => {
      const dir = join(root, 'atomic');
      mkdirSync(dir, { recursive: true });
      const file = join(dir, 'config.json');
      writeFileSync(file, 'v1', { mode: 0o640 });
      chmodSync(file, 0o640);

      realFs.writeText(file, 'v2-updated');
      expect(readFileSync(file, 'utf8')).toBe('v2-updated');
      expect(statSync(file).mode & 0o777).toBe(0o640);
      expect(readdirSync(dir)).toEqual(['config.json']);

      // Leaf symlink replacement must never follow the symlink target.
      const outsideFile = join(root, 'outside.txt');
      writeFileSync(outsideFile, 'original-outside');
      const linkFile = join(dir, 'leaf-link.txt');
      symlinkSync(outsideFile, linkFile);

      realFs.writeText(linkFile, 'replaced-locally');
      expect(lstatSync(linkFile).isSymbolicLink()).toBe(false);
      expect(readFileSync(linkFile, 'utf8')).toBe('replaced-locally');
      expect(readFileSync(outsideFile, 'utf8')).toBe('original-outside');

      // Dangling leaf symlink is also atomically replaced without creating the outside target.
      const missingOutside = join(root, 'never-created.txt');
      const danglingLink = join(dir, 'dangling-link.txt');
      symlinkSync(missingOutside, danglingLink);
      realFs.writeText(danglingLink, 'local-regular-file');
      expect(lstatSync(danglingLink).isSymbolicLink()).toBe(false);
      expect(readFileSync(danglingLink, 'utf8')).toBe('local-regular-file');
      expect(existsSync(missingOutside)).toBe(false);
      expect(readdirSync(dir).sort()).toEqual(['config.json', 'dangling-link.txt', 'leaf-link.txt']);
    });

    it('writeText cleans up sibling temp files when rename fails over a directory', () => {
      const dir = join(root, 'write-fail');
      const targetDir = join(dir, 'occupied-by-dir');
      mkdirSync(targetDir, { recursive: true });

      expect(() => realFs.writeText(targetDir, 'content')).toThrow();
      // Directory still intact and no stray .tmp files left behind.
      expect(lstatSync(targetDir).isDirectory()).toBe(true);
      expect(readdirSync(dir)).toEqual(['occupied-by-dir']);
    });

    it('readlink normalizes absolute targets with trailing slashes and redundant segments (no false drift)', () => {
      const target = join(home, '.agents', 'skills', 'build-on-aws');
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, 'SKILL.md'), readFileSync(catalog.find((s) => s.name === 'build-on-aws')!.path, 'utf8'));

      const claudeSkills = join(home, '.claude', 'skills');
      mkdirSync(claudeSkills, { recursive: true });
      const linkPath = join(claudeSkills, 'build-on-aws');
      // Trailing slash + redundant segment in absolute symlink target.
      symlinkSync(`${join(home, '.agents', 'skills', '.', 'build-on-aws')}/`, linkPath);

      expect(realFs.readlink(linkPath)).toBe(target);

      const ctx: PathCtx = { home, cwd: proj, env: {} };
      const plan = computeInstallPlan({
        agents: [agentByName('claude')!],
        mode: 'link',
        scope: 'global',
        ctx,
        fs: realFs,
        skills: [catalog.find((s) => s.name === 'build-on-aws')!],
        force: false,
      });
      const claudeEntry = plan.find((e) => e.path === linkPath);
      expect(claudeEntry?.status).toBe('up-to-date');
      expect(claudeEntry?.op).toBe('noop');
    });

    it('symlinkDir replaces existing directories and symlinks cleanly without leaving temp files', () => {
      const target1 = join(root, 'target1');
      const target2 = join(root, 'target2');
      mkdirSync(target1, { recursive: true });
      mkdirSync(target2, { recursive: true });
      writeFileSync(join(target1, 'a.txt'), 'one');
      writeFileSync(join(target2, 'a.txt'), 'two');

      const parent = join(root, 'links');
      const linkPath = join(parent, 'skill-a');
      mkdirSync(linkPath, { recursive: true });
      writeFileSync(join(linkPath, 'old.txt'), 'old-dir');

      // Replace existing real directory with symlink.
      realFs.symlinkDir(target1, linkPath);
      expect(lstatSync(linkPath).isSymbolicLink()).toBe(true);
      expect(realFs.readlink(linkPath)).toBe(target1);
      expect(readFileSync(join(linkPath, 'a.txt'), 'utf8')).toBe('one');
      expect(readdirSync(parent)).toEqual(['skill-a']);

      // Replace existing symlink with a new target.
      realFs.symlinkDir(target2, linkPath);
      expect(lstatSync(linkPath).isSymbolicLink()).toBe(true);
      expect(realFs.readlink(linkPath)).toBe(target2);
      expect(readFileSync(join(linkPath, 'a.txt'), 'utf8')).toBe('two');
      expect(readdirSync(parent)).toEqual(['skill-a']);
    });

    it('symlinkDir preserves the existing directory untouched when symlink creation fails', () => {
      if (isRoot) return;
      const target = join(root, 'target');
      mkdirSync(target, { recursive: true });

      const parent = join(root, 'ro-parent');
      const existingDir = join(parent, 'keep-me');
      mkdirSync(existingDir, { recursive: true });
      writeFileSync(join(existingDir, 'data.txt'), 'precious');

      // Make parent read-only so creating the replacement temp symlink fails with EACCES.
      chmodSync(parent, 0o555);
      chmodRestore.push({ path: parent, mode: 0o755 });

      expect(() => realFs.symlinkDir(target, existingDir)).toThrow();
      expect(lstatSync(existingDir).isDirectory()).toBe(true);
      expect(readFileSync(join(existingDir, 'data.txt'), 'utf8')).toBe('precious');
    });

    it('nodeFs returns null/none/[] for ENOENT/ENOTDIR/EISDIR but rethrows EACCES', () => {
      const regularFile = join(root, 'plain.txt');
      writeFileSync(regularFile, 'hello');
      const subDir = join(root, 'sub');
      mkdirSync(subDir, { recursive: true });

      // Expected missing/type-mismatch errors return sentinel values.
      expect(realFs.readText(join(root, 'does-not-exist'))).toBeNull();
      expect(realFs.readText(join(regularFile, 'child'))).toBeNull(); // ENOTDIR
      expect(realFs.readText(subDir)).toBeNull(); // EISDIR
      expect(realFs.lstatKind(join(root, 'does-not-exist'))).toBe('none');
      expect(realFs.lstatKind(join(regularFile, 'child'))).toBe('none'); // ENOTDIR
      expect(realFs.listDir(join(root, 'does-not-exist'))).toEqual([]);
      expect(realFs.listDir(regularFile)).toEqual([]); // ENOTDIR

      if (isRoot) return;

      // Unexpected permission errors (EACCES) must propagate!
      const unreadableFile = join(root, 'secret.txt');
      writeFileSync(unreadableFile, 'nope');
      chmodSync(unreadableFile, 0o000);
      chmodRestore.push({ path: unreadableFile, mode: 0o644 });
      expect(() => realFs.readText(unreadableFile)).toThrow(/EACCES/);

      const unreadableDir = join(root, 'locked-dir');
      mkdirSync(unreadableDir, { recursive: true });
      writeFileSync(join(unreadableDir, 'inside.txt'), 'hidden');
      chmodSync(unreadableDir, 0o000);
      chmodRestore.push({ path: unreadableDir, mode: 0o755 });
      expect(() => realFs.listDir(unreadableDir)).toThrow(/EACCES/);
      expect(() => realFs.lstatKind(join(unreadableDir, 'inside.txt'))).toThrow(/EACCES/);
    });
  });

  describe('AUD-008: regular-file collisions, empty/unreadable sources, and per-dir manifest flushing', () => {
    it('blocks when a regular file sits at skillDir without --force, and replaces it cleanly with --force (copy & link)', async () => {
      const claudeSkills = join(home, '.claude', 'skills');
      mkdirSync(claudeSkills, { recursive: true });
      const fileCollision = join(claudeSkills, 'build-on-aws');
      writeFileSync(fileCollision, 'i am a regular file');

      const blocked = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(blocked.exitCode).toBe(1);
      expect(blocked.plan[0]?.status).toBe('blocked');
      expect(lstatSync(fileCollision).isFile()).toBe(true);
      expect(readFileSync(fileCollision, 'utf8')).toBe('i am a regular file');

      const forced = await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        force: true,
        agent: ['claude'],
        skills: ['build-on-aws'],
      });
      expect(forced.exitCode).toBe(0);
      expect(lstatSync(fileCollision).isDirectory()).toBe(true);
      expect(existsSync(join(fileCollision, 'SKILL.md'))).toBe(true);

      // Also verify regular file at sharedSkillDir in link mode.
      const sharedCollision = join(home, '.agents', 'skills', 'build-on-vercel');
      mkdirSync(join(home, '.agents', 'skills'), { recursive: true });
      writeFileSync(sharedCollision, 'blocking file');

      const linkBlocked = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        agent: ['claude'],
        skills: ['build-on-vercel'],
      });
      expect(linkBlocked.exitCode).toBe(1);
      expect(linkBlocked.plan.every((e) => e.status === 'blocked')).toBe(true);

      const linkForced = await run({
        action: 'install',
        global: true,
        link: true,
        yes: true,
        force: true,
        agent: ['claude'],
        skills: ['build-on-vercel'],
      });
      expect(linkForced.exitCode).toBe(0);
      expect(lstatSync(sharedCollision).isDirectory()).toBe(true);
      expect(lstatSync(join(claudeSkills, 'build-on-vercel')).isSymbolicLink()).toBe(true);
    });

    it('loadCommands skips non-file entries like directories named foo.md', () => {
      const cmdRoot = join(root, 'cmds');
      mkdirSync(join(cmdRoot, 'not-a-file.md'), { recursive: true });
      writeFileSync(join(cmdRoot, 'real-cmd.md'), 'hello command\n');

      const cmds = loadCommands(realFs, cmdRoot);
      expect(cmds.map((c) => c.name)).toEqual(['real-cmd']);
    });

    it('runSkill fails fast with exitCode 1 when catalog is empty (e.g. bad AISTACKS_SKILLS_SOURCE) on install/update', async () => {
      const emptyCatalog = loadCatalog(realFs, join(root, 'nonexistent-skills-source'));
      expect(emptyCatalog).toEqual([]);

      const textLogs: string[] = [];
      const installRes = await run(
        { action: 'install', global: true, yes: true, agent: ['claude'] },
        { catalog: emptyCatalog },
        textLogs,
      );
      expect(installRes.exitCode).toBe(1);
      expect(textLogs.join('\n')).toMatch(/AISTACKS_SKILLS_SOURCE/);

      const jsonLogs: string[] = [];
      const updateRes = await run(
        { action: 'update', global: true, yes: true, output: 'json' },
        { catalog: emptyCatalog },
        jsonLogs,
      );
      expect(updateRes.exitCode).toBe(1);
      const parsed = JSON.parse(jsonLogs[0]!);
      expect(parsed.error).toMatch(/AISTACKS_SKILLS_SOURCE/);
    });

    it('flushes manifest for agent 1 when a mid-run I/O error occurs on agent 2 during install', async () => {
      const claudeDir = join(home, '.claude', 'skills');
      const cursorDir = join(home, '.cursor', 'skills');

      // Wrap realFs to throw EIO on any write inside cursorDir for build-on-vercel.
      const failingFs: SkillFs = {
        ...realFs,
        writeText: (p, content) => {
          if (p.startsWith(cursorDir) && p.includes('build-on-vercel')) {
            const err = new Error('simulated disk error') as NodeJS.ErrnoException;
            err.code = 'EIO';
            throw err;
          }
          realFs.writeText(p, content);
        },
      };

      await expect(
        run(
          {
            action: 'install',
            global: true,
            copy: true,
            yes: true,
            agent: ['claude', 'cursor'],
            skills: ['build-on-aws', 'build-on-vercel'],
          },
          { fs: failingFs },
        ),
      ).rejects.toThrow(/simulated disk error/);

      // Claude succeeded for both skills -> manifest MUST have both skills flushed!
      const claudeManifest = readManifest(realFs, claudeDir);
      expect(claudeManifest?.skills.map((s) => s.name)).toEqual(['build-on-aws', 'build-on-vercel']);

      // Cursor succeeded for build-on-aws before failing on build-on-vercel ->
      // manifest MUST track build-on-aws and NOT build-on-vercel!
      const cursorManifest = readManifest(realFs, cursorDir);
      expect(cursorManifest?.skills.map((s) => s.name)).toEqual(['build-on-aws']);
    });

    it('preserves copy mode on sharedDir when a link-mode install targeting claude + cline fails partway through', async () => {
      const sharedDir = join(home, '.agents', 'skills');

      // Fail on the 2nd skill's shared write after build-on-aws has already been written.
      const failingFs: SkillFs = {
        ...realFs,
        writeText: (p, content) => {
          if (p.startsWith(sharedDir) && p.includes('build-on-vercel')) {
            const err = new Error('simulated shared disk error') as NodeJS.ErrnoException;
            err.code = 'EIO';
            throw err;
          }
          realFs.writeText(p, content);
        },
      };

      await expect(
        run(
          {
            action: 'install',
            global: true,
            link: true,
            yes: true,
            agent: ['claude', 'cline'],
            skills: ['build-on-aws', 'build-on-vercel'],
          },
          { fs: failingFs },
        ),
      ).rejects.toThrow(/simulated shared disk error/);

      const sharedManifest = readManifest(realFs, sharedDir);
      expect(sharedManifest).not.toBeNull();
      expect(sharedManifest?.skills.map((s) => s.name)).toEqual(['build-on-aws']);
      expect(effectiveSkillMode(sharedManifest!, sharedManifest!.skills[0]!)).toBe('copy');
    });

    it('flushes manifest pruning for agent 1 when a mid-run I/O error occurs on agent 2 during uninstall', async () => {
      await run({
        action: 'install',
        global: true,
        copy: true,
        yes: true,
        agent: ['claude', 'cursor'],
        skills: ['build-on-aws', 'build-on-vercel'],
      });

      const claudeDir = join(home, '.claude', 'skills');
      const cursorDir = join(home, '.cursor', 'skills');

      // Fail when removing cursor's build-on-vercel (after claude's entries and cursor's build-on-aws succeeded).
      const failingFs: SkillFs = {
        ...realFs,
        rm: (p) => {
          if (p === join(cursorDir, 'build-on-vercel')) {
            const err = new Error('simulated rm error') as NodeJS.ErrnoException;
            err.code = 'EIO';
            throw err;
          }
          realFs.rm(p);
        },
      };

      await expect(
        run(
          { action: 'uninstall', global: true, yes: true, agent: ['claude', 'cursor'] },
          { fs: failingFs },
        ),
      ).rejects.toThrow(/simulated rm error/);

      // Claude was completely removed -> its manifest MUST be removed!
      expect(readManifest(realFs, claudeDir)).toBeNull();
      // Cursor had build-on-aws removed before build-on-vercel failed -> manifest MUST retain only build-on-vercel!
      expect(readManifest(realFs, cursorDir)?.skills.map((s) => s.name)).toEqual(['build-on-vercel']);
    });
  });
});
