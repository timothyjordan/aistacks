# Design

The visual system for AI Stacks. Layered over Starlight via `src/styles/theme.css`
(token layer in OKLCH → mapped onto Starlight's `--sl-*` variables). Register: **product**
(a directory you read) with an **editorial/typographic** identity. Personality: **sharp &
authoritative**: a well-edited field guide, not a docs theme, not a hyperscaler doc, not a SaaS
landing.

## Theme

Light and dark, both first-class, defaulting to system preference (Starlight `auto`). The mood:
a reference book under even library light: paper-neutral surface, near-black ink, one deep
green that does the brand's emotional work. Color lives in the **accent + type**, never in a
warm-tinted surface (no cream/sand AI tell, surfaces are true chroma 0).

## Color (OKLCH)

Strategy: **Restrained**: tinted-neutral surfaces + a single accent used for links, current
selection, and first-party GA markers only; never decoration.

Brand anchor: deep cultivated green, hue 150 (sidesteps SaaS-blue, AI-purple, crypto-neon):

| Role | Light | Dark |
|---|---|---|
| Brand green (primary) | `oklch(0.40 0.106 150)` | `oklch(0.72 0.13 150)` |
| Accent text (links) | `oklch(0.34 0.10 150)` | `oklch(0.80 0.11 150)` |
| Page surface (`--ai-bg`) | `oklch(0.985 0 0)` | `oklch(0.17 0 0)` |
| Raised surface | `oklch(1 0 0)` | `oklch(0.21 0 0)` |
| Ink (body) | `oklch(0.24 0 0)` | `oklch(0.92 0 0)` |
| Ink muted | `oklch(0.45 0 0)` | `oklch(0.70 0 0)` |
| Hairline border | `oklch(0.90 0 0)` | `oklch(0.30 0 0)` |

Coverage-symbol semantics (also carry glyph/text meaning, never hue alone): `●` first-party GA =
`--ai-strong` (brand green), `◐` partial, preview, or partner = `--ai-partial` (ochre, hue 70), `○` none =
`--ai-none` (neutral gray). Contrast: body ≥ 4.5:1 in both themes (verified against the ramp);
high contrast is on-thesis for machine + human legibility.

## Typography

A three-part system on a real contrast axis (serif display vs. grotesque body), self-hosted via
Fontsource (woff2, no CDN, better performance and offline agent-readability):

- **Display / headings: Newsreader (variable serif).** Editorial, authoritative; set at weight
  ~460–480, letter-spacing −0.015em, `text-wrap: balance`. Used for content h1–h4, the page
  title, the hero, and the site wordmark. This is the "field guide" voice.
- **Body / UI: IBM Plex Sans (variable).** Paragraphs, navigation, labels, controls. `--sl-font`.
- **Data / symbols / code: IBM Plex Mono.** Capability symbols, tabular figures, and inline
  code. `--sl-font-mono`; `tabular-nums` for aligned figures. Reinforces "data as reference."

Prose capped at the Starlight content measure; long prose uses `text-wrap: pretty`.

## Components

- **Comparison tables are the hero** (the alphabetical capability matrix and each provider page's
  12-primitive table). Typeset like a reference: hairline rules, a 2px header underline, quiet
  zebra striping (`surface-2` at ~55%), monospaced figures, sticky first column. No heavy grid
  lines, no card-wrapping.
- **Asides / callouts:** full hairline border + radius, brand-tinted, never a side-stripe.
- **Links:** accent-text color; on hover, thicker underline at a comfortable offset (editorial,
  not a button).
- **Dividers:** single hairline with generous vertical rhythm between major blocks.

## Layout

Starlight's three-pane doc shell (sidebar · content · TOC). Responsive behavior is structural
(Starlight collapses the sidebar; tables scroll horizontally inside `overflow-x:auto` wrappers).
Spacing is varied for rhythm, not uniform.

## Motion

Minimal and state-only, per product register: 150 to 250 ms on interactive transitions, no
page-load choreography. Every transition has a `prefers-reduced-motion: reduce` fallback
(near-instant), enforced globally in `theme.css`.

## Absolute bans honored

No side-stripe borders, no gradient text, no decorative glassmorphism, no hero-metric template,
no identical card grids, no per-section eyebrows or numbered section markers, no text overflow.
