---
status: accepted
---

# A trace or record names its schema's `$id` in its `schema` field

Every trace and record has a top-level `schema` field holding its schema's whole `$id`, as in `"schema": "https://polledanswer.com/schemas/trace/1"`, and each schema pins the field to its own `$id` with `const`. The `$id` is `https://polledanswer.com/schemas/<format>/<n>`, completing ADR 0010's path: `<format>` names what the schema describes, in kebab-case, such as `trace`, and `<n>` is its version, a whole number from 1, numbered as spec versions are. A published version never changes, so a change of any size is a new `<n>`. So a trace or record read on its own names its format and its version, every format names them in the same field, and a verifier picks the schema it bundled by matching the field exactly.

## Considered Options

- **`$schema`**: rejected. JSON Schema reserves it for the dialect a schema is written in, and a validator handed a record that has one can read it as that.
- **A version number, as in `"version": 1`**: rejected. A result names an engine version too, so `version` alone would be ambiguous, and a number doesn't say which format it's a version of, so each format would need a field of its own.
- **Semver for schema versions**: rejected. A published version never changes, so there's never a minor or patch change to number.
