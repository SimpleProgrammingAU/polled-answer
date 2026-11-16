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

- The server deploys from `main`, which can hold engine code newer than the engine's last package release. That's harmless until phase 5, when results start to record the engine version. Phase 5 must make sure the deployed engine is always a version that was released, such as by releasing the engine before any deployment that changes it.
- The API has the same gap from 1.0.0: a deployment from `main` can serve a contract that its `info.version` doesn't describe. Phase 5 must close it too, before the API's 1.0.0.
- Which corrected engine version a recount uses is decided in phase 5, and how the verifier gets the engine version a result names, in phase 6.
