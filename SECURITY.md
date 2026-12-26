# Security

Polled Answer counts ballots, and a flaw in how it counts, or in what it accepts, can change a result or stop a count. Reports of one are welcome, all the more because there's been no independent security review yet ([versioning](docs/versioning.md#what-100-means)). This says how to make one, and what happens next.

## Reporting a vulnerability

[Report it privately on GitHub](https://github.com/SimpleProgrammingAU/polled-answer/security/advisories/new), where only you and the maintainer can see it. If you don't have a GitHub account, or would rather not use it, email [polledanswer@alias.simpleprogramming.com.au](mailto:polledanswer@alias.simpleprogramming.com.au) instead. Please don't open an issue or a pull request about it, since both are public.

Say:

- what's affected: a package and its version, a commit, or the deployment at `https://api.polledanswer.com`;
- how to reproduce it, such as the request that shows it;
- what someone could do with it;
- whether you'd like to be credited, and by what name.

## What happens next

Polled Answer has one maintainer, so these are promises that can be kept, rather than fast ones:

- **Within 7 days,** a reply, saying whether it's a vulnerability, and what happens next.
- **Within 90 days of your report,** the aim is a fix. If it will take longer, you'll hear why, and how it's going.
- **With the fix,** the vulnerability is disclosed: the fix's pull request and its changelog entry say what it was, and credit you, unless you'd rather not be named. Please keep it private until then, as the maintainer does: the fix is written and reviewed in private, and its pull request is opened only when it's ready to release. It's released as soon as it merges, and a fix to the API is deployed to `api.polledanswer.com` at once.

## Supported versions

As [versioning](docs/versioning.md#support-for-old-major-versions) says:

- **Before 1.0.0,** where every package is now, only the newest release of each package that has been released gets fixes, and so does the deployment at `api.polledanswer.com`, which runs the API's newest release.
- **From 1.0.0,** the newest major version gets every fix, and older ones get security fixes for as long as versioning says.

Another operator's deployment is theirs to upgrade, as the [deployment guide](docs/deployment.md#upgrading) says.

## Scope

In scope:

- the packages in [`packages/`](packages): the engine, the schemas, the verifier and the API;
- the API's limits, which are part of its contract ([ADR 0018](docs/adr/0018-the-sandboxs-limits-are-part-of-the-apis-contract.md)), so a request that costs the server more than they allow is a vulnerability;
- what a deployment is built and run with: the [`Dockerfile`](Dockerfile) and [`compose.yml`](compose.yml).

Out of scope:

- a flaw in a dependency that can't be reached through Polled Answer, which is for that dependency's own project. One that can be reached is in scope;
- the [known limits](docs/threat-model.md#6-known-limits) in the threat model, such as many addresses asking the sandbox to count at once.

## Testing

Test against a deployment of your own, which the [deployment guide](docs/deployment.md) sets up, rather than `api.polledanswer.com`, and never in a way that could harm it. A test there that could slow it down or stop it, or that goes past its limits, harms everyone who uses it.

The [threat model](docs/threat-model.md) says what Polled Answer defends against, and which phase of the [roadmap](docs/roadmap.md) does so.
