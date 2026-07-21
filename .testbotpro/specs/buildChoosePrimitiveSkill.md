# buildChoosePrimitiveSkill
> Build a focused "choose-<primitive>" selector skill that ranks providers for one primitive.

## Acceptance criteria
- Returns an object with `name`, `family`, and `content`.
- `family` is exactly `"composition"`.
- `name` is `"choose-"` followed by the given skill suffix (e.g. suffix `inference` → `choose-inference`).
- `content` begins with a YAML frontmatter block containing `name:` (equal to the skill name) and `description:`.

## Must
- Only providers scoring at least 2 (GA-or-better) on the target primitive appear as candidates.
- Candidates are listed strongest-first (descending score).
- At most 6 candidates are listed (a shortlist, not every qualifying provider).
- The content is scoped to the one named primitive and includes a Rules section telling the agent to stay scoped to it.

## Must not
- Must not list a provider that scores 0 or 1 on the target primitive.
- Must not list more than 6 candidates.
- Must not throw for an empty providers array (it yields a skill with no candidates).
