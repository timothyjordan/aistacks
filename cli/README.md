# aistacks

Install the [AI Stacks](https://aistacks.dev) agent skills into your coding agents.

AI Stacks is an open-source directory mapping 15 platforms and 16 specialist providers against a
12-primitive taxonomy for production AI agents. This CLI installs the directory's scoped agent
**skills** (by provider, by composition, and by use case) into whichever coding agents you use.

Requires **Node.js 22 or newer**.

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
- **link** (`--link`): one shared copy under `~/.agents/skills` (or `./.agents/skills` with `--local`), symlinked from each agent so they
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
| `--force` | Overwrite foreign/unowned files or symlinks at target paths |
| `-y`, `--yes` | Apply without prompting |
| `-o`, `--output <text\|json>` | Human output (default) or a JSON plan |

You can also name skills directly: `aistacks install build-on-aws compose-agent-stack`.

## Compose your stack

Beyond the reference skills, AI Stacks ships a guided **composer** (`define-agent-stack`) that turns
the directory into an editable stack definition. On Claude Code, the installer also adds the
`/define-agent-stack` slash command; on all other supported agents, invoke the skill in chat:

```sh
npx aistacks install define-agent-stack
# then, in your agent:
/define-agent-stack          # Claude Code; on other agents, ask to "compose my agent stack"
```

It walks the 12 primitives, presents directory options, maturity states, and trade-offs neutrally so
you choose or skip each slot, and writes an owned block to your project's `AGENTS.md`: a decision
record, a build spec, and machine-readable config every coding agent already reads. The block is
written by a deterministic command, so the rest of your `AGENTS.md` is never touched:

```sh
npx aistacks stack apply --from stack.yaml          # write/reconcile the block (or pipe YAML on stdin)
npx aistacks stack apply --from stack.yaml --check  # preview drift without writing (exits 1 on drift)
npx aistacks stack show                             # print the current stack
```

### Stack command flags

| Command | Flag | Effect |
| :--- | :--- | :--- |
| `stack apply` | `--from <file>` | Read stack YAML or JSON from a file instead of stdin |
| `stack apply` / `stack show` | `--file <path>` | Target a custom file instead of `./AGENTS.md` |
| `stack apply` | `--check` | Report drift without writing; exit 1 if the block differs |
| `stack apply` / `stack show` | `-o`, `--output <text\|json>` | Format output as text (default) or JSON |

It's yours to edit and re-run: the YAML header is the source of truth, and re-applying reconciles
without clobbering anything outside the block.

## Links

- Directory: https://aistacks.dev
- Source: https://github.com/timothyjordan/aistacks

## License

Apache-2.0. See [LICENSE](./LICENSE).
