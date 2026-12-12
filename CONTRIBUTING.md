# Contributing to AI Stacks

This is an open-source directory. Humans and agents are welcome to add providers, fix data, and
improve the site. Code is Apache-2.0; the data is ODbL-1.0 and the written content is CC-BY-SA-4.0
(both share-alike). By contributing you agree to the terms in [Licensing and contributor
terms](#licensing-and-contributor-terms) below.

Design docs, feature specs, plans, and internal tooling live in the private `aistacks-internal` repo,
not here. See [CLAUDE.md](./CLAUDE.md) for the public/private boundary.

## Propose a provider

Adding a provider is a repeatable, gated flow, not a rewrite.

1. **Decide platform vs. primitive vs. reject.** Run the candidate through the fit gate: is it a
   multi-primitive **platform**, a focused **primitive** provider, or outside the scope of agent
   infrastructure? Record the verdict in the PR description. (Workato is the worked example of a
   primitive admission; Kaggle, of a documented rejection.)
2. **Research it from primary sources.** Capture the offering per primitive, pricing, and maturity
   from the provider's own docs. Flag anything you could not confirm from a primary source. Keep
   prose neutral and factual (no numeric grades, leaderboard claims, or promotional superlatives).
3. **Create the page from the template.** Copy [`templates/provider.mdx`](./templates/provider.mdx)
   to `src/content/docs/platforms/<slug>.mdx` or `src/content/docs/primitive-providers/<slug>.mdx`
   and fill in the frontmatter, especially the `primitives` maturity map (`ga`, `partial`, `preview`,
   or `none`), `lastVerified`, and `pricingUrl` (when public). The capability matrix picks it up
   automatically in alphabetical order.
4. **Regenerate skills and verify.** Run `npm run generate:skills`, then `npm run build` and
   `npm run check`. The build must pass; `git diff` on `plugin/skills/` should reflect only your change.
5. **Open a PR** with the [data-change template](./.github/PULL_REQUEST_TEMPLATE/data-change.md)
   (add `?template=data-change.md` to the compare URL). Include the fit-gate verdict and a
   primary-source citation, with a quoted line, for every capability or pricing claim. No source, no merge.

## Maturity states

Record each primitive using one of four factual availability states (used everywhere):

| State | Meaning |
| :---: | :------ |
| `none` | Not offered (bring your own) |
| `preview` | Preview, beta, or partner offering |
| `partial` | GA via general, partial, or adjacent services |
| `ga` | First-party GA product |

For a **primitive provider**, set only the primitive(s) it actually addresses and omit the rest
(they default to `none`). For a **platform**, set all 12.

## Keep it fresh

Prices and maturity in this space change monthly. If you touch a provider page, update its
`lastVerified` date. Pages past 90 days render a staleness warning. Record notable changes
(new providers, maturity updates, preview-to-GA transitions, renames) in
[`src/content/docs/changelog.mdx`](./src/content/docs/changelog.mdx).

**Every data change is a PR with citations.** New entries, capability updates, price updates, maturity
transitions, and renames use the
[data-change PR template](./.github/PULL_REQUEST_TEMPLATE/data-change.md), which requires a
primary-source citation (a quoted line from the provider's own docs) and an updated `lastVerified`
for every change. The rule is absolute: no source, no merge. A scheduled **freshness agent** (in the
private `aistacks-internal` repo) does the monitoring and drafts these PRs; a human reviews and
merges. It never merges its own work.

## Local development

```sh
npm install
npm run dev            # http://localhost:4321
npm run build          # emits dist/ + llms*.txt + .md equivalents + Pagefind index
npm run generate:skills
npm run check          # astro check (types)
npm test               # vitest
```

## Editing the taxonomy logic or skills

- The pure taxonomy logic is in [`src/lib/taxonomy.ts`](./src/lib/taxonomy.ts); the pure skill-content
  builders are in [`src/lib/skills.ts`](./src/lib/skills.ts). Both are unit-tested under `tests/`.
- If you change either, update or add tests and run `npm test` before committing.
- Never hand-edit files under `plugin/skills/`. They are generated. Edit the page frontmatter (or
  `data/use-cases.json`) and re-run `npm run generate:skills`.

## Licensing and contributor terms

AI Stacks is open core. Keeping the data and content share-alike (copyleft) is what keeps the open
version open, and a separate commercial license is what funds the ongoing curation. For that model to
work, contributions need clear terms up front. By opening a PR you agree to all of the following.

**Your contribution is licensed under the project's licenses.** Code contributions are licensed
under Apache-2.0, data contributions under ODbL-1.0, and written-content contributions under
CC-BY-SA-4.0, matching `LICENSE` and `LICENSE-content`.

**You grant a relicensing right for dual-licensing.** You grant Timothy Jordan (the maintainer) a
perpetual, worldwide, non-exclusive, royalty-free right to also license your contribution under
alternative terms, including commercial licenses that omit the share-alike obligation. This is what
lets the project offer a paid commercial license for closed use without having to track down every
contributor. **You keep the copyright to your contribution**; this is an additional license grant,
not an assignment.

**Sign off your commits (DCO).** Certify that you have the right to submit your contribution under
these terms by signing off each commit with `git commit -s`, which appends a `Signed-off-by` line
per the [Developer Certificate of Origin](https://developercertificate.org).

**Only contribute what you can.** Do not paste provider text, pricing tables, or datasets that carry
their own incompatible license. Capture facts from primary sources in your own words and cite them,
per the fit-gate flow above.
