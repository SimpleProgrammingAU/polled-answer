# Issue tracker: Jira (atlassian-spau)

Issues and specs for this repo live in Jira on simpleprogramming.atlassian.net, project `KAN`, as children of **KAN-10 "Polled Answer"** (issue type `Project`, Jira's epic level). Use only the `atlassian-spau` MCP server (`mcp__atlassian-spau__*` tools). Other Atlassian connectors point at different sites.

- **cloudId**: `f6a8c5a2-00b8-4dea-9001-dc79871386a5`
- **Project key**: `KAN`
- **Parent**: `KAN-10`

## Setting up the MCP server

On a new workstation, add Atlassian's remote MCP server under this name, at user scope, then sign in:

```sh
claude mcp add --scope user --transport http atlassian-spau https://mcp.atlassian.com/v2/mcp
```

In Claude Code, run `/mcp`, choose `atlassian-spau` and authenticate with the account that has access to simpleprogramming.atlassian.net. The v1 endpoints, such as `https://mcp.atlassian.com/v1/mcp`, are retired, and their credentials don't carry over to v2.

## Conventions

- **Create an issue**: `createJiraIssue` with `projectKey: "KAN"`, `parent: "KAN-10"`, and `issueType` `Task` (`Bug` for defects, `Story` for user-facing behaviour). Descriptions are markdown. New issues start in **Idea**.
- **Read an issue**: `getJiraIssue` with `view: "evidence"` (includes links). Comments come from `listJiraIssueComments` via `executeRead`.
- **List issues**: `searchJiraIssuesUsingJql`, always scoped with `parent = KAN-10 AND status != Shelved`, e.g. `parent = KAN-10 AND status != Shelved AND statusCategory != Done AND labels = ready-for-agent ORDER BY created ASC`. Untriaged: `parent = KAN-10 AND status != Shelved AND statusCategory != Done AND labels is EMPTY`.
- **List Subtasks**: a Subtask's parent is a Task, so `parent = KAN-10` misses it. No single query reaches it on this site (checked 2026-10-18: `portfolioChildIssuesOf` needs Jira Premium, and `parentEpic = KAN-10` returns only KAN-10, because its type is `Project`). Run two queries: `parent = KAN-10 AND status != Shelved AND statusCategory != Done` for the open Tasks, then `parent in (<their keys>) AND status != Shelved AND statusCategory != Done ORDER BY rank ASC` for their Subtasks.
- **Unblocked only**: JQL can't see whether a blocker is done. `issueLinkType != "is blocked by"` drops a ticket even after all its blockers are Done. So check each candidate's "is blocked by" links with `getJiraIssue` (`view: "evidence"`): a ticket is unblocked when every one of them is Done or Cancelled.
- **Comment on an issue**: `addOrEditJiraIssueComment`.
- **Assign an issue**: `editJiraIssue` with `fields: {assignee: {accountId: "<id>"}}`, with the id from `atlassianUserInfo`. A bare id string, `assignee: "<id>"`, is accepted but silently ignored (checked 2026-11-14), so read the issue back.
- **Apply / remove labels**: `editJiraIssue` with `fields: {labels: [...]}`. This **replaces** the whole list: read the current labels first, then send the full new list.
- **Change status**: `transitionJiraIssue` with a `transitionId` from `listJiraIssueTransitions`, chosen by its target status (`to.name`). Never pick by transition name: ids differ per source status, and In Review has two transitions both named "Finalise".
- **Close (completed)**: comment, then walk the issue to **Done**, which is reachable only from In Review or Ready to Merge (see **Workflow**).
- **Close (won't fix)**: comment, then transition to **Cancelled**, reachable from every open status except Shelved.
- **Category**: bug vs enhancement is the issue type (`Bug` vs `Task`/`Story`), not a label.
- **Phase release tasks**: each roadmap phase ends with a `Task` named `Phase N: Release the phase's packages and check Windows`. Create it with the phase's other tasks, ranked last among them, and rank any task the phase gains later above it. If any package's changelog has an `## Unreleased` section, whoever works it raises one release PR for those packages, and once it merges, tags the merge commit for each one. Either way, they ask the maintainer for the Windows check ([CONTRIBUTING](../../CONTRIBUTING.md#package-releases)). A package release the maintainer asks for between phases gets a `Task` of its own, worked the same way.

## Workflow

Checked 2026-10-17. Task, Story, Bug and Subtask share this workflow.

| From           | To                                       |
| -------------- | ---------------------------------------- |
| _(created)_    | Idea                                     |
| Idea           | To Do, Cancelled                         |
| To Do          | In Progress, Cancelled, Shelved          |
| In Progress    | In Review, Cancelled, Shelved            |
| In Review      | Ready to Merge, Done, Cancelled, Shelved |
| Ready to Merge | Done, Cancelled                          |
| Shelved        | Idea                                     |
| Done           | _(none: terminal, cannot be reopened)_   |
| Cancelled      | _(none: terminal, cannot be reopened)_   |

Shelved is in the "To Do" status category, so open-work queries exclude it explicitly.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if external PRs on this repo's code host should be triaged as requests; `/triage` reads this flag.)_

## When a skill says "publish to the issue tracker"

Create a Jira issue in `KAN` with `parent: "KAN-10"`.

## When a skill says "fetch the relevant ticket"

`getJiraIssue` on the key (e.g. `KAN-42`), plus its comments.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a Task under KAN-10; its **child** tickets are Subtasks of the map.

- **Map**: a `Task` with `parent: "KAN-10"` and label `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body in its description.
- **Child ticket**: a `Subtask` with `parent: <map key>` and label `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, it is assigned to the driving dev.
- **Blocking**: the `Blocks` link type via `createJiraIssueLink` (`executeWrite`), with `inwardIssue` = the blocker and `outwardIssue` = the blocked ticket. A ticket is unblocked when every "is blocked by" issue is Done or Cancelled.
- **Frontier query**: `parent = <map> AND statusCategory != Done AND status != Shelved AND assignee is EMPTY ORDER BY rank ASC`, then drop any with an open "is blocked by" link (`getJiraIssue` with `view: "evidence"`). The first one wins.
- **Claim**: set yourself as assignee with `editJiraIssue` (accountId from `atlassianUserInfo`); this is the session's first write. Then Idea → To Do → In Progress.
- **Resolve**: comment the answer, In Progress → In Review → Done, then append a context pointer (gist + key) to the map's Decisions-so-far. Done is terminal, so resolve only once the answer is final.
