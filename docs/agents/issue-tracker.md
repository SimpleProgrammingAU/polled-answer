# Issue tracker: Jira (atlassian-spau)

Issues and specs for this repo live in Jira on simpleprogramming.atlassian.net, project `KAN`, as children of **KAN-10 "Polled Answer"** (issue type `Project`, Jira's epic level). Use only the `atlassian-spau` MCP server (`mcp__atlassian-spau__*` tools). Other Atlassian connectors point at different sites.

- **cloudId**: `f6a8c5a2-00b8-4dea-9001-dc79871386a5`
- **Project key**: `KAN`
- **Parent**: `KAN-10`

## Setting up a workstation

A new workstation needs three things before an agent works a ticket on it.

**The MCP server.** Add Atlassian's remote MCP server under this name, at user scope, then sign in:

```sh
claude mcp add --scope user --transport http atlassian-spau https://mcp.atlassian.com/v2/mcp
```

In Claude Code, run `/mcp`, choose `atlassian-spau` and authenticate with the account that has access to simpleprogramming.atlassian.net. The v1 endpoints, such as `https://mcp.atlassian.com/v1/mcp`, are retired, and their credentials don't carry over to v2.

**The KAN task workflow** (see [Workflow](#workflow)). It lives in the maintainer's Claude Code user instructions, `~/.claude/CLAUDE.md`, and no repository holds it, so copy it there from a workstation that has it. An agent whose instructions don't include it asks the maintainer for it before planning a task, rather than working without it.

**`/grill-with-docs`**, which the maintainer types at the workflow's grilling step. It comes from the `mattpocock-skills` plugin in the `claude-plugins-official` marketplace, so install that if it's missing: `/plugin install mattpocock-skills@claude-plugins-official`.

## Conventions

- **Create an issue**: `createJiraIssue` with `projectKey: "KAN"`, `parent: "KAN-10"`, and `issueType` `Task` (`Bug` for defects, `Story` for user-facing behaviour). Descriptions are markdown. New issues start in **Idea**.
- **Read an issue**: `getJiraIssue` with `view: "evidence"` (includes links). Comments come from `listJiraIssueComments`, which is called directly.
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
- **Phase release tasks**: each roadmap phase ends with a `Task` named `Phase N: Release the phase's packages and check Windows`. Create it with the phase's other tasks, ranked last among them, and rank any task the phase gains later above it. A package release the maintainer asks for between phases gets a `Task` of its own ([CONTRIBUTING](../../CONTRIBUTING.md#package-releases)). [Workflow](#workflow) says how either is worked.

## Workflow

Every KAN task follows the **KAN task workflow** in the maintainer's Claude Code user instructions (`~/.claude/CLAUDE.md`, see [Setting up a workstation](#setting-up-a-workstation)). It sets each task's steps from plan to Done, its hold points, its code reviews, and the Jira status for each step, including for a task with a server deploy. Claude Code loads it into every session on a workstation set up as above, so this doc doesn't repeat its steps: it gives this repo's parts of them, below and under [Pull requests](#pull-requests). Where the two differ, the workflow wins. A ticket that ends without a pull request skips it: a wayfinding ticket that ends with an answer (see [Wayfinding operations](#wayfinding-operations)), or a phase release task with nothing to release (below).

This repo's parts:

- **Main branch**: `main`. Pull requests target it, and `mattpocock-skills:code-review` reviews against it.
- **Checks**: `pnpm check` ([README](../../README.md#getting-set-up)).
- **Idea first**: a ticket still in Idea moves to To Do before it moves to In Progress.
- **Only a human merges**: an agent never merges a pull request, whether through Bitbucket, by merging locally into `main`, or by pushing to `main`, even when asked. It gives the pull request's link instead.
- **Release tasks**: a phase release task (see [Conventions](#conventions)), or a package release the maintainer asks for between phases, is worked one of two ways.
    - **With a release PR**: when a package's changelog has an `## Unreleased` section, the task follows the workflow, and its [release PR](../../CONTRIBUTING.md#the-release-pr) adds to two steps. At the hold point for the merge, the agent also asks the maintainer for the [Windows check](../../CONTRIBUTING.md#the-windows-check) on the PR's branch, up to date with `main`. Closing the task, the agent tags the merge commit for each package the PR released and pushes the tags ([CONTRIBUTING](../../CONTRIBUTING.md#tagging-a-package-release)), then moves the task to Done.
    - **With nothing to release**: when no package's changelog has an `## Unreleased` section, a phase release task has no pull request, so it skips the workflow. Whoever works it claims it by assigning it to themselves (accountId from `atlassianUserInfo`), moves it to In Progress, confirms that no changelog has an `## Unreleased` section, and asks the maintainer for the Windows check on `main`. Once the check passes, they comment and move the task to In Review, then Done. Whatever the check finds is fixed in a task and pull request of its own, then checked again.

The Jira statuses, checked 2026-10-17, which Task, Story, Bug and Subtask share:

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

## Pull requests

The workflow says when a pull request opens as a draft, when it goes ready and when its ticket moves. Here, pull requests are on Bitbucket, in `simpleprogrammerau/polled-answer`. They're managed through `atlassian-spau`: its Bitbucket operations run through `executeRead` and `executeWrite`, and take `workspaceId: "simpleprogrammerau"` and `repoId: "polled-answer"` instead of a cloudId.

- **Branch**: off `main`, as `<type>/KAN-<n>-<short-kebab-summary>`, such as `feature/KAN-63-ballot-types`. The type is `feature` for most work, or another when it fits the ticket better, such as `bugfix` for a `Bug`.
- **Commit messages**: one short line starting with the ticket key, such as `KAN-63 Fix what review found`, with no body and no Claude or AI trailer: no `Co-Authored-By`, no `Claude-Session`. The pull request's description carries the session link instead.
- **Draft**: run `pnpm check`, then push the branch and create the draft with `createBitbucketRepoPullRequest`, with `targetBranch: "main"`, `draft: true` and `closeSourceBranch: true`. Then comment its link on the ticket.
- **Ready**: `updateBitbucketRepoPullRequest` with `draft: false`.
- **Description**: written to the `mattpocock-skills:pr` template, whose Summary, Evidence and Merge Danger sections it keeps, as [pull request #31](https://bitbucket.org/simpleprogrammerau/polled-answer/pull-requests/31)'s does. This repo adds:
    - in Summary, the ticket, linked; the commits, numbered; what the grilling decided; a section for each review's fixes; and a section for any change outside the ticket, which lists its files;
    - in Evidence, the checks run, on which commits, and what they gave;
    - at the end, the "Generated with Claude Code" line and the session link.

    When the pull request leaves draft, the description is rewritten to cover the revisions agreed since it opened.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if external PRs on this repo's code host should be triaged as requests; `/triage` reads this flag.)_

## When a skill says "publish to the issue tracker"

Create a Jira issue in `KAN` with `parent: "KAN-10"`.

## When a skill says "fetch the relevant ticket"

`getJiraIssue` on the key (e.g. `KAN-42`), plus its comments.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a Task under KAN-10; its **child** tickets are Subtasks of the map.

A `research`, `prototype` or `grilling` ticket ends with an answer, not a pull request, so it skips the KAN task workflow: it is claimed and resolved as below. A `task` ticket's work lands in a pull request, so once claimed it follows the workflow from plan to Done.

- **Map**: a `Task` with `parent: "KAN-10"` and label `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body in its description.
- **Child ticket**: a `Subtask` with `parent: <map key>` and label `wayfinder:<type>` (`research`/`prototype`/`grilling`/`task`). Once claimed, it is assigned to the driving dev.
- **Blocking**: the `Blocks` link type via `createJiraIssueLink` (`executeWrite`), with `inwardIssue` = the blocker and `outwardIssue` = the blocked ticket. A ticket is unblocked when every "is blocked by" issue is Done or Cancelled.
- **Frontier query**: `parent = <map> AND statusCategory != Done AND status != Shelved AND assignee is EMPTY ORDER BY rank ASC`, then drop any with an open "is blocked by" link (`getJiraIssue` with `view: "evidence"`). The first one wins.
- **Claim**: set yourself as assignee with `editJiraIssue` (accountId from `atlassianUserInfo`); this is the session's first write. An answer ticket then moves Idea → To Do → In Progress. A `task` ticket moves when the workflow says.
- **Resolve**: for an answer ticket, comment the answer, In Progress → In Review → Done, then append a context pointer (gist + key) to the map's Decisions-so-far. Done is terminal, so resolve only once the answer is final. A `task` ticket appends its pointer once the workflow has taken it to Done.
