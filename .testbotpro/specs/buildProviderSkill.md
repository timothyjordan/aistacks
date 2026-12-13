# buildProviderSkill
> Build a single-provider, scoped `build-on-<provider>` agent skill from a platform's factual frontmatter.

## Acceptance criteria
- Returns an object with `name`, `family`, and `content`.
- `family` is `"providers"`.
- `name` is `"build-on-"` followed by the provider slug with any leading `"platforms/"` stripped.
- `content` begins with YAML frontmatter containing `name:` and `description:`.

## Must
- Stay scoped to the chosen provider's primitives unless asked for external options.
- List `ga` primitives under `First-party GA`, `partial`/`preview` under `Partial, preview, or partner`, and `none`/missing under `Not offered (bring your own)`.
- Include a `Rules` section and the provider's `position` text when present.

## Must not
- Must not include numeric scores, `/36` totals, or em-dashes.
- Must not cross a `ga` primitive into `Not offered` or a `none` primitive into `First-party GA`.
- Must not throw when `primitives` is partial or empty.
