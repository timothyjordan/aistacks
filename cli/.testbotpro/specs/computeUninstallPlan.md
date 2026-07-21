# computeUninstallPlan
> Compute which installed aistacks skills to remove, using the per-directory manifest and verifying ownership.

Input: `{ scope: 'global'|'local', ctx: PathCtx, fs: SkillFs, agents?: AgentEntry[], skills?: string[] }`. Output: `PlanEntry[]` of `remove` operations. Tests build an in-memory `SkillFs` and use agents from `AGENT_REGISTRY`. Installs are recorded in a manifest at `<skillsDir>/.aistacks/installed.json`.

## Acceptance criteria
- For each skills directory (per agent, default all agents in the registry), read its manifest and yield a `remove` entry for each installed skill it lists.
- A `remove` entry's `op` is `remove` and its `path` is the installed skill directory.
- With no manifest (nothing installed) for a directory, it contributes no entries.

## Must
- Before yielding a `remove`, verify the target dir's `SKILL.md` frontmatter `name` matches the skill the manifest claims; if it does not (a FOREIGN file now occupies that path), do NOT yield a remove for it.
- The `skills` filter restricts removals to the named skills; the `agents` filter restricts which directories are scanned. Omitting them defaults to every skill in every agent's manifest.
- Be pure: read only through the injected `fs`.

## Must not
- Must not yield a `remove` for a directory holding a foreign SKILL.md, even if the manifest still lists that name (stale manifest must never cause a foreign deletion).
- Must not throw when a manifest or skill directory is missing (returns no entries for it).
