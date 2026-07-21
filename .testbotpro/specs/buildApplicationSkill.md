# buildApplicationSkill
> Build a use-case "application" skill from a use-case archetype record.

## Acceptance criteria
- Returns an object with `name`, `family`, and `content`.
- `family` is exactly `"applications"`.
- `name` equals the use-case's `skillName`.
- `content` begins with a YAML frontmatter block containing `name:` (equal to skillName) and `description:`.

## Must
- The content includes both the single-provider stack and the best-of-breed stack from the record.
- The content includes the use-case's `why` text.
- The content includes a Rules section.
- The description references the use-case trigger and the anchor primitive.
- When the record has a `noCodeOption`, it appears in the content; when absent, no all-in-one/no-code option line is emitted.

## Must not
- Must not throw when `noCodeOption` is absent.
- Must not emit an all-in-one / no-code option when the record has none.
