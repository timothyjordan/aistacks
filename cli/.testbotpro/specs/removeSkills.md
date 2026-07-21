# removeSkills
> Remove named skills from an install manifest.

## Acceptance criteria
- Returns a Manifest with the named skills removed from its `skills` array.
- Removing every remaining skill (so the manifest would be empty) returns `null` (the manifest is dropped, not left empty).
- A `null` base returns `null`.

## Must
- Remove only the entries whose `name` is in the given names list; leave the rest untouched.
- Preserve `version` and `mode` from the base when entries remain.
- Removing a name that is not present is a no-op (returns the manifest with the same remaining skills).

## Must not
- Must not mutate the `base` argument.
- Must not throw on a null base, an empty names list, or names not present.
- Must not return an empty-`skills` manifest (it returns null instead).
