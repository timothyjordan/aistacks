# Security Policy

## Reporting a Vulnerability

Please report security vulnerabilities privately using [GitHub Security Advisories](https://github.com/timothyjordan/aistacks/security/advisories/new) on `timothyjordan/aistacks`.

Do not open a public GitHub issue for an undisclosed vulnerability.

When submitting a report, include:

- A description of the vulnerability and its potential impact.
- Steps to reproduce or a proof of concept.
- The affected component, file path, or URL.

## Scope

The following components in this repository are in scope:

- The AI Stacks documentation site (`src/`)
- The Cloudflare Worker (`worker/` and `wrangler.toml`)
- The `aistacks` CLI (`cli/`)
- The skills generator and packaging scripts (`scripts/generate-skills.ts`, `cli/scripts/`)

Third-party providers listed in the directory are out of scope; report issues with those services directly to their respective security teams.

## Response Timeline

- **Acknowledgment:** within 3 business days of receiving your report.
- **Triage and update:** within 7 business days with a severity assessment and remediation plan.
- **Disclosure:** coordinated with the reporter once a fix is released.
