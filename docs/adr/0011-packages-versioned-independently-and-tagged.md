---
status: accepted
---

# Packages are versioned independently, and each package release is tagged

`api`, `engine` and `verifier` each have their own version, and a package release of one leaves the others' versions as they are. Each package release gets an annotated git tag named `<package name>@<version>`, such as `@polledanswer/engine@0.1.0`, on the commit that released it. A version that was released is never withdrawn: its tag is never moved or deleted, and once the packages are published, no version is unpublished. A result records the engine version that counted it, and anyone in its audience must be able to recompute it, years later included. So an engine version must name exactly the code that counted, and a new one must mean the code changed.

## Considered Options

- **One version for all three packages**: rejected. An API-only change would make a new engine version that counts exactly as the one before. Two results' engine versions would then differ when their counting doesn't, and a bug published against an engine version would seem to cover versions that never had it.
- **No tags**, finding a version's code from the commit that bumped it: rejected. A recount and a verifier need exactly the code of the engine version a result names, and outside the repository's history nothing would name it.
- **Tags named after the directory**, such as `api@0.1.0` or `api-v0.1.0`: rejected. The package's full name is also what `npm install` takes, so a tag named after it names its package the same way everywhere.

## Consequences

- Production runs the tag of an API release, never `main`, so what it serves is what its `info.version` describes. The plan was first to deploy from `main` and close that gap in phase 5. KAN-523, the first deployment, closed it.
- The commit an API release tags can still hold engine code newer than the engine's last release, and from phase 5 a result records the engine version that counted it. So an engine that has changed since its last release is released with the API, or before it.
- 1.0.0 is the one version that `api`, `engine`, `schemas` and `verifier` reach together, since it says something of the whole application ([versioning](../versioning.md#what-100-means)). So the engine's 1.0.0 may hold the same code as the version before it. If it does, its changelog says that the two count exactly alike. After 1.0.0, a new engine version means again that the code changed.
- Which corrected engine version a recount uses is decided in phase 5, and how the verifier gets the engine version a result names, in phase 6.
