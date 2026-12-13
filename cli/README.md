# aistacks

Install the [AI Stacks](https://aistacks.dev) agent skills into your coding agents.

AI Stacks is an open-source directory mapping 15 platforms and 16 specialist providers against a
12-primitive taxonomy for production AI agents. This CLI provides a thin wrapper over `npx skills`
for installing the directory's 27 scoped agent **skills** (by provider, by composition, and by use
case) and manages project agent-stack definitions via `aistacks stack`.

Requires **Node.js 22 or newer**.

## Usage

```sh
npx aistacks install      # delegates to npx skills add timothyjordan/aistacks
npx aistacks update       # delegates to npx skills update
npx aistacks uninstall    # delegates to npx skills remove
```

You can also invoke `npx skills` directly against the repository's flat `skills/` layout:

```sh
npx skills add timothyjordan/aistacks
```

### How it installs

`aistacks install`, `aistacks update`, and `aistacks uninstall` delegate to `npx skills` (`skills add`,
`skills update`, and `skills remove`). By default, `install` targets `timothyjordan/aistacks` at
project scope (`--local`) and lets `npx skills` handle agent detection, interactive skill/agent
selection, and symlink installation (or file copies when `--copy` is passed).

You can also name skills directly and pass trailing `npx skills` options after the skill names:

```sh
npx aistacks install build-on-aws compose-agent-stack
npx aistacks install --list
npx aistacks uninstall build-on-aws
```

For safety, `aistacks uninstall --all` and wildcard targets (`*`) are rejected without running
`npx skills remove` so it cannot remove skills installed from other repositories. Name specific
skills or run `npx skills remove` directly. Legacy custom-installer flags (`--link`, `--force`,
`--check`, `--dry-run`, and `-o`/`--output`) were removed on skill commands; run
`npx skills add --help` for full upstream options.

### Flags

| Flag | Commands | Effect |
|---|---|---|
| `--source <repo>` | `install` | Skill source repository or local path (default: `timothyjordan/aistacks`) |
| `-g`, `--global` | `install`, `update`, `uninstall` | Act on the user-global skills directory |
| `--local` | `install`, `update`, `uninstall` | Omit `-g`/`--global` (forwards `--project` on `update`; interactive `install` without `-y` may still prompt for scope) |
| `--copy` | `install` | Copy skill files instead of symlinking |
| `-a`, `--agent <name>` | `install`, `update`, `uninstall` | Restrict to specific agents (repeatable), e.g. `--agent claude-code --agent cursor` |
| `--all` | `install` | Install all skills into all detected agents |
| `-y`, `--yes` | `install`, `update`, `uninstall` | Apply without prompting |
| `--list` | `install` | List available skills from the source |

## Compose your stack

Beyond the reference skills, AI Stacks ships a guided **composer** (`define-agent-stack`) that turns
the directory into an editable stack definition using Three-Tier Progressive Disclosure:

```sh
npx aistacks install define-agent-stack
# or directly:
npx skills add timothyjordan/aistacks --skill define-agent-stack
```

In your agent, invoke `/define-agent-stack` (in agents that support skill slash commands) or ask it
to **"compose my agent stack"**. It walks the 12 primitives, presents directory options, maturity
states, and trade-offs neutrally so you choose or skip each slot, and writes the stack via
`aistacks stack apply`:

- **Tier 3 (`.agents/references/agent-stack.md`):** Holds the canonical `yaml aistacks-stack` header,
  12-primitive decision record, and build steps inside owned markers.
- **Tier 1 (`AGENTS.md`):** Holds a compact 6-line pointer block linking to
  `.agents/references/agent-stack.md`. When `AGENTS.md` contains a `<!-- reporig:start -->` fence,
  the pointer is placed immediately above `<!-- reporig:start -->` so `reporig` updates never
  overwrite it.

Existing inline `AGENTS.md` stack blocks migrate automatically to Tier 3 + pointer on `stack apply`,
and `stack show` reads `.agents/references/agent-stack.md` first with fallback to inline blocks:

```sh
npx aistacks stack apply --from stack.yaml          # write/reconcile Tier 3 doc + Tier 1 pointer (or pipe YAML on stdin)
npx aistacks stack apply --from stack.yaml --check  # preview drift across both files without writing (exits 1 on drift)
npx aistacks stack show                             # print the active stack YAML
```

### Stack command flags

| Command | Flag | Effect |
| :--- | :--- | :--- |
| `stack apply` | `--from <file>` | Read stack YAML or JSON from a file instead of stdin |
| `stack apply` / `stack show` | `--stack-file <path>` | Canonical Tier 3 stack file (default: `.agents/references/agent-stack.md`, resolved relative to `dirname(agentsFile)`) |
| `stack apply` / `stack show` | `--agents-file <path>` / `--file <path>` | Tier 1 `AGENTS.md` file to update or inspect (default: `./AGENTS.md`) |
| `stack apply` / `stack show` | `--inline` | Write or read the full stack block directly in `AGENTS.md` instead of a Tier 3 file |
| `stack apply` | `--no-agents-md` | Write only the Tier 3 stack file without touching `AGENTS.md` |
| `stack apply` | `--check` | Report drift without writing; exit 1 if either target file differs |
| `stack apply` / `stack show` | `-o`, `--output <text\|json>` | Format output as text (default) or JSON |

It is yours to edit and re-run: the YAML header in `.agents/references/agent-stack.md` is the
source of truth, and re-applying reconciles both files without clobbering anything outside the
owned markers.

## Links

- Directory: https://aistacks.dev
- Source: https://github.com/timothyjordan/aistacks

## License

Apache-2.0. See [LICENSE](./LICENSE).
