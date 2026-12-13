/**
 * Filesystem adapter for `aistacks stack`: atomic, symlink-preserving writes
 * and strict read errors (returns null only on ENOENT).
 */
import { randomBytes } from 'node:crypto';
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

export interface StackFs {
  readText(p: string): string | null;
  writeText(p: string, content: string): void;
}

const MAX_SYMLINK_DEPTH = 40;

/**
 * If `p` is a symlink (including a dangling symlink), resolve it to its target
 * path so updates write to the linked file while preserving the symlink itself.
 */
function resolveSymlinkTarget(p: string): string {
  try {
    if (!lstatSync(p).isSymbolicLink()) return p;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return p;
    throw err;
  }
  try {
    return realpathSync(p);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    let current = p;
    const seen = new Set<string>();
    for (let depth = 0; depth < MAX_SYMLINK_DEPTH; depth++) {
      if (seen.has(current)) {
        throw new Error(`Symlink loop detected at ${p}`);
      }
      seen.add(current);
      let st;
      try {
        st = lstatSync(current);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return current;
        throw e;
      }
      if (!st.isSymbolicLink()) return current;
      const linkTarget = readlinkSync(current);
      current = isAbsolute(linkTarget) ? linkTarget : resolve(dirname(current), linkTarget);
    }
    throw new Error(`Too many levels of symbolic links at ${p}`);
  }
}

/**
 * Atomically write `content` to `p` via temp-file + rename in the destination
 * directory. When `p` is a symlink (e.g. `AGENTS.md -> CLAUDE.md`), writes to
 * the resolved target path so the symlink is preserved. Atomic rename replaces
 * the destination with a new inode (breaking hard links, if any).
 */
function writeFileAtomicPreservingSymlink(p: string, content: string): void {
  const dest = resolveSymlinkTarget(p);
  const dir = dirname(dest);
  mkdirSync(dir, { recursive: true });

  let mode: number | undefined;
  try {
    mode = statSync(dest).mode & 0o777;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }

  const tmp = join(dir, `.${basename(dest)}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    if (mode !== undefined) {
      writeFileSync(tmp, content, { encoding: 'utf8', mode: 0o600 });
      // Apply exact permission bits via chmodSync so process.umask() does not mask them.
      chmodSync(tmp, mode);
    } else {
      writeFileSync(tmp, content, 'utf8');
    }
    renameSync(tmp, dest);
  } catch (err) {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // Ignore cleanup failures after the primary error.
    }
    throw err;
  }
}

/**
 * Create the Node.js `StackFs` implementation with atomic, symlink-preserving
 * writes and strict `readText` (returns null only on ENOENT).
 */
export function stackFs(): StackFs {
  return {
    readText: (p) => {
      try {
        return readFileSync(p, 'utf8');
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw err;
      }
    },
    writeText: writeFileAtomicPreservingSymlink,
  };
}

export { stackFs as nodeStackFs };
