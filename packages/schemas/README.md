# @polledanswer/schemas

The schemas of the traces and records that verifiers read long after the fact, each a JSON Schema 2020-12 file, with TypeScript types for it. A trace is the step-by-step account of how a count reached its result ([roadmap §3](../../docs/roadmap.md#3-guiding-principles)), and records arrive with the poll log in phase 5.

Each schema version is a JSON file, written by hand, at the path its `$id` gives after `https://polledanswer.com/schemas/`, and its types are at the same path in `src` ([ADR 0015](../../docs/adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)). Every trace and record names its schema's `$id` in its `schema` field ([ADR 0016](../../docs/adr/0016-a-trace-or-record-names-its-schemas-id-in-its-schema-field.md)).

| Schema          | `$id`                                      | JSON Schema                    | Types                              |
| --------------- | ------------------------------------------ | ------------------------------ | ---------------------------------- |
| Trace schema v1 | `https://polledanswer.com/schemas/trace/1` | [`trace/1.json`](trace/1.json) | [`src/trace/1.ts`](src/trace/1.ts) |

A schema's descriptions say what each field holds, and when a count writes each event. Import a schema, or its types, by the path its `$id` gives:

```ts
import type { Trace } from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
```

A schema version is published by the first package release that holds it. Until then, it can still change.

## Rules

- **No runtime dependencies.** The engine and the verifier may depend on this package, so it depends on nothing: `pnpm check:dependencies` fails if `package.json` gains `dependencies`, `peerDependencies`, `optionalDependencies` or `bundleDependencies`. Development dependencies are fine.
- **A published schema version never changes.** A change of any size is a new version, with types of its own, beside the old one, which stays, because verifiers keep supporting every version ([versioning](../../docs/versioning.md#schema-versions)). `pnpm check:schemas` fails if a published version's JSON file changes by a byte, or goes.
- **What every schema keeps to.** Each schema is JSON Schema 2020-12, kept to the keywords that ADR 0009 allows. It describes every definition, and every property that isn't a `$ref` to one, and closes every object with `additionalProperties: false` ([API conventions](../../docs/api-conventions.md#trace-and-record-versions)).
- **No clock, randomness or locale, and runs anywhere,** as the [engine's rules](../engine/README.md#rules) say, since the engine and the verifier run its code.
