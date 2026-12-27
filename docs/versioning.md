# Versioning

How Polled Answer's packages are versioned, released and deprecated. It's for whoever depends on them: programs that call the API, such as `spau-api-polls`, operators who deploy Polled Answer, and anyone who checks a result with the engine or the verifier. [CONTRIBUTING](../CONTRIBUTING.md#package-releases) says how a package release is made, and the [API conventions](api-conventions.md#paths-and-versions) say what counts as a breaking change to the API.

## Packages

Each package has its own version, the `version` in its `package.json`, and follows [semver](https://semver.org):

- **`@polledanswer/api`**, the HTTP API. Its version is also the OpenAPI document's `info.version`.
- **`@polledanswer/engine`**, the tally engine. A result records the engine version that counted it (see [Engine versions](#engine-versions)).
- **`@polledanswer/schemas`**, the schemas of the traces and records that verifiers read. Each schema has versions of its own (see [Schema versions](#schema-versions)).
- **`@polledanswer/verifier`**, which checks a poll's result and integrity evidence.
- **`@polledanswer/design-system`**, the look and the components of the website's pages. Only the website uses it.

The packages are versioned independently ([ADR 0011](adr/0011-packages-versioned-independently-and-tagged.md)): a package release of one leaves the others' versions as they are. Each package's changelog, such as [the API's](../packages/api/CHANGELOG.md), lists the changes in each version.

Two packages stay at 0.0.0 and are never released: the repository's root package, `polled-answer`, which holds the tooling, and `@polledanswer/website`, whose deployment names the commit it was built from.

## Version numbers

A package's API is what its users rely on. For `api`, that's its HTTP contract: its routes, fields and error codes. For `engine` and `verifier`, it's their exports, as [CONTRIBUTING](../CONTRIBUTING.md#doc-comments) lists them. For `schemas`, it's its schema files, at their paths, and the exports of its types. For `design-system`, it's its components and their props, its classes, its tokens and its exports, and how each component looks: a look changed on purpose is a change to its API, and one put back to what its guidelines say is a fix.

**Before 1.0.0, nothing is promised.**

- A package release that changes the package's API, whether or not it breaks it, raises the minor version, as from 0.1.0 to 0.2.0. A fix that changes the API, such as one that accepts less than before, counts as a change to it.
- One that only fixes bugs without changing the API, or leaves the API as it was, raises the patch version, as from 0.2.0 to 0.2.1.
- An export's doc comment says which version added it, as `@since 0.2.0`. That's a record, not a promise to keep it.
- Any poll but a government election ([roadmap §9](roadmap.md#9-out-of-scope)) may run before [1.0.0](#what-100-means), at its organisers' own risk. At `api.polledanswer.com`, polls will share a database server with the maintainer's other applications until they move to one of their own ([roadmap, phase 5](roadmap.md#phase-5-polling-api)).

**From 1.0.0:**

- A breaking change raises the major version. The API serves one under a new path, such as `/v2`, beside the old one.
- An additive change raises the minor version.
- A fix that leaves the API as it was raises the patch version. For `api`, a fix that accepts less than before is a breaking change, as the API conventions say. For `engine`, a fix to how it counts is a patch, and a new engine version.

A package at 0.0.0 has never been released. It becomes 0.1.0 at the first package release that contains its code, unless that's the one that brings it to 1.0.0 with the others.

## What 1.0.0 means

From 1.0.0, anyone in a poll's audience can check the poll for tampering, in a deployment that issues receipts. 1.0.0 comes at the end of the roadmap's [phase 6](roadmap.md#phase-6-integrity-layer), and covers the whole application: the API, the engine, the schemas and the verifier reach it together, and are versioned independently again after that. The design system isn't part of it, since only the website uses it.

It's the second of three milestones:

1. **The first real poll,** at the end of phase 5, while every package is still at 0.x. It runs at its organisers' own risk.
2. **1.0.0,** at the end of phase 6.
3. **An independent security review,** in phase 8, once Polled Answer's use or income justifies the cost. 1.0.0 doesn't wait for it, and there hasn't been one yet.

1.0.0 needs everything in phase 6. With only the data a poll's audience can see, a third party can then confirm that a ballot is in the poll log and that the log was never rewritten, and recompute the result. That includes a Postgres of Polled Answer's own at `api.polledanswer.com`, since receipts there wait for it.

It doesn't promise:

- **The same check without receipts.** A deployment can leave them off. Its polls' checkpoints and anchors still show that a poll log was never rewritten, but not that every ballot got into it, so those polls [trust the operator](threat-model.md#5-trust-points) for that.
- **Anything new about earlier polls.** A poll that ran before phase 6 keeps the guarantees it had. Its audience can still recompute its result from its export, but can't prove that its poll log was never changed.
- **Secrecy from the operator,** who could see how members voted in a secret poll. Encrypted ballots are for [phase 7](roadmap.md#phase-7-verifiable-secret-ballot).
- **Protection from vote-buying.** Until phase 7, a receipt and the published ballots let a voter prove how they voted, and after it, remote voting still can't rule it out ([threat model §6](threat-model.md#6-known-limits)).
- **Fitness for government elections,** which are [out of scope](roadmap.md#9-out-of-scope).

## Package releases

Each roadmap phase ends with a package release of each package whose changelog lists changes since its last one. Phase 6 is the exception: it ends by bringing the four that [1.0.0](#what-100-means) covers to it, whether or not each has changed. In between, a package is released when the maintainer asks for one, such as before deploying.

Each package release gets an annotated git tag named `<package name>@<version>`, such as `@polledanswer/api@0.1.0`, on the commit that released it. The packages aren't published to npm yet, so a tag is how to get a version that was released.

A version that was released is never withdrawn. Its tag is never moved or deleted, what its changelog's section says never changes, and once the packages are published, no version is unpublished. A mistake in a package release is fixed by the next one.

## Deprecation

Before 1.0.0, nothing is deprecated: a route, field or export changes or goes, and the changelog says so. From 1.0.0:

- **The API:** a route being retired answers with `Deprecation` and `Sunset` headers at least 6 months before it stops, as the [API conventions](api-conventions.md#paths-and-versions) say.
- **`engine`, `schemas` and `verifier`:** an export is deprecated in a minor version, as semver requires. Its doc comment's `@deprecated` says what to use instead, and the changelog says it's deprecated. It's removed only in a major version, at least 6 months after the package release that deprecated it. A schema version, and its types, are never removed (see [Schema versions](#schema-versions)).

## Support for old major versions

Before 1.0.0, only the newest version gets fixes. From 1.0.0, the newest major version gets every fix, and:

- **The API:** when a new major version is served under a new path, the old path keeps being served until its sunset, and gets security fixes only.
- **`engine`, `schemas` and `verifier`:** the previous major version gets security fixes for 6 months after the next major version's first package release, and nothing else.

## Engine versions

A result records the engine version that counted it, and anyone in its audience can recompute it, years later included. So:

- What an engine version counts never changes. A fix to how the engine counts is a new engine version, and a recount counts under it.
- An engine version that a result names must stay available, so it's never withdrawn, as [Package releases](#package-releases) says.
- Which corrected engine version a recount uses is decided in phase 5, and how the verifier gets the engine version a result names, in phase 6.

## Schema versions

Every trace and record names the version of its schema, and verifiers read them long after they're written ([API conventions](api-conventions.md#trace-and-record-versions)). So:

- A schema version is published by the first package release of `@polledanswer/schemas` that holds it ([ADR 0015](adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)), once its [release PR](../CONTRIBUTING.md#the-release-pr) merges. Until then, it can still change.
- A published schema version never changes. A change of any size is a new version, numbered on from the last ([ADR 0016](adr/0016-a-trace-or-record-names-its-schemas-id-in-its-schema-field.md)). `pnpm check:schemas`, which `pnpm check` runs, fails when a published version's JSON file is gone, or isn't byte for byte the one that was released. On a branch that left `main` before the release, it fails only when the branch itself changed the file. The doc comments on its types can still be corrected.
- No schema version is ever removed, because verifiers keep supporting every one.
- Adding a schema version is a minor package release of `@polledanswer/schemas`, since it adds to the package's API.

## Other versions

A package's version isn't the only version in Polled Answer. Each of these is versioned separately, and none of them is a package's version:

- **The API's path,** `/v1`. A breaking change from 1.0.0 is served under a new one, such as `/v2` ([API conventions](api-conventions.md#paths-and-versions)).
- **A voting method's spec version,** which a poll's frozen rules name ([roadmap §6](roadmap.md#6-poll-model)). Each voting method's spec versions are numbered 1, 2, 3 and so on, and what a spec version specifies never changes ([ADR 0012](adr/0012-what-a-spec-version-specifies-never-changes.md)). The ballot types and the tie-break framework that spec versions rely on are versioned the same way, and the [voting methods' README](methods/README.md#spec-versions) says what makes a new version.
- **A schema's version,** such as the `1` of `trace/1` in a schema's `$id`, `https://polledanswer.com/schemas/trace/1`, which every trace and record names in its `schema` field ([ADR 0010](adr/0010-schema-ids-name-the-format.md), [ADR 0016](adr/0016-a-trace-or-record-names-its-schemas-id-in-its-schema-field.md)). See [Schema versions](#schema-versions).
