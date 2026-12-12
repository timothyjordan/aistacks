/**
 * markdown.ts: pure helpers for converting Starlight MDX docs pages into clean,
 * agent-readable Markdown mirrors served at `/<slug>.md`.
 *
 * No Astro or filesystem imports: `src/pages/[...slug].md.ts` calls into this
 * module and `tests/markdown.test.ts` unit-tests it directly.
 */
import {
  PRIMITIVES,
  coverageSymbol,
  sortAlphabetically,
  shortName,
  type PrimitiveCoverage,
} from './taxonomy.ts';

export interface MarkdownDocEntry {
  id: string;
  data: {
    title: string;
    providerType?: 'platform' | 'primitive';
    primitives?: PrimitiveCoverage;
  };
}

/**
 * Canonical text/Mermaid architecture representation emitted in `.md` mirrors
 * when a docs page embeds `<FunctionalDiagram />`. Keeps every primitive and
 * edge legible to agents reading `/primitives.md` without scraping SVG.
 */
export const FUNCTIONAL_DIAGRAM_MARKDOWN = `\`\`\`mermaid
flowchart LR
    T["12 · Trigger"] -->|request| RT["2 · Runtime loop (plan -> call tool -> observe)"]
    RT <--> M["1 · Model · LLM"]
    RT --> TOOLS["3 · Tools · MCP"]
    TOOLS -->|runs untrusted code| SBX["5 · Sandbox"]
    RT <--> MEM["6 · Memory"]
    RT <--> RAG["7 · Knowledge · RAG"]
    RT -.->|pause · resume| DUR["4 · Durable execution"]
    RT -->|where it runs| DEP["11 · Deploy"]
    subgraph FOUND["Cross-cutting foundation (applies to every step above)"]
        ID["8 · Identity (auth, permissions, secrets)"]
        OBS["9 · Observability (traces, evals, cost)"]
        GR["10 · Guardrails (policy, PII, safety)"]
    end
    DEP -.-> FOUND
    DUR -.-> FOUND
    RAG -.-> FOUND
\`\`\``;

/** Render a Markdown Capability Matrix table for /compare.md so agents get the full data. */
export function renderCapabilityMatrixMarkdown(
  docs: readonly MarkdownDocEntry[],
  type: 'platform' | 'primitive',
  base: string,
): string {
  const providers = sortAlphabetically(
    docs
      .filter((e) => e.data.providerType === type)
      .map((e) => ({
        title: e.data.title,
        short: shortName(e.data.title),
        href: `${base}/${e.id}/`,
        primitives: e.data.primitives ?? {},
      })),
  );

  const header = `| Provider | ${PRIMITIVES.map((p) => p.short).join(' | ')} |`;
  const divider = `| --- | ${PRIMITIVES.map(() => ':---:').join(' | ')} |`;
  const rows = providers.map(
    (prov) =>
      `| [${prov.short}](${prov.href}) | ${PRIMITIVES.map((p) => coverageSymbol(prov.primitives[p.key])).join(' | ')} |`,
  );

  return [
    header,
    divider,
    ...rows,
    '',
    'Legend: `●` first-party GA · `◐` partial, preview, or partner · `○` not offered (bring your own) · sorted alphabetically.',
  ].join('\n');
}

/** Convert standalone multi-line or single-line <LinkCard ... /> blocks to plain Markdown links. */
export function replaceLinkCards(body: string): string {
  return body.replace(/^<LinkCard\s([^>]*?)\/>/gm, (_match, attrs: string) => {
    const title = /title="([^"]*)"/.exec(attrs)?.[1] ?? 'Link';
    const href = /href="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const desc = /description="([^"]*)"/.exec(attrs)?.[1] ?? '';
    const link = href ? `[${title}](${href})` : title;
    return desc ? `- **${link}:** ${desc}` : `- **${link}**`;
  });
}

type Segment = { kind: 'prose'; text: string } | { kind: 'fence'; text: string };

/**
 * Partition Markdown into alternating prose and CommonMark fenced code blocks
 * (``` and ~~~). Fenced blocks are kept verbatim so imports, JSX tags, or
 * blank lines inside code samples are never stripped or rewritten.
 */
