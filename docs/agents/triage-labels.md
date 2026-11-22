# Triage labels

The triage labels are in `~/.claude/kan/jira.md` (Triage labels).

This repo has no label of its own, so its queries find its tickets by parent, under KAN-10. Shelved is in the "To Do" status category, so each query leaves it out explicitly.

- **Open tickets:** `parent = KAN-10 AND status != Shelved AND statusCategory != Done ORDER BY rank ASC`
- **Untriaged:** `parent = KAN-10 AND status = Idea AND (labels is EMPTY OR labels not in (needs-triage, needs-info))`. A `not in` alone skips a ticket with no labels.
- **Agent-ready:** `parent = KAN-10 AND labels = ready-for-agent AND status = "To Do"`
- **Waiting on the maintainer:** `parent = KAN-10 AND labels = ready-for-human AND status != Shelved AND statusCategory != Done`

None of these reach a Subtask, whose parent is a ticket under KAN-10, and no single query does on this site: checked 2026-10-18, `portfolioChildIssuesOf` needs Jira Premium, and `parentEpic = KAN-10` returns only KAN-10. So run each query again with `parent in (<the keys the first one found>)` in place of `parent = KAN-10`.
