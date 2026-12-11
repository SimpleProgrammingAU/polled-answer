---
status: accepted
---

# Trace and record schemas are hand-written JSON, in a package with no dependencies

The schemas that verifiers read long after the fact, a trace's and a record's, live in `@polledanswer/schemas`, a package with no runtime dependencies. Each version is a JSON file written by hand, at a path that mirrors its `$id`, such as `trace/1.json` for `https://polledanswer.com/schemas/trace/1`. Its TypeScript types are written by hand beside it, in the package's `src`, and the package's tests check each against the other. So these schemas aren't built with TypeBox, as ADR 0007 has every schema built. A published version never changes (ADR 0010), so the file is its own source, rather than the output of a builder that an upgrade could change, and a verifier in another language reads it as it stands. The engine, which writes traces, has no runtime dependencies, and the verifier depends only on audited cryptography and the engine. Both can depend on a package that holds only data and types and depends on nothing, and so can the API.

## Considered Options

- **In the engine**: rejected. The API and the verifier can both depend on it already, but it would hold record schemas it never uses, such as a receipt's.
- **Built with TypeBox, with the JSON generated from it**: rejected. The engine can't import TypeBox at run time, a generated file can change when TypeBox does, and lint would want a doc comment on every property of each schema, beside the description the schema already gives it.
- **Types inferred from the JSON, with TypeBox's type-only `XStatic`**: rejected. The schema would have to be an exported TypeScript literal, and lint and TypeDoc would want each of its keys documented.

## Consequences

- The engine may depend at run time on `@polledanswer/schemas` and nothing else, and the verifier's allowlist includes it. `pnpm check:dependencies` checks both, and that the package itself has no runtime dependencies.
- The package keeps the engine's rules on the clock, randomness, the locale and running anywhere.
- Its version is separate from its schemas' versions. Adding a schema version is a minor package release, a published schema file never changes, and no schema version is ever removed, because verifiers keep supporting every one ([versioning](../versioning.md#schema-versions)).
- The types and the JSON can disagree where no test looks. Every test trace is typed with the types and validated against the JSON, which keeps them close.
