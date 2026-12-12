# aistacks

Install the [AI Stacks](https://aistacks.dev) agent skills into your coding agents.

AI Stacks is an open-source directory of the primitives, platforms, and canonical building blocks
for production AI agents, and it ships those recommendations as installable, constrained agent
**skills** (by provider, by composition, by use-case). This CLI installs them into whichever coding
agents you use.

## Usage

```sh
npx aistacks install      # pick which skills + which agents, then install
npx aistacks update       # refresh installed skills
npx aistacks uninstall    # remove them
```

`install` is interactive by default: pick skills (grouped by family: providers, composition,
applications), pick the agents to install into, and choose how. Running `install` again also
**updates** anything already installed and tells you exactly what changed.

### How it installs

Two modes:

- **copy** (default): a `SKILL.md` per agent, under that agent's skills directory.
- **link** (`--link`): one shared copy under `~/.agents/skills`, symlinked from each agent so they
  stay in sync.

It detects the coding agents you have configured and installs into them: **Claude Code, Cursor,
GitHub Copilot, Gemini CLI, Codex, Windsurf, Antigravity, Cline, OpenCode, Roo Code, Zed**. An
install manifest (`.aistacks/installed.json`) tracks what AI Stacks put there, so `update` and
`uninstall` only ever touch our skills, never your own.

### Flags

| Flag | Effect |
|---|---|
| `--global` / `--local` | Install for your user (default) or just the current project |
| `--copy` / `--link` | A copy per agent (default), or one shared copy + symlinks |
| `--agent <name>` | Restrict to specific agents (repeatable), e.g. `--agent claude --agent cursor` |
| `--all` | Every skill, no prompt |
| `--check` / `--dry-run` | Show the plan, write nothing; exit 1 if anything is out of date |
| `--force` | Overwrite a foreign or modified file at a target path |
| `-y`, `--yes` | Apply without prompting |
| `-o`, `--output <text\|json>` | Human output (default) or a JSON plan |

You can also name skills directly: `aistacks install build-on-aws compose-agent-stack`.

## Compose your stack

Beyond the reference skills, AI Stacks ships a guided **composer** that turns the directory into an
editable stack definition. It installs like any skill (the `define-agent-stack` skill, plus a
`/define-agent-stack` slash command on agents that support commands). Install, then ask your agent to
compose:

```sh
npx aistacks install
# then, in your agent:
/define-agent-stack          # or just: "compose my agent stack"
```

It walks the 12 primitives, recommends a provider for each (you confirm or override), and writes an
owned block to your project's `AGENTS.md`: a decision record, a build spec, and machine-readable
config every coding agent already reads. The block is written by a deterministic command, so the
rest of your `AGENTS.md` is never touched:

```sh
aistacks stack apply --from stack.yaml   # write/reconcile the block (or pipe YAML on stdin)
aistacks stack show                      # print the current stack
```

It's yours to edit and re-run: the YAML header is the source of truth, and re-applying reconciles
without clobbering anything outside the block.

## Links

- Directory: https://aistacks.dev
- Source: https://github.com/timothyjordan/aistacks

## License

Apache-2.0. See [LICENSE](./LICENSE).
