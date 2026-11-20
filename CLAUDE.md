## Agent skills

### Issue tracker

Jira project `KAN` on simpleprogramming.atlassian.net, as children of KAN-10, via the `atlassian-spau` MCP only. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) as Jira labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.

## Task workflow

Every Jira task follows the KAN task workflow in `~/.claude/CLAUDE.md`, stopping at each hold point for the user. This repo's parts of it are in `docs/agents/issue-tracker.md`, "Workflow".
