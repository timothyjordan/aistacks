/**
 * Unit and corpus tests for src/lib/markdown.ts.
 *
 * Verifies MDX-to-Markdown conversion for per-page `.md` mirrors:
 * - fenced code blocks (``` and ~~~) are preserved verbatim, including any
 *   `import ... from ...`, JSX tags, component tags, or blank lines inside;
 * - outside fences, MDX imports and standalone JSX tags are stripped while
 *   `<LinkCard>`, `<CoverageMap>`, and `<FunctionalDiagram>` are expanded;
 * - every real MDX file in `src/content/docs/` converts cleanly with all
 *   fenced code blocks intact.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  toCleanMarkdown,
  replaceLinkCards,
  renderCapabilityMatrixMarkdown,
  FUNCTIONAL_DIAGRAM_MARKDOWN,
  type MarkdownDocEntry,
} from '../src/lib/markdown.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = join(ROOT, 'src', 'content', 'docs');

const SAMPLE_DOCS: MarkdownDocEntry[] = [
  {
    id: 'platforms/zeta',
    data: {
      title: 'Zeta: Agent Cloud',
      providerType: 'platform',
      primitives: { model: 'ga', runtime: 'partial' },
    },
  },
  {
    id: 'platforms/alpha',
    data: {
      title: 'Alpha: AI Platform',
      providerType: 'platform',
      primitives: { model: 'preview', sandbox: 'ga' },
    },
  },
  {
    id: 'primitive-providers/e2b',
    data: {
      title: 'E2B',
      providerType: 'primitive',
      primitives: { sandbox: 'ga' },
    },
  },
];

function walkMdxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkMdxFiles(full));
    } else if (entry.name.endsWith('.mdx')) {
      out.push(full);
    }
  }
  return out.sort();
}

function stripFrontmatter(raw: string): string {
  return raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

/** Extract all top-level fenced blocks from markdown (normalizing CRLF). */
function extractFencedBlocks(markdown: string): string[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: { char: '`' | '~'; length: number } | null = null;

  for (const line of lines) {
    if (fence === null) {
      const m = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
      if (m && (m[1][0] === '~' || !m[2].includes('`'))) {
        fence = { char: m[1][0] as '`' | '~', length: m[1].length };
        current = [line];
      }
    } else {
      current.push(line);
      const close =
        fence.char === '`'
          ? /^[ \t]*(`{3,})[ \t]*$/.exec(line)
          : /^[ \t]*(~{3,})[ \t]*$/.exec(line);
      if (close && close[1].length >= fence.length) {
        blocks.push(current.join('\n'));
        current = [];
        fence = null;
      }
    }
  }
  if (current.length > 0) blocks.push(current.join('\n'));
  return blocks;
}

describe('toCleanMarkdown', () => {
  it('strips top-level MDX imports and standalone JSX tags outside fences', () => {
    const input = [
      "import LastVerified from '../../../components/LastVerified.astro';",
      "import { Card } from '@astrojs/starlight/components';",
      '',
      '<LastVerified date={frontmatter.lastVerified} />',
      '',
      '<Card>',
      'Real prose content.',
      '</Card>',
    ].join('\n');

    expect(toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev')).toBe('Real prose content.');
  });

  it('preserves import lines, JSX tags, component tags, and blank lines inside backtick fences', () => {
    const codeBlock = [
      '```tsx',
      "import { Agent } from 'my-sdk';",
      "import LastVerified from './LastVerified.astro';",
      '',
      '',
      'export function Demo() {',
      '  return (',
      '    <AgentProvider>',
      '      <LastVerified />',
      '      <CoverageMap type="platform" />',
      '      <FunctionalDiagram />',
      '      <LinkCard title="Keep me" href="/keep" />',
      '    </AgentProvider>',
      '  );',
      '}',
      '```',
    ].join('\n');

    const input = [
      "import LastVerified from '../../../components/LastVerified.astro';",
      '',
      '<LastVerified />',
      '',
      '## Example',
      '',
      codeBlock,
      '',
      'After the fence.',
    ].join('\n');

    const output = toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).not.toContain('../../../components/LastVerified.astro');
    expect(output).toContain(codeBlock);
    expect(output).toBe(`## Example\n\n${codeBlock}\n\nAfter the fence.`);
  });

  it('preserves tilde (~~~) fenced code blocks verbatim', () => {
    const tildeBlock = [
      '~~~ts',
      "import { Client } from '@example/sdk';",
      '',
      '',
      '<Widget />',
      '~~~',
    ].join('\n');

    const input = `import Foo from './foo';\n\n${tildeBlock}\n\nDone.`;
    const output = toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).toBe(`${tildeBlock}\n\nDone.`);
  });

  it('preserves fenced code blocks nested inside indented list items (4+ spaces)', () => {
    const indentedFence = [
      '    ```ts',
      "    import { Agent } from 'example-sdk';",
      '    const el = <Widget />;',
      '    <Widget />',
      '    ```',
    ].join('\n');

    const input = [
      "import LastVerified from '../../../components/LastVerified.astro';",
      '',
      '- Outer item',
      '  - Nested item with example:',
      '',
      indentedFence,
      '',
      '  - Trailing item',
    ].join('\n');

    const output = toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).not.toContain('../../../components/LastVerified.astro');
    expect(output).toContain(indentedFence);
    expect(output).toBe(
      ['- Outer item', '  - Nested item with example:', '', indentedFence, '', '  - Trailing item'].join(
        '\n',
      ),
    );
  });

  it('respects longer fences enclosing shorter inner fences of the same char', () => {
    const nestedFence = [
      '````mdx',
      "import X from './x';",
      '```ts',
      "import Y from './y';",
      '<CustomTag />',
      '```',
      '<OuterTag />',
      '````',
    ].join('\n');

    const output = toCleanMarkdown(nestedFence, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).toBe(nestedFence);
  });

  it('does not misidentify inline triple-backtick code spans as fenced blocks', () => {
    const input = [
      'Use ```inline``` syntax.',
      "import ShouldBeStripped from './x';",
      '<ShouldBeStripped />',
      'Visible line.',
    ].join('\n');

    const output = toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).toBe('Use ```inline``` syntax.\nVisible line.');
  });

  it('handles CRLF line endings identically to LF', () => {
    const input = [
      "import Foo from './foo';",
      '',
      'Heading',
      '',
      '```ts',
      "import Bar from './bar';",
      '<Keep />',
      '```',
    ].join('\r\n');

    const output = toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).toBe("Heading\n\n```ts\nimport Bar from './bar';\n<Keep />\n```");
  });

  it('expands LinkCard, CoverageMap, and FunctionalDiagram outside fences', () => {
    const input = [
      '<LinkCard',
      '  title="Coding agent"',
      '  href="/skills/"',
      '  description="Sandboxed code execution"',
      '/>',
      '',
      '<CoverageMap type="platform" />',
      '',
      '<FunctionalDiagram />',
    ].join('\n');

    const output = toCleanMarkdown(input, SAMPLE_DOCS, 'https://aistacks.dev');
    expect(output).toContain('- **[Coding agent](/skills/):** Sandboxed code execution');
    expect(output).toContain('| [Alpha](https://aistacks.dev/platforms/alpha/) |');
    expect(output).toContain('| [Zeta](https://aistacks.dev/platforms/zeta/) |');
    expect(output).toContain(FUNCTIONAL_DIAGRAM_MARKDOWN);
  });

  it('helper replaceLinkCards and renderCapabilityMatrixMarkdown work standalone', () => {
    expect(replaceLinkCards('<LinkCard title="Docs" href="/docs/" />')).toBe(
      '- **[Docs](/docs/)**',
    );
    const matrix = renderCapabilityMatrixMarkdown(SAMPLE_DOCS, 'primitive', 'https://aistacks.dev');
    expect(matrix).toContain('| [E2B](https://aistacks.dev/primitive-providers/e2b/) |');
    expect(matrix).not.toContain('Alpha');
  });
});

