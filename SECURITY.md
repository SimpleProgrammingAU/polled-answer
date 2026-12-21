# Security

Polled Answer counts ballots, and a flaw in how it counts, or in what it accepts, can change a result or stop a count. Reports of one are welcome. This says how to make one, and what happens next.

## Reporting a vulnerability

Email [polledanswer@alias.simpleprogramming.com.au](mailto:polledanswer@alias.simpleprogramming.com.au). Please don't open an issue or a pull request about it, since both are public.

Say:

- what's affected: a package and its version, a commit, or the deployment at `https://api.polledanswer.com`;
- how to reproduce it, such as the request that shows it;
- what someone could do with it;
- whether you'd like to be credited, and by what name.

## What happens next

Polled Answer has one maintainer, so these are promises that can be kept, rather than fast ones:

- **Within 7 days,** a reply, saying whether it's a vulnerability, and what happens next.
- **Within 90 days of your report,** a fix, aimed for. If it will take longer, you'll hear why, and how it's going.
- **Once the fix is released, and deployed to `api.polledanswer.com`,** the vulnerability is disclosed, in the changelog of each package the fix changed. It credits you, unless you'd rather not be named. Please keep it private until then.

## Supported versions

As [versioning](docs/versioning.md#support-for-old-major-versions) says:

- **Before 1.0.0,** where every package is now, only each package's newest release gets fixes, and so does the deployment at `api.polledanswer.com`, which runs the API's newest release.
- **From 1.0.0,** the newest major version gets every fix, and the one before it gets security fixes for a time.

A deployment that someone else runs is theirs to upgrade, as the [deployment guide](docs/deployment.md#upgrading) says.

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
