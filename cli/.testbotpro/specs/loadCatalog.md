# loadCatalog
> Discover the bundled skills by scanning `<root>/<family>/<skill>/SKILL.md`.

Families are `providers`, `composition`, `applications`. Uses the injected `SkillFs` (so tests
provide an in-memory filesystem). Each result is `{ family, name, description, path }`.

## Acceptance criteria
- Returns one CatalogSkill per `SKILL.md` found under `<root>/<family>/<skillDir>/SKILL.md`, for each of the three known families.
- Each entry's `name` and `description` come from that SKILL.md's frontmatter; `family` is the containing family dir; `path` is the absolute path to that SKILL.md.
- The catalog is ordered by family (providers, then composition, then applications) and by name within a family.

## Must
- Skip a skill directory whose SKILL.md has no frontmatter `name`.
- Ignore directories that are not one of the three known families.
- Return an empty array when the root is empty or missing.

## Must not
- Must not throw when a family dir or skill dir is missing, or when a SKILL.md is absent/empty.
- Must not include an entry without a `name`.