describe('real docs corpus in src/content/docs/', () => {
  const mdxFiles = walkMdxFiles(DOCS_DIR);

  it('discovers docs pages to verify', () => {
    expect(mdxFiles.length).toBeGreaterThan(20);
  });

  for (const file of mdxFiles) {
    const rel = relative(ROOT, file);
    it(`cleanly converts ${rel} and preserves every fenced code block`, () => {
      const raw = readFileSync(file, 'utf8');
      const body = stripFrontmatter(raw);
      const originalFences = extractFencedBlocks(body);

      const cleaned = toCleanMarkdown(body, SAMPLE_DOCS, 'https://aistacks.dev');
      expect(cleaned.length).toBeGreaterThan(0);

      // Every fenced code block in the source MDX must survive verbatim.
      for (const block of originalFences) {
        expect(cleaned).toContain(block);
      }

      // Outside fenced blocks, no raw MDX imports or component tags may remain.
      const withoutFences = cleaned
        .split('\n')
        .reduce<{ lines: string[]; fence: { char: '`' | '~'; length: number } | null }>(
          (state, line) => {
            if (state.fence === null) {
              const m = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
              if (m && (m[1][0] === '~' || !m[2].includes('`'))) {
                return {
                  lines: state.lines,
                  fence: { char: m[1][0] as '`' | '~', length: m[1].length },
                };
              }
              state.lines.push(line);
              return state;
            }
            const close =
              state.fence.char === '`'
                ? /^[ \t]*(`{3,})[ \t]*$/.exec(line)
                : /^[ \t]*(~{3,})[ \t]*$/.exec(line);
            if (close && close[1].length >= state.fence.length) {
              return { lines: state.lines, fence: null };
            }
            return state;
          },
          { lines: [], fence: null },
        )
        .lines.join('\n');

      expect(withoutFences).not.toMatch(/^import\s.+\sfrom\s.+;?$/m);
      expect(withoutFences).not.toMatch(/^<(?:LastVerified|LinkCard|CoverageMap|FunctionalDiagram)\b/m);
    });
  }
});
