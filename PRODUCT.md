# Product

## Register

product

## Users

Two audiences read the same source of truth:

- **Engineers and technical leaders** deciding how to build production AI agents: which platform fits their cloud, or which specialist pieces to combine per primitive. They arrive mid-decision, often comparing 2 to 4 providers, and need to scan dense capability tables, pricing, and pitfalls fast, then leave with a defensible choice.
- **AI agents** acting on a user's behalf: fetching the per-page `.md`, `llms.txt`, or installing a skill. The site is meant to be the best-read site *by* agents, so machine-legibility (clean semantic HTML, high contrast, lean pages) is a first-class user need, not an afterthought.

The job to be done: "tell me, credibly and quickly, which cloud building blocks to use for the kind of agent I'm building, and let me cite it."

## Product Purpose

AI Stacks is an open-source, neutral directory that maps 15 end-to-end platforms and 16 specialist primitive providers against a fixed 12-primitive taxonomy, then illustrates example architectures for common kinds of agent. It does not score, rank, or endorse one provider over another. Success is a reader trusting the factual comparison enough to make their own build decision, and an agent consuming the same content as Markdown or as an installable skill. The directory's whole value is being *accurate, neutral, current, and fast to read*, for humans and machines alike.

## Brand Personality

Sharp and authoritative. The voice of a well-edited field guide an engineer would cite in a design review: precise, unhurried, no hype, no hedging where the data is clear and explicit flags where it isn't. Three words: **precise, edited, trustworthy.** It should feel like reference material that respects the reader's time and intelligence: confidence carried by accuracy and restraint, never by decoration.

## Anti-references

- **Stock docs themes.** Must not look like an undesigned Starlight/Docusaurus install. It needs its own identity.
- **Hyperscaler cloud docs.** Must not read like generic enterprise cloud reference docs: utilitarian density, corporate blue/orange chrome, navigation-heavy sidebars.
- **Generic SaaS landing.** No gradient hero, pill badges, three-identical-feature-cards, or the big-number "hero-metric" template.
- **AI-hype aesthetic.** No neon glows, purple gradients, sparkle/"magic" motifs, or vague futurism.
- **Crypto / web3.** No dark-glass-on-neon, aggressive 3D, or coin-shine.

## Design Principles

1. **Practice what you preach.** The site is about building for agents; it must be the most agent-legible site in its category: lean, semantic, high-contrast, fast. Craft and machine-readability are the same goal here, not a trade-off.
2. **The table is the hero.** The comparison matrices and the per-provider capability grids are the product. Typeset them like a reference book (legible, scannable, dignified), not like a default HTML table.
3. **Authority through restraint.** One considered accent, generous whitespace, real typographic hierarchy. Trust is earned by looking edited, not loud.
4. **Honest about uncertainty.** Maturity flags, "last verified" dates, and hedged figures are surfaced, not hidden. The design makes freshness and confidence visible.
5. **Earned familiarity, then a point of view.** Standard, trustworthy reading and navigation patterns, but with a distinct editorial identity that no hyperscaler doc or SaaS template would ship.

## Accessibility & Inclusion

- **WCAG 2.2 AA minimum**, treated as a floor, not a target: body text ≥ 4.5:1, large text ≥ 3:1, verified in both light and dark themes. High contrast is on-thesis (it directly improves machine and human legibility), so push past AA where cheap.
- **Reduced motion** fully honored: every transition has a `prefers-reduced-motion: reduce` alternative; motion only ever conveys state, never decorates.
- **Color is never the only signal.** Coverage symbols (●/◐/○) and maturity carry text/shape meaning, not just hue, so the tables work for color-blind readers and in monochrome.
- Light and dark themes both first-class; respect system preference.
