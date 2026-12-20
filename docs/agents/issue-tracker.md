# Issue tracker: Jira (KAN)

This repo's profile for the KAN task workflow, which [`CLAUDE.md`](../../CLAUDE.md) points to. It holds only what this repo does differently or in addition.

## Epic

KAN-10 "Polled Answer", with no label. Every ticket sits under KAN-10, or is a Subtask of a ticket that does, so queries find this repo's work by parent rather than by label, as `jira.md`'s Triage labels section says.

## Repo

`simpleprogrammerau/polled-answer` on Bitbucket, with `main` as its main branch.

## Checks

- **Before every push:** `pnpm check` ([README](../../README.md#getting-set-up)).
- **A new checkout or worktree:** `pnpm install --frozen-lockfile`, then `pnpm run prepare` once, which installs the git hooks (see [Commit hook](#commit-hook)). pnpm runs `prepare` only on an install that changes something.
- **Golden tests:** a pull request that changes how the engine counts (`packages/engine/src`), the golden tests, or the ballots of a scenario made from a golden dataset runs `pnpm test:golden` before it goes ready, and its `## Checks` says so, with each test's time. Its first run on a workstation fetches the golden datasets' files, about 175 MB, and the AEC refuses requests through some networks, such as a VPN ([CONTRIBUTING](../../CONTRIBUTING.md#golden-tests)).
- **Cross-checks:** a pull request that changes how the engine counts (`packages/engine/src`) or the cross-checks (`packages/engine/cross-checks`) runs `pnpm test:cross-checks` before it goes ready, and its `## Checks` says so, with the seed of each run and the summary it prints. They need Docker, or Podman with `DOCKER=podman`, and their first run builds the independent implementations' images ([CONTRIBUTING](../../CONTRIBUTING.md#cross-checks)).
- **Container test:** a pull request runs `DOCKER=podman pnpm test:container` before it goes ready, and its `## Checks` says so, when it changes any of these: the `Dockerfile`, `.dockerignore`, `compose.yml` or the test itself (`packages/api/container`); how the API starts or stops, or its settings; its dependencies, its workspace packages' included; or the Node or pnpm pin ([CONTRIBUTING](../../CONTRIBUTING.md#container-test)).
- **Bitbucket Pipelines doesn't run** for this repo, because of an account problem (2026-10-18). Instead, run the script of `bitbucket-pipelines.yml` in the `node:26` image, on a fresh clone of the pull request's branch, at each review hold and before the pull request goes ready. Its result goes in the hold's report and the pull request's `## Checks`.

## Phases

[The roadmap](../roadmap.md#5-phases) sets this repo's phases. A phase has no Feature of its own, because the phases were ticketed before the workflow became KAN-wide: a phase's tickets sit directly under KAN-10, titled `Phase N: …`, with Subtasks where one breaks into parts.

Each phase ends with a Task named `Phase N: Release the phase's packages`. It's created with the phase's other tickets and ranked last among them, and any ticket the phase gains later is ranked above it. A package release the maintainer asks for between phases gets a Task of its own ([CONTRIBUTING](../../CONTRIBUTING.md#package-releases)). Either kind of release task is worked one of two ways:

- **With a release PR,** when a package's changelog has an `## Unreleased` section. The task follows the workflow, and its [release PR](../../CONTRIBUTING.md#the-release-pr) adds to three steps. Before raising it, the agent reviews the whole file of each schema version it publishes, as that section says. When it asks the maintainer to merge, the agent also asks for the [Windows check](../../CONTRIBUTING.md#the-windows-check) on the PR's branch, up to date with `main`, unless the check is on hold. Closing the task, it [tags](../../CONTRIBUTING.md#tagging-a-package-release) the merge commit for each package the PR released, and pushes the tags.
- **With nothing to release,** when no package's changelog has an `## Unreleased` section. A phase's release task then has no pull request, so it skips the workflow's steps. Whoever works it assigns it to themselves, moves it to In Progress, confirms that no changelog has an `## Unreleased` section, and asks the maintainer for the [Windows check](../../CONTRIBUTING.md#the-windows-check) on `main`, unless the check is on hold. Once the check passes, or at once while it's on hold, they comment and move the task to In Review, then Done. Whatever the check finds is fixed in a ticket and pull request of its own, then checked again.

Either way, the release task runs the [golden tests](../../CONTRIBUTING.md#golden-tests), `pnpm test:golden`, the [cross-checks](../../CONTRIBUTING.md#cross-checks), `pnpm test:cross-checks`, and the [container test](../../CONTRIBUTING.md#container-test), `pnpm test:container`, on `main` before the release, and its pull request's `## Checks`, or its comment when it has none, says so.

## Deploying

The API runs on the production server, at `https://api.polledanswer.com`. It's built there from a release tag, never from `main`, so a merged change reaches its callers in two steps, each with a ticket:

1. **A [package release](../../CONTRIBUTING.md#package-releases) of the API,** which tags the version. If the engine has changed since its own last release, it's released with the API or before it ([ADR 0011](../adr/0011-packages-versioned-independently-and-tagged.md)).
2. **A migration entry in the docker repository,** which checks out that tag on the server, then builds and recreates the API's container. Its README says how it's set up, under `docker-compose.polled-answer.yml`.

So a pull request's `## Deploying` says "Nothing", with that reason, except when it changes one of these:

- **[`compose.yml`](../../compose.yml), or a setting.** The docker repository's fragment repeats what `compose.yml` sets, so it says what the next docker entry must change there.
- **The git hooks.** Each existing checkout runs `pnpm run prepare` once.

The nginx repository holds the API's vhost, and the placeholder page at `https://polledanswer.com`, so a change to either is an entry there. The packages aren't published, so a package release of any other package reaches its users as a git tag, made when its release task closes.

## Commit hook

[`.githooks/commit-msg`](../../.githooks/commit-msg), copied from word-wicket, refuses a commit whose first line doesn't start with a KAN key. Here lefthook runs it, from the `commit-msg` job in [`lefthook.yml`](../../lefthook.yml), beside the pre-commit hook that lints, formats, spell-checks and checks the links of each commit. Other KAN repos point `core.hooksPath` at `.githooks/` instead, with an `install-hooks.mjs`, but that would switch lefthook's hooks off. `pnpm run prepare`, which is `lefthook install`, installs both. Unlike word-wicket's copy, the hook starts with this repo's licence header ([README](../../README.md#licence)), and prints the subject with `printf`, since `echo` under dash lets a subject with no KAN key through. KAN-319 fixes word-wicket's copy to match.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if external PRs on this repo's code host should be triaged as requests; `/triage` reads this flag.)_
