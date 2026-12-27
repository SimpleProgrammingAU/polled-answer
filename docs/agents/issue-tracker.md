# Issue tracker: Jira (KAN)

This repo's profile for the KAN task workflow, which [`CLAUDE.md`](../../CLAUDE.md) points to. It holds only what this repo does differently or in addition.

The workflow, its artifact, the Jira project `KAN` and the pages they lead to are the maintainer's, and private, so nobody else can open them. Anyone else follows [CONTRIBUTING](../../CONTRIBUTING.md) instead.

## Epic

KAN-10 "Polled Answer", with no label. Every ticket sits under KAN-10, or is a Subtask of a ticket that does, so queries find this repo's work by parent rather than by label, as `jira.md`'s Triage labels section says.

## Repo

[`SimpleProgrammingAU/polled-answer`](https://github.com/SimpleProgrammingAU/polled-answer) on GitHub, with `main` as its main branch. It's public, and it differs from the maintainer's other repos, which are on Bitbucket:

- **Pull requests** are raised and readied with `gh`: `gh pr create --draft`, then `gh pr ready`. GitHub deletes a branch once it merges. Everyone can read a pull request, so its description explains the change without relying on the ticket, and leaves out the Claude session link.
- **Commits** follow [CONTRIBUTING](../../CONTRIBUTING.md#commits), so they carry no KAN key, and no `commit-msg` hook asks for one. A pull request's title carries none either.
- **Jira finds a change by its branch,** which still starts with the ticket's key, such as `KAN-526-publish-on-github`. GitHub's merge commit names the branch, so the key reaches `main`. The ticket gets a comment with the pull request's link.
- **Merging** needs a pull request whose branch is up to date with `main` and has passed CI. Rules on the repository enforce that, and keep release tags from being moved or deleted.

`simpleprogrammerau/polled-answer` on Bitbucket is the private, read-only history of development until the move to GitHub on 2026-12-22, with pull requests 1 to 75. Nothing is pushed there.

## Checks

- **Before every push:** `pnpm check` ([CONTRIBUTING](../../CONTRIBUTING.md#getting-set-up)).
- **A new checkout or worktree:** `pnpm install --frozen-lockfile`, then `pnpm run prepare` once, which installs the git hooks ([`lefthook.yml`](../../lefthook.yml)). pnpm runs `prepare` only on an install that changes something.
- **Before a pull request goes ready:** the checks that [CONTRIBUTING's Pull requests](../../CONTRIBUTING.md#pull-requests) asks of every pull request, which run the golden tests and the cross-checks whenever the changes call for each. Its `## Checks` says which ran and what they gave. The cross-checks need Docker, or Podman with `DOCKER=podman`. The golden tests' first run on a workstation fetches about 175 MB, and the AEC refuses requests through some networks, such as a VPN ([CONTRIBUTING](../../CONTRIBUTING.md#golden-tests)).
- **CI** runs `pnpm check` on Linux, Windows and macOS, and the [container test](../../CONTRIBUTING.md#container-test), the [generated polls' cross-checks](../../CONTRIBUTING.md#cross-checks-in-ci) and the [browser checks](../../CONTRIBUTING.md#browser-checks) on Linux, for each pull request and each push to `main` ([`ci.yml`](../../.github/workflows/ci.yml)). `gh pr checks` shows how it went. It passes before each review hold and before the pull request goes ready, and on `main` before a package release is tagged. A container test, or a build of the cross-checks' images, that fails on `main` too, for a reason no change caused, such as a new Node 26 image, gets a Bug ticket, ranked first and fixed before anything else merges. Its check stays required meanwhile. A difference that the cross-checks find on `main` gets a Bug ticket too, ranked first, but only package releases wait for it, unless it fails pull requests as well, or a release has merged and isn't tagged yet, when nothing else merges until it is. A security fix's release doesn't wait for a difference that the fix didn't cause ([CONTRIBUTING](../../CONTRIBUTING.md#tagging-a-package-release)).

## Phases

[The roadmap](../roadmap.md#5-phases) sets this repo's phases. A phase has no Feature of its own, because the phases were ticketed before the workflow became KAN-wide: a phase's tickets sit directly under KAN-10, titled `Phase N: …`, with Subtasks where one breaks into parts.

Each phase ends with a Task named `Phase N: Release the phase's packages`. It's created with the phase's other tickets and ranked last among them, and any ticket the phase gains later is ranked above it. A package release the maintainer asks for between phases gets a Task of its own ([CONTRIBUTING](../../CONTRIBUTING.md#package-releases)). Either kind of release task is worked one of two ways:

- **With a release PR,** when a package's changelog has an `## Unreleased` section, and always for phase 6, whose release brings four packages to [1.0.0](../versioning.md#what-100-means) together. The task follows the workflow, and its [release PR](../../CONTRIBUTING.md#the-release-pr) adds to three steps. Before raising it, the agent compares each package's changelog with what has changed since its last tag, and reviews the whole file of each schema version it publishes, as that section says. It asks the maintainer to merge only once CI has passed with the PR's branch up to date with `main`, and to merge nothing else until the tags are pushed, apart from a fix that the release needs. Closing the task, once CI has passed on the merge commit, it [tags](../../CONTRIBUTING.md#tagging-a-package-release) that commit for each package the PR released, and pushes the tags.
- **With nothing to release,** when no package's changelog has an `## Unreleased` section. A phase's release task then has no pull request, so it skips the workflow's steps. Whoever works it assigns it to themselves, moves it to In Progress, and confirms that no changelog has an `## Unreleased` section. Then they comment, and move the task to In Review, then Done.

Either way, the release task goes through the [security alerts](#security-alerts) first. Then it runs the [golden tests](../../CONTRIBUTING.md#golden-tests), `pnpm test:golden`, and the [cross-checks](../../CONTRIBUTING.md#cross-checks), `pnpm test:cross-checks`, on `main` before the release, and its pull request's `## Checks`, or its comment when it has none, says so. It doesn't run the [container test](../../CONTRIBUTING.md#container-test) by hand. CI runs it on the release PR and again on the merge commit that's tagged, and with nothing to release, nothing is deployed.

## Designs

[`design.md`](design.md) names the design system, and says how its copy on claude.ai is kept in step with [`packages/design-system`](../../packages/design-system/README.md). A task that adds a visual element, or changes how one looks, reads it before making its design.

## Deploying

The API runs on the production server, at `https://api.polledanswer.com`. It's built there from a release tag, never from `main`, so a merged change reaches its callers in two steps, each with a ticket:

1. **A [package release](../../CONTRIBUTING.md#package-releases) of the API,** which tags the version. If the engine has changed since its own last release, it's released with the API or before it ([ADR 0011](../adr/0011-packages-versioned-independently-and-tagged.md)).
2. **A migration entry in the docker repository,** which checks out that tag on the server, fetched from GitHub, then builds and recreates the API's container. Its README says how it's set up, under `docker-compose.polled-answer.yml`.

For an API release, the entry times the slowest known request to `POST /v1/chances` and the slowest known to `POST /v1/compare`, since timing only one route would miss a slower request to the other. Each is sent twice at once, and has to take less than 3.8 seconds. The last count in a full queue ends about 31 times as long after it's asked for as one takes, going by [`countingLimits`](../../packages/api/src/limits.ts)' two workers and 60 waiting, and nginx and the API both give up after 120 seconds. So a change to either limit changes the 3.8 too. On 2026-12-26, with 50 options in each, the slowest known were:

- **Chances** under Australian Senate STV with one seat, for 10,000 ballots that each rank 12 options, no option starting ahead of another.
- **A comparison** under 10 sets of Ranked Pairs' or Schulze's rules, for 2,500 ballots that each rank every option.

So a pull request's `## Deploying` says "Nothing", with that reason, except when it changes one of these:

- **[`compose.yml`](../../compose.yml), or a setting.** The docker repository's fragment repeats what `compose.yml` sets, so it says what the next docker entry must change there.
- **A git hook that's added.** Each existing checkout runs `pnpm run prepare` once. One that's removed needs nothing, since Lefthook does nothing for a hook with no jobs.
- **A required CI job that's added, renamed or removed.** The maintainer changes the required status checks of `main`'s ruleset to match. The ruleset requires each check by its job's name, so a name it lists that no job reports leaves every pull request waiting.

The nginx repository holds the API's vhost, and the placeholder page at `https://polledanswer.com`, so a change to either is an entry there. The packages aren't published, so a package release of any other package reaches its users as a git tag, made when its release task closes.

## Security fixes

A pull request here is public from its first push, draft or not, so a fix for a vulnerability that isn't public yet takes a private route, as [SECURITY](../../SECURITY.md#what-happens-next) promises:

1. **Open a draft security advisory** on GitHub, or use the one that the report made, and start its temporary private fork. The fix's branch is pushed there and nowhere else, and its review holds use that branch. Until the fix is public, nothing about it goes in a public issue, pull request, branch or commit.
2. **Check it by hand.** CI doesn't run on a temporary private fork, so `pnpm check`, the [container test](../../CONTRIBUTING.md#container-test), `DOCKER=podman pnpm test:container`, and the [generated polls' cross-checks](../../CONTRIBUTING.md#cross-checks-in-ci), `POLLED_ANSWER_CROSS_CHECK_SEED=1 DOCKER=podman pnpm test:cross-checks -t generated`, with the seed that CI gives a pull request, run on the workstation every time, with whatever else [CONTRIBUTING](../../CONTRIBUTING.md#pull-requests) asks for.
3. **Prepare the release** of each package it changes, and the docker entry when it changes the API, so that nothing waits once the fix is public.
4. **Open its pull request** in this repository once the last hold is confirmed, ready rather than draft. The maintainer merges it as soon as CI passes, then the release and the deployment follow at once, and the advisory is published.

Never merge from the advisory itself. GitHub doesn't enforce the rules on `main` there, so a fix that fails on another platform could reach it.

## Security alerts

Dependabot opens an alert on GitHub, which only the maintainer can see, when a published vulnerability affects a dependency. It raises no pull request for one, so a person decides whether the flaw can be reached through Polled Answer, which is what puts it in [SECURITY's scope](../../SECURITY.md#scope).

The maintainer watches for new alerts through GitHub's emails, and when one is looked at depends on where it is:

- **A high or critical alert in what the API runs** is checked within 7 days, as a report would be.
- **Any other alert** waits for the next release task, of either [kind](#phases).

What happens next depends on whether the flaw can be reached:

- **If it can,** whatever its severity and whichever package has it, its fix follows [Security fixes](#security-fixes) at once. The flaw is public, but that it can be reached through Polled Answer isn't. When there's no update to take, the fix is a change here that stops the flaw being reached.
- **If it can't, and there's an update to take,** the update gets a ticket of its own, ranked above the release task, and the release waits for it.
- **If it can't, and there's no update to take,** the alert is dismissed, with a comment that says why the flaw can't be reached. That's when it has no fix, or a package that needs the dependency doesn't allow the fixed version.

So once a release task has gone through the alerts, one stays open only while a ticket or a security fix covers it.

GitHub dismisses alerts for the [cross-checks](../../CONTRIBUTING.md#cross-checks)' images itself, through a rule in the repository's settings that names their two manifests, [`Cargo.lock`](../../packages/engine/cross-checks/images/concrete-stv/Cargo.lock) and [`requirements.txt`](../../packages/engine/cross-checks/images/pref-voting/requirements.txt). Those containers run only on a developer's computer or CI's runner, with no network and none of its folders, and count only golden datasets and generated polls. CI's runner is thrown away after its job, which has a read-only token and no secrets. The release task looks through what the rule has dismissed since the last one, for anything that doesn't answer, such as a malicious package.

## Issues on GitHub

An outside contributor opens an issue on GitHub, and the maintainer agrees to it there. It gets a Jira ticket only when the maintainer does the work. The maintainer's own work has a Jira ticket and no issue.

## Pull requests as a triage surface

**PRs as a request surface: no.** _(Set to `yes` if external PRs on this repo's code host should be triaged as requests; `/triage` reads this flag.)_
