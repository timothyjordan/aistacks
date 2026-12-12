#!/usr/bin/env node
// Launcher for the `aistacks` bin. Prefers the precompiled JS in dist/ (so a
// published `npx aistacks` runs plain Node with no tsx in the loop). Falls back
// to running the TypeScript sources via tsx when dist/ is absent (local dev
// before a build), resolving tsx from THIS package so it works under npx and
// pnpm's nested node_modules layout.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const distEntry = resolve(here, '../dist/cli.js');

if (existsSync(distEntry)) {
  // Importing the module runs the CLI (it parses process.argv on load).
  await import(pathToFileURL(distEntry).href);
} else {
  const { spawn } = await import('node:child_process');
  const { createRequire } = await import('node:module');
  const { constants: osConstants } = await import('node:os');
  const require = createRequire(import.meta.url);
  const srcEntry = resolve(here, '../src/cli.ts');
  let tsxImport = 'tsx';
  try {
    tsxImport = pathToFileURL(require.resolve('tsx')).href;
  } catch {
    // fall back to the bare specifier (resolved from cwd)
  }
  const child = spawn(process.execPath, ['--import', tsxImport, srcEntry, ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  child.on('error', (err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (code !== null) process.exit(code);
    const sigNum = signal ? osConstants.signals[signal] : undefined;
    process.exit(sigNum ? 128 + sigNum : 1);
  });
}
