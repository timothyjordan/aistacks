import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** What kind of entry sits at a path (without following symlinks). */
export type EntryKind = 'file' | 'dir' | 'symlink' | 'none';

/**
 * The filesystem surface the skill installer needs. Injected so `plan`/`run` are
 * unit-tested against an in-memory fake with no real I/O. `nodeFs()` is the real
 * implementation used by the CLI.
 */
export interface SkillFs {
  /** Does anything exist at `p` (following symlinks for the final check)? */
  exists(p: string): boolean;
  /** Kind of the entry at `p`, NOT following symlinks. */
  lstatKind(p: string): EntryKind;
  /**
   * File content (following symlinks), or null if missing/unresolvable due to expected
   * path errors (ENOENT/ENOTDIR/EISDIR/ELOOP/ENAMETOOLONG). Unexpected I/O errors
   * (e.g. EACCES, EPERM, EIO) are rethrown.
   */
  readText(p: string): string | null;
  /** Absolute symlink target at `p`, or null if `p` is not a symlink. */
  readlink(p: string): string | null;
  /** Canonical path of `p` with all symlinks resolved, or null if missing / unresolvable. */
  realpath?(p: string): string | null;
  /** Write `content` to `p`, creating parent dirs and replacing any symlink. */
  writeText(p: string, content: string): void;
  /** Create `dir` (recursively); a no-op if it already exists. */
  mkdirp(dir: string): void;
  /** Create a directory symlink at `linkPath` pointing at `target`, replacing any existing entry. */
  symlinkDir(target: string, linkPath: string): void;
  /** Remove a file, symlink, or directory (recursively); a no-op if missing. */
  rm(p: string): void;
  /** Entry names directly under `dir`, or [] if `dir` is missing. */
  listDir(dir: string): string[];
}

const SAFE_SKILL_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

/**
 * Validate that `name` is a single safe identifier (alphanumeric start followed
 * by `[a-zA-Z0-9._-]*`). Rejects `.`, `..`, `/`, `\`, NUL bytes, leading dots,
 * empty strings, and non-strings.
 */
export function isSafeSkillName(name: unknown): name is string {
  return typeof name === 'string' && SAFE_SKILL_NAME_RE.test(name);
}

/**
 * True when `child` resolves strictly inside `parent` (never equal to `parent`,
 * and immune to `..` traversal or sibling-prefix collisions).
 */
export function isPathInside(child: string, parent: string): boolean {
  if (child.includes('\0') || parent.includes('\0')) return false;
  const resolvedParent = resolve(parent);
  const resolvedChild = resolve(child);
  if (resolvedChild === resolvedParent) return false;
  const prefix = resolvedParent.endsWith(sep) ? resolvedParent : resolvedParent + sep;
  return resolvedChild.startsWith(prefix);
}

/** Raised when a `--local` target or any existing ancestor symlink escapes `cwd`. */
export class LocalContainmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LocalContainmentError';
  }
}

const MAX_SYMLINK_HOPS = 40;

function isInsideOrEqual(candidate: string, root: string): boolean {
  if (candidate.includes('\0') || root.includes('\0')) return false;
  const resolvedCandidate = resolve(candidate);
  const resolvedRoot = resolve(root);
  return resolvedCandidate === resolvedRoot || isPathInside(resolvedCandidate, resolvedRoot);
}

/**
 * Verify that `targetPath` is contained within `cwd` and that no existing
 * ancestor directory (or symlink along the path) resolves outside `cwd`.
 * Works with both `nodeFs()` (`realpath` + `lstatKind`/`readlink`) and in-memory
 * `SkillFs` test doubles (`lstatKind` + `readlink`).
 */
