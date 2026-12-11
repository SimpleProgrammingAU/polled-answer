# @polledanswer/schemas

The schemas of the traces and records that verifiers read long after the fact, each a JSON Schema 2020-12 file, with TypeScript types for it. A trace is the step-by-step account of how a count reached its result ([roadmap §3](../../docs/roadmap.md#3-guiding-principles)), and records arrive with the poll log in phase 5.

Each schema version is a JSON file, written by hand, at the path its `$id` gives after `https://polledanswer.com/schemas/`, and its types are at the same path in `src` ([ADR 0015](../../docs/adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)). Every trace and record names its schema's `$id` in its `schema` field ([ADR 0016](../../docs/adr/0016-a-trace-or-record-names-its-schemas-id-in-its-schema-field.md)).

The first schema, trace schema v1, arrives in phase 3 of the [roadmap](../../docs/roadmap.md).

## Rules

- **No runtime dependencies.** The engine and the verifier depend on this package, so it depends on nothing: `pnpm check:dependencies` fails if `package.json` gains `dependencies`, `peerDependencies`, `optionalDependencies` or `bundleDependencies`. Development dependencies are fine.
- **A published schema version never changes.** A change of any size is a new version, with types of its own, beside the old one, which stays, because verifiers keep supporting every version ([versioning](../../docs/versioning.md#schema-versions)).
- **What every schema keeps to.** Each schema is JSON Schema 2020-12, kept to the keywords that ADR 0009 allows. It describes every definition and property, and closes every object with `additionalProperties: false` ([API conventions](../../docs/api-conventions.md#trace-and-record-versions)).
- **No clock, randomness or locale, and runs anywhere,** as the [engine's rules](../engine/README.md#rules) say, since the engine and the verifier run its code.
