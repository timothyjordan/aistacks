# buildApplicationSkill
> Build a neutral use-case archetype skill presenting workload constraints and illustrative stack patterns.

## Acceptance criteria
- Returns `name: uc.skillName`, `family: "applications"`, and `content` with YAML frontmatter mentioning the anchor primitive.
- Includes `Single-vendor example`, `Multi-vendor example`, `Workload considerations`, and a `Rules` section.
- Emits `No-code example` only when `uc.noCodeOption` is present.

## Must not
- Must not frame examples as exclusive endorsements or include em-dashes.