export function assertLocalContainment(fs: SkillFs, cwd: string, targetPath: string): void {
  if (cwd.includes('\0') || targetPath.includes('\0')) {
    throw new LocalContainmentError(`Refusing to access path containing NUL byte under "${cwd}"`);
  }
  const resolvedCwd = resolve(cwd);
  const realCwdRaw = fs.realpath?.(resolvedCwd);
  const canonicalCwd = realCwdRaw ? resolve(realCwdRaw) : resolvedCwd;
  const resolvedTarget = resolve(targetPath);

  const isAllowed = (candidate: string): boolean =>
    isInsideOrEqual(candidate, resolvedCwd) || isInsideOrEqual(candidate, canonicalCwd);

  if (!isAllowed(resolvedTarget)) {
    throw new LocalContainmentError(
      `Refusing to access "${targetPath}" outside project directory "${cwd}"`,
    );
  }

  const checkFromRoot = (pathToCheck: string, hops: { count: number }): string => {
    const normalized = resolve(pathToCheck);
    let base: string;
    let rel: string;
    if (realCwdRaw && isInsideOrEqual(normalized, canonicalCwd)) {
      base = canonicalCwd;
      rel = relative(canonicalCwd, normalized);
    } else if (isInsideOrEqual(normalized, resolvedCwd)) {
      // When cwd itself lives under a symlinked parent (e.g. /tmp -> /private/tmp),
      // anchor walks at canonicalCwd so relative `..` symlink targets match OS resolution.
      base = realCwdRaw ? canonicalCwd : resolvedCwd;
      rel = relative(resolvedCwd, normalized);
    } else {
      throw new LocalContainmentError(
        `Refusing to access "${pathToCheck}" outside project directory "${cwd}"`,
      );
    }

    if (!rel) return base;
    const segments = rel.split(sep).filter(Boolean);
    let cur = base;

    for (const seg of segments) {
      const next = join(cur, seg);
      if (!isAllowed(next)) {
        throw new LocalContainmentError(
          `Refusing to access "${next}" outside project directory "${cwd}"`,
        );
      }

      const kind = fs.lstatKind(next);
      if (kind === 'symlink') {
        hops.count += 1;
        if (hops.count > MAX_SYMLINK_HOPS) {
          throw new LocalContainmentError(
            `Refusing to traverse symlink loop at "${next}" under project directory "${cwd}"`,
          );
        }
        const rawLink = fs.readlink(next);
        if (rawLink === null) {
          throw new LocalContainmentError(
            `Refusing to traverse unreadable symlink "${next}" under project directory "${cwd}"`,
          );
        }
        const linkTarget = isAbsolute(rawLink) ? resolve(rawLink) : resolve(dirname(next), rawLink);
        if (!isAllowed(linkTarget)) {
          throw new LocalContainmentError(
            `Refusing to traverse symlink "${next}" pointing outside project directory "${cwd}"`,
          );
        }
        const realNext = fs.realpath?.(next);
        if (realNext !== undefined && realNext !== null && !isInsideOrEqual(realNext, canonicalCwd)) {
          throw new LocalContainmentError(
            `Refusing to traverse symlink "${next}" resolving outside project directory "${cwd}"`,
          );
        }
        cur = checkFromRoot(linkTarget, hops);
      } else {
        if (kind !== 'none') {
          const realNext = fs.realpath?.(next);
          if (realNext !== undefined && realNext !== null && !isInsideOrEqual(realNext, canonicalCwd)) {
            throw new LocalContainmentError(
              `Refusing to access "${next}" resolving outside project directory "${cwd}"`,
            );
          }
        }
        cur = next;
      }
    }
    return cur;
  };

  checkFromRoot(resolvedTarget, { count: 0 });
}

function isFsErrorCode(err: unknown, ...codes: string[]): boolean {
  if (!err || typeof err !== 'object' || !('code' in err)) return false;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && codes.includes(code);
}

