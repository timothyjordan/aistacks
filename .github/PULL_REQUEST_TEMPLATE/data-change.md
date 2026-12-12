<!--
Use this template for DATA changes to the directory: new provider entries, score
changes, price updates, maturity transitions (preview to GA, deprecation),
renames, and re-verifications.

The freshness agent fills this automatically. Human contributors: open your PR
with `?template=data-change.md` in the compare URL, or paste this structure.

The rule is absolute: no primary-source citation, no merge.
-->

## Summary

<!-- One line: what moved. e.g. "Vercel: Fluid compute is now GA, runtime 2 to 3." -->

## Changes

<!-- One row per data change. -->

| Page | Field | Before | After |
| --- | --- | --- | --- |
|  |  |  |  |

## Primary-source citations (required)

<!--
One citation per data change, anchored to the provider's OWN documentation or
pricing page. Quote the exact line, and give the date you retrieved it.
-->

- **`<page>` / `<field>`**
  - Source: `<url>` (retrieved `<YYYY-MM-DD>`)
  - Quoted: "`<the exact sentence from the source that supports this change>`"

## New entrant only: fit-gate verdict

<!-- Delete this section unless this PR adds a provider. -->

- **Verdict:** platform | primitive | reject
- **Rationale:** <why it is a credible end-to-end platform, a canonical single-primitive provider, or not commensurate with peers>

## Author checklist

- [ ] Every data change above cites a **primary source** (the provider's own docs or pricing) with a quoted line.
- [ ] `lastVerified` updated on every touched page.
- [ ] `changelog.mdx` entry added for notable moves (new provider, score change, preview to GA, rename).
- [ ] Scores follow the 0 to 3 heuristic and match the cited evidence.
- [ ] `npm run generate:skills` re-run if frontmatter changed (the `plugin/skills/` diff reflects only this change).

## Reviewer checklist

- [ ] Each cited quote actually appears at the linked source.
- [ ] The score or price matches the quoted evidence.
- [ ] CI is green (build, `astro check`, link-check, a14y).
