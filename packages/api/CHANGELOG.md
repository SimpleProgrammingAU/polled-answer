# Changelog

Changes to the API, by `info.version`. Before 1.0.0, a breaking change can land in `/v1` and is listed here ([API conventions](../../docs/api-conventions.md#paths-and-versions)).

## Unreleased

- A JSON body keeps a member named `__proto__`, or a `constructor` holding `prototype`, as a member like any other, for the route's schema to check, where Fastify's parser refused the body.

## 0.1.0

- `GET /v1/methods`, which is always empty until phase 4 adds the voting methods.
- The common error body, `{ "error": { "code", "message", "details"? } }`.
- The OpenAPI document declares its JSON Schema dialect, 2020-12, in `jsonSchemaDialect`.
- A query parameter a route doesn't list is an `invalid_request`, on every route under `/v1`.
- Every route, parameter, response, property and shared schema in the OpenAPI document has a description.