/** The real, node:fs-backed implementation. */
export function nodeFs(): SkillFs {
  return {
    exists: (p) => existsSync(p),
    lstatKind: (p) => {
      try {
        const s = lstatSync(p);
        if (s.isSymbolicLink()) return 'symlink';
        if (s.isDirectory()) return 'dir';
        if (s.isFile()) return 'file';
        return 'none';
      } catch (err) {
        if (isFsErrorCode(err, 'ENOENT', 'ENOTDIR')) return 'none';
        throw err;
      }
    },
    readText: (p) => {
      try {
        return readFileSync(p, 'utf8');
      } catch (err) {
        if (isFsErrorCode(err, 'ENOENT', 'ENOTDIR', 'EISDIR', 'ELOOP', 'ENAMETOOLONG')) return null;
        throw err;
      }
    },
    readlink: (p) => {
      try {
        if (!lstatSync(p).isSymbolicLink()) return null;
        const target = readlinkSync(p);
        return resolve(dirname(p), target);
      } catch (err) {
        if (isFsErrorCode(err, 'ENOENT', 'ENOTDIR', 'EINVAL')) return null;
        throw err;
      }
    },
    realpath: (p) => {
      try {
        return realpathSync(p);
      } catch (err) {
        if (isFsErrorCode(err, 'ENOENT', 'ENOTDIR', 'ELOOP')) return null;
        throw err;
      }
    },
    writeText: (p, content) => {
      const dir = dirname(p);
      mkdirSync(dir, { recursive: true });
      let isSymlink = false;
      let existingMode: number | undefined;
      try {
        const st = lstatSync(p);
        if (st.isSymbolicLink()) {
          isSymlink = true;
        } else if (st.isFile()) {
          existingMode = st.mode & 0o777;
        }
      } catch (err) {
        if (!isFsErrorCode(err, 'ENOENT')) throw err;
      }

      const tmp = join(dir, `.${basename(p)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
      try {
        writeFileSync(tmp, content, { encoding: 'utf8', flag: 'wx' });
        if (existingMode !== undefined) {
          chmodSync(tmp, existingMode);
        }
        // Replace a leaf symlink rather than writing through it.
        if (isSymlink) rmSync(p);
        renameSync(tmp, p);
      } catch (err) {
        try {
          rmSync(tmp, { force: true });
        } catch {
          /* ignore cleanup error */
        }
        throw err;
      }
    },
    mkdirp: (dir) => mkdirSync(dir, { recursive: true }),
    symlinkDir: (target, linkPath) => {
      const parent = dirname(linkPath);
      mkdirSync(parent, { recursive: true });
      const type = process.platform === 'win32' ? 'junction' : 'dir';
      const suffix = `${process.pid}.${randomBytes(6).toString('hex')}`;
      const base = basename(linkPath);
      const tmpLink = join(parent, `.${base}.${suffix}.symlink.tmp`);

      // Create the replacement symlink first so a symlinkSync failure (e.g. EPERM)
      // never destroys an existing directory or file at linkPath.
      symlinkSync(target, tmpLink, type);

      let existingKind: 'none' | 'dir' | 'other' = 'none';
      try {
        const st = lstatSync(linkPath);
        existingKind = st.isDirectory() ? 'dir' : 'other';
      } catch (err) {
        if (!isFsErrorCode(err, 'ENOENT')) {
          try {
            rmSync(tmpLink, { force: true });
          } catch {
            /* ignore cleanup error */
          }
          throw err;
        }
      }

      if (existingKind === 'none' || (existingKind === 'other' && process.platform !== 'win32')) {
        try {
          renameSync(tmpLink, linkPath);
          return;
        } catch (err) {
          try {
            rmSync(tmpLink, { force: true });
          } catch {
            /* ignore cleanup error */
          }
          throw err;
        }
      }

      const backupPath = join(parent, `.${base}.${suffix}.backup.tmp`);
      let movedToBackup = false;
      try {
        renameSync(linkPath, backupPath);
        movedToBackup = true;
        renameSync(tmpLink, linkPath);
      } catch (err) {
        if (movedToBackup) {
          try {
            renameSync(backupPath, linkPath);
          } catch {
            /* best-effort restore */
          }
        }
        try {
          rmSync(tmpLink, { force: true });
        } catch {
          /* ignore cleanup error */
        }
        throw err;
      }
      rmSync(backupPath, { recursive: true, force: true });
    },
    rm: (p) => rmSync(p, { recursive: true, force: true }),
    listDir: (dir) => {
      try {
        return readdirSync(dir);
      } catch (err) {
        if (isFsErrorCode(err, 'ENOENT', 'ENOTDIR')) return [];
        throw err;
      }
    },
  };
}
