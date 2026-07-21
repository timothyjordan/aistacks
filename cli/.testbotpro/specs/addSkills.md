# addSkills
> Merge newly-installed skills into a per-directory install manifest.

The manifest shape is `{ version: string, mode: 'copy'|'link', skills: {name, family}[] }`.

## Acceptance criteria
- Returns a Manifest whose `version` and `mode` equal the passed `version` and `mode` arguments.
- The result's `skills` contains every previously-present skill plus the newly-added ones.
- Adding a skill whose `name` already exists does NOT create a duplicate entry (dedup by `name`).

## Must
- Accept a null `base` (no prior manifest) and return a manifest containing just the added skills.
- Be deterministic and order-stable: the `skills` array is sorted the same way regardless of input order, so the same set of skills always serializes identically (the manifest must be byte-stable).
- Carry through each skill's `family` alongside its `name`.

## Must not
- Must not mutate the `base` argument.
- Must not include duplicate `name`s.
- Must not throw on a null base or an empty `skills` array.
