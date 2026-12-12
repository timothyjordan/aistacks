# shortName
> Extract the short provider name from a `"Provider: Product"` page title.

## Acceptance criteria
- Splits on the first `": "` and returns the prefix (e.g. `"AWS: Bedrock AgentCore"` -> `"AWS"`).
- Returns the input unchanged when `": "` is absent (e.g. `"Temporal"` -> `"Temporal"`).
