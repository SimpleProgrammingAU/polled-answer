---
status: accepted
---

# Schema `$id`s name the project's format, under polledanswer.com/schemas/

A schema that verifiers read long after the fact, a trace's or a record's, has an `$id` under `https://polledanswer.com/schemas/`, such as `https://polledanswer.com/schemas/trace/1`. The `$id` names Polled Answer's format, not a deployment, so a record from a self-hosted deployment (ADR 0005) names the same schema as one from `api.polledanswer.com`. It sits outside `/v1`, because that API version will be retired, while a published schema version never changes. An `$id` is an identifier only: verifiers bundle every schema version they support and never fetch one from its `$id`, so verification never depends on who holds the domain.

## Considered Options

- **`https://api.polledanswer.com/v1/schemas/`**: rejected. The schemas would carry the official deployment's host and an API version due to be retired.
- **A URN**, such as `urn:polledanswer:schema:trace:1`: rejected. Nobody can open it to read the schema, `polledanswer` isn't a registered URN namespace, and OpenAPI tools handle URNs less well.

## Consequences

ADR 0016 completes the path, as `https://polledanswer.com/schemas/<format>/<n>`, and names a record's version in its `schema` field. ADR 0015 says where the schemas live. Serving each schema at its `$id` for people to read can come later, such as by proxying `/schemas/` on polledanswer.com to the API.
