# Issue tracker: Jira (KAN)

This is the repo's profile for the KAN task workflow, which holds the process: each task's steps and hold points, its branches, commits and pull requests, and its Jira statuses. The workflow is in the maintainer's `~/.claude/CLAUDE.md`, and `~/.claude/kan/jira.md` gives the Jira site, issue types, statuses and triage labels. When the workflow isn't loaded, read it from the artifact <https://claude.ai/artifact/S4eUAWzZGbUwqYbK339TAZ> (Artifact tool, `read`) before any Jira, branch or pull request work. This page holds only what this repo does differently or in addition.

## Epic

KAN-10 "Polled Answer", with no label. Every ticket sits under KAN-10, or is a Subtask of a ticket that does, so queries find this repo's work by parent rather than by label, as [triage-labels.md](triage-labels.md) shows.

## Repo

`simpleprogrammerau/polled-answer` on Bitbucket. Its main branch is `main`: pull requests target it, and the first code review uses it as its fixed point.

## Checks

- **Before every push:** `pnpm check` ([README](../../README.md#getting-set-up)).
- **A new checkout or worktree:** `pnpm install --frozen-lockfile`, then `pnpm run prepare` once, which installs the git hooks (see [Commit hook](#commit-hook)). pnpm runs `prepare` only on an install that changes something.
- **Bitbucket Pipelines doesn't run** for this repo, because of an account problem (2026-10-18). Instead, run the script of `bitbucket-pipelines.yml` in the `node:26` image, on a fresh clone of the pull request's branch, at each review hold and before the pull request goes ready. Its result goes in the hold's report and the pull request's `## Checks`.

## Phases

[The roadmap](../roadmap.md#5-phases) sets this repo's phases. A phase's tickets sit directly under KAN-10, titled `Phase N: …`, with Subtasks where one breaks into parts. A ticket's type follows what the work is, as `jira.md` says.

Each phase ends with a Task named `Phase N: Release the phase's packages and check Windows`. It's created with the phase's other tickets and ranked last among them, and any ticket the phase gains later is ranked above it. A package release the maintainer asks for between phases gets a Task of its own ([CONTRIBUTING](../../CONTRIBUTING.md#package-releases)). Either kind of release task is worked one of two ways:

- **With a release PR,** when a package's changelog has an `## Unreleased` section. The task follows the workflow, and its [release PR](../../CONTRIBUTING.md#the-release-pr) adds to two steps. At the merge's hold point, the agent also asks the maintainer for the [Windows check](../../CONTRIBUTING.md#the-windows-check) on the PR's branch, up to date with `main`. Closing the task, it [tags](../../CONTRIBUTING.md#tagging-a-package-release) the merge commit for each package the PR released, and pushes the tags.
- **With nothing to release,** when no package's changelog has an `## Unreleased` section. A phase's release task then has no pull request, so it skips the workflow's steps. Whoever works it assigns it to themselves, moves it to In Progress, confirms that no changelog has an `## Unreleased` section, and asks the maintainer for the Windows check on `main`. Once the check passes, they comment and move the task to In Review, then Done. Whatever the check finds is fixed in a ticket and pull request of its own, then checked again.

## Deploying

Nothing, yet. The packages aren't published, and nothing is deployed until [phase 4](../roadmap.md#phase-4-education-api-and-the-first-deployment) brings the first docker and nginx entries. A package release reaches its users as a git tag, made when its release task closes. So a pull request's `## Deploying` says "Nothing", unless it changes the git hooks, when each existing checkout runs `pnpm run prepare` once.

## Commit hook

[`.githooks/commit-msg`](../../.githooks/commit-msg), copied from word-wicket, refuses a commit whose first line doesn't start with a KAN key. Here lefthook runs it, from the `commit-msg` job in [`lefthook.yml`](../../lefthook.yml), beside the pre-commit hook that lints, formats, spell-checks and checks the links of each commit. Other KAN repos point `core.hooksPath` at `.githooks/` instead, with an `install-hooks.mjs`, but that would switch lefthook's hooks off. `pnpm run prepare`, which is `lefthook install`, installs both.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if external PRs on this repo's code host should be triaged as requests; `/triage` reads this flag.)_