function splitFencedSegments(markdown: string): Segment[] {
  const lines = markdown.split('\n');
  const segments: Segment[] = [];
  let proseLines: string[] = [];
  let fenceLines: string[] = [];
  let fence: { char: '`' | '~'; length: number } | null = null;

  const flushProse = () => {
    if (proseLines.length > 0) {
      segments.push({ kind: 'prose', text: proseLines.join('\n') });
      proseLines = [];
    }
  };

  const flushFence = () => {
    if (fenceLines.length > 0) {
      segments.push({ kind: 'fence', text: fenceLines.join('\n') });
      fenceLines = [];
    }
  };

  for (const line of lines) {
    if (fence === null) {
      const openMatch = /^[ ]{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (openMatch) {
        const marker = openMatch[1];
        const info = openMatch[2];
        const char = marker[0] as '`' | '~';
        // CommonMark §4.5: backtick fence info strings cannot contain backticks.
        if (char === '~' || !info.includes('`')) {
          flushProse();
          fence = { char, length: marker.length };
          fenceLines.push(line);
          continue;
        }
      }
      proseLines.push(line);
    } else {
      fenceLines.push(line);
      const closeMatch =
        fence.char === '`'
          ? /^[ ]{0,3}(`{3,})[ \t]*$/.exec(line)
          : /^[ ]{0,3}(~{3,})[ \t]*$/.exec(line);
      if (closeMatch && closeMatch[1].length >= fence.length) {
        flushFence();
        fence = null;
      }
    }
  }

  flushProse();
  flushFence();
  return segments;
}

function cleanProseSegment(
  text: string,
  docs: readonly MarkdownDocEntry[],
  base: string,
): { text: string; hadBlankLine: boolean } {
  let out = replaceLinkCards(text);
  out = out.replace(/^<CoverageMap(?:\s+type="(platform|primitive)")?\s*\/>$/gm, (_m, type) =>
    renderCapabilityMatrixMarkdown(docs, type === 'primitive' ? 'primitive' : 'platform', base),
  );

  const keptLines = out.split('\n').flatMap((line) => {
    const trimmed = line.trim();
    if (/^import\s.+\sfrom\s.+;?$/.test(trimmed)) return [];
    if (/^<FunctionalDiagram(?:\s[^>]*)?\/>$/.test(trimmed)) {
      return [FUNCTIONAL_DIAGRAM_MARKDOWN];
    }
    if (/^<\/?[A-Z][A-Za-z0-9]*(\s[^>]*)?\/?>$/.test(trimmed)) return [];
    return [line];
  });

  const hadBlankLine = keptLines.some((l) => l.trim() === '');
  return {
    text: keptLines.join('\n').replace(/\n{3,}/g, '\n\n'),
    hadBlankLine,
  };
}

/**
 * Strip MDX-only syntax and replace dynamic components with clean Markdown
 * while preserving fenced code blocks (``` and ~~~) verbatim:
 * - expands `<FunctionalDiagram />` into its canonical Mermaid diagram;
 * - expands `<CoverageMap />` into the alphabetical Markdown capability matrix;
 * - converts standalone `<LinkCard ... />` blocks into Markdown links;
 * - strips `import ... from ...` lines and remaining standalone JSX tags outside code fences.
 */
export function toCleanMarkdown(
  body: string,
  docs: readonly MarkdownDocEntry[],
  base: string,
): string {
  const normalized = body.replace(/\r\n?/g, '\n');
  const segments = splitFencedSegments(normalized);

  const processed: Array<
    | { kind: 'fence'; text: string }
    | { kind: 'prose'; text: string; blankOnly: boolean; hadBlankLine: boolean }
  > = segments.map((seg) => {
    if (seg.kind === 'fence') return seg;
    const { text, hadBlankLine } = cleanProseSegment(seg.text, docs, base);
    return {
      kind: 'prose',
      text,
      blankOnly: text.trim().length === 0,
      hadBlankLine,
    };
  });

  // Drop leading/trailing blank-only prose segments.
  while (processed.length > 0 && processed[0].kind === 'prose' && processed[0].blankOnly) {
    processed.shift();
  }
  while (
    processed.length > 0 &&
    processed[processed.length - 1].kind === 'prose' &&
    (processed[processed.length - 1] as { kind: 'prose'; blankOnly: boolean }).blankOnly
  ) {
    processed.pop();
  }

  const parts: string[] = [];
  for (let i = 0; i < processed.length; i += 1) {
    const seg = processed[i];
    if (seg.kind === 'fence') {
      parts.push(seg.text);
      continue;
    }

    if (seg.blankOnly) {
      // Between two fences: keep a single blank line if there was one.
      if (seg.hadBlankLine) parts.push('');
      continue;
    }

    let text = seg.text;
    const prevIsFence = i > 0 && processed[i - 1].kind === 'fence';
    const nextIsFence = i < processed.length - 1 && processed[i + 1].kind === 'fence';

    if (i === 0) {
      text = text.trimStart();
    } else if (prevIsFence) {
      text = text.replace(/^\n{2,}/, '\n');
    }

    if (i === processed.length - 1) {
      text = text.trimEnd();
    } else if (nextIsFence) {
      text = text.replace(/\n{2,}$/, '\n');
    }

    parts.push(text);
  }

  return parts.join('\n');
}
