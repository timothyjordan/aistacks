<!--
Use this template for DATA changes to the directory: new provider entries,
maturity updates, price updates, preview-to-GA transitions, deprecations,
renames, and re-verifications.

The freshness agent fills this automatically. Human contributors: open your PR
with `?template=data-change.md` in the compare URL, or paste this structure.

The rule is absolute: no primary-source citation, no merge.
-->

## Summary

<!-- One line: what moved. e.g. "Vercel: Fluid compute is now GA, deploy partial to ga." -->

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
- **Rationale:** <why it is a multi-primitive platform, a focused primitive provider, or outside the scope of agent infrastructure>

## Author checklist

- [ ] Every data change above cites a **primary source** (the provider's own docs or pricing) with a quoted line.
- [ ] `lastVerified` updated on every touched page.
- [ ] `changelog.mdx` entry added for notable moves (new provider, maturity update, preview to GA, rename).
- [ ] Maturity states follow `ga` / `partial` / `preview` / `none` and prose stays neutral (no numeric grades or promotional superlatives).
- [ ] `npm run generate:skills` re-run if frontmatter changed (the `plugin/skills/` diff reflects only this change).

## Reviewer checklist

- [ ] Each cited quote actually appears at the linked source.
- [ ] The maturity state or price matches the quoted evidence.
- [ ] CI is green (build, `astro check`, link-check, a14y).
