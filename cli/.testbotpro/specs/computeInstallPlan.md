# computeInstallPlan
> Compute the declarative plan for installing a set of skills into a set of agents, before any write.

Input: `{ agents: AgentEntry[], mode: 'copy'|'link', scope: 'global'|'local', ctx: PathCtx, fs: SkillFs, skills: CatalogSkill[], force: boolean }`. Output: `PlanEntry[]` (each carries `skill`, `agent`, `op`, `path`, `status`, optional `linkTarget`/`sourceText`/`reason`). Tests build an in-memory `SkillFs` and use agents from the exported `AGENT_REGISTRY`; the source SKILL.md text for each catalog skill is read via `fs` from the skill's `path`.

## Acceptance criteria
- Produces entries covering every selected skill for every target agents-directory (agents sharing one skills dir are grouped so a skill is planned once per directory, not once per agent).
- **Copy mode:** each skill yields a `write` entry whose `path` is `<skillsDir>/<skill.name>/SKILL.md`.
- **Link mode:** each skill yields one shared `write` entry (the real copy under the shared `.agents/skills` dir) plus a `symlink` entry per agent dir whose `path` is `<agentSkillsDir>/<skill.name>` and whose `linkTarget` is the shared skill dir.
- **Status classification** for a copy/shared-write target:
  - `create` when nothing exists at the target.
  - `up-to-date` when our identical SKILL.md content is already there.
  - `update` when our skill is there but the content differs (stale).
  - `blocked` when a FOREIGN file is there (an existing SKILL.md whose frontmatter `name` is not this skill) and `force` is false.

## Must
- When `force` is true, a target that would be `blocked` is planned as a write/update instead (never `blocked`).
- A `write` entry carries the source SKILL.md text to write (`sourceText`).
- `up-to-date` entries are reported but represent no change (their op is not applied).
- Be pure: read only through the injected `fs`; never touch the real filesystem, `process`, or the clock.

## Must not
- Must not plan a destructive `write`/`update` over a foreign file unless `force` is set (it must be `blocked`).
- Must not throw when targets are missing (the common create case) or when `skills` is empty (returns `[]`).
- Must not emit a `blocked` entry for a target that already holds our own up-to-date skill.
