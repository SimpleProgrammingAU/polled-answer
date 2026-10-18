# API conventions

How Polled Answer's HTTP API is shaped. Every route follows these, and `packages/api` has the code that applies them. Terms are as in [`GLOSSARY.md`](../GLOSSARY.md).

## Paths and versions

- Resources live under `/v1`, such as `GET /v1/methods`. Operational endpoints sit outside it: `GET /health` answers while the API is up, for Docker and monitoring, and isn't part of the API's contract.
- The API's version is the OpenAPI document's `info.version`, which is `packages/api/package.json`'s `version`. It follows semver, starting at `0.1.0`.
- **Before 1.0.0, nothing is promised.** A breaking change may land in `/v1`, and is recorded in [`packages/api/CHANGELOG.md`](../packages/api/CHANGELOG.md). 1.0.0 is cut at the end of phase 5, once real polls and `spau-api-polls` depend on the API.
- **From 1.0.0:**
    - Additive changes stay in `/v1` and raise the minor version. They are new routes, new optional request fields, new response fields and new error codes.
    - A breaking change raises the major version and is served under `/v2`, alongside `/v1`. Breaking changes include removing or renaming a route, field or code, changing a field's type or meaning, and accepting less than before.
    - A route being retired answers with a `Deprecation` header ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)) and a `Sunset` header ([RFC 8594](https://www.rfc-editor.org/rfc/rfc8594)) at least **6 months** before it stops, and the changelog says so.
- Clients ignore response fields they don't know, and treat an error code they don't know by its HTTP status.

## Resources and fields

- Paths use plural nouns in kebab-case, such as `/v1/polls/{pollId}/ballots`. An action that isn't simply creating, reading, updating or deleting a resource is a `POST` that creates a record of it, such as `POST /v1/polls/{pollId}/amendments`.
- JSON fields are camelCase.
- IDs are opaque strings. Clients never parse them.
- Times are [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339) strings in UTC, such as `2026-10-17T00:58:13Z`.
- Numbers are integers within JavaScript's safe range. Anything else, such as a fraction or a larger count, is a string in the format its schema gives, so no number is ever a float ([ADR 0003](adr/0003-exact-arithmetic-in-counting.md), [ADR 0006](adr/0006-canonical-json-records.md)).
- `null` means a value is known to be empty, such as `nextCursor` on the last page. A field that doesn't apply is left out.
- Requests are validated strictly. Every object in a request's body, query string and path parameters sets `additionalProperties: false`, so a field the schema doesn't list is rejected rather than ignored, and a misspelt field fails loudly. Headers are the exception, because clients and proxies add their own.
- A body's values are never converted: `"5"` is not an integer, and `null` is not `0` or `""`. The query string, path parameters and headers arrive as text, so their values are converted to the types their schemas give.
- Header names are case-insensitive. A schema names a header as its standard does, such as `Idempotency-Key`, and a `details` path names it in lowercase, such as `/headers/idempotency-key`.

## Errors

Every error has the same body, which matches SPAU's APIs so `spau-api-polls` can pass errors straight through:

```json
{
	"error": {
		"code": "invalid_request",
		"message": "The request does not match its schema.",
		"details": [{ "path": "/querystring/limit", "message": "must be >= 1" }]
	}
}
```

- `code` is stable and machine-readable, in snake_case. Clients branch on it, never on `message`.
- `message` is for a person to read, and is free to change. It never reveals internals.
- `details` appears only on `invalid_request`, and says where the request failed its schema. `path` is a JSON Pointer into the request, starting with the part that failed (`body`, `querystring`, `params` or `headers`). Validation stops at the first failure, so for now `details` has one entry; it's a list so that a later version can report more.

| Status | Code                     | When                                                                                                                                                             |
| ------ | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `invalid_request`        | The request doesn't match its schema, or names something that can't exist, such as an unknown cursor                                                             |
| 401    | `unauthenticated`        | The caller isn't signed in, or its key isn't valid                                                                                                               |
| 403    | `forbidden`              | The caller may not do this                                                                                                                                       |
| 404    | `not_found`              | No such route or resource, or one the caller may not know exists                                                                                                 |
| 409    | `conflict`               | The request conflicts with the resource's state, such as casting a ballot in a poll that isn't Open, or reusing an idempotency key that is still being processed |
| 422    | `idempotency_key_reused` | An idempotency key was reused with a different request                                                                                                           |
| 429    | `rate_limited`           | Too many requests. `Retry-After` says when to try again                                                                                                          |
| 500    | `internal`               | Anything unexpected. It's logged in full, and the message is generic                                                                                             |

When Node, Fastify or a Fastify plugin rejects a request before a route handles it, the status is theirs, and the code is the one the table gives that status, such as `unauthenticated` for a plugin's 401. A status the table doesn't list is an `invalid_request`, such as 408 for a request that took too long to arrive, 413 for a body or chunk extensions that are too large, 414 for a path parameter that's too long, 415 for a body in a format the API can't parse, or 431 for headers that are too large. So is a 422, because `idempotency_key_reused` is only for a reused key.

## Pagination

- A list answers with `{ "items": [...], "nextCursor": "..." }`.
- `?limit=` sets the page size: from 1 to 100, and 50 by default.
- `?cursor=` takes the previous page's `nextCursor` to fetch the next page. `nextCursor` is `null` on the last page, and an unknown cursor is an `invalid_request`.
- Cursors, not offsets, because lists such as a poll's ballots grow while they're being read, and a cursor never skips or repeats an item. Cursors are opaque: clients never build one.
- Each list documents its order, which never changes between pages.

## Idempotency keys

Writes that could do harm if repeated, such as casting a ballot, take an `Idempotency-Key` header, following the IETF draft [_The Idempotency-Key HTTP Header Field_](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/). Each such route's schema says whether the key is required.

- The key is a unique string the client makes, such as a UUID, of at most 255 characters. Keys are scoped to the caller.
- The same key with the same request (method, path and body) replays the stored response, with the same status and body, and nothing happens twice.
- The same key with a different request is a 422 `idempotency_key_reused`.
- The same key while its first request is still being processed is a 409 `conflict`.
- Keys are kept for **24 hours**.

## Schemas and the OpenAPI document

- Each route's request and response schemas are written once, as JSON Schema built with TypeBox ([ADR 0007](adr/0007-json-schema-as-source-of-truth.md)).
- Fastify validates requests against them and serialises responses with them, so a response can't carry a field its schema doesn't list.
- Response schemas leave their objects open, without `additionalProperties: false`, so a client that checks responses against an older document still accepts a field added later. `error.code` is an open string that lists today's codes as examples, for the same reason.
- Every route's responses include `ErrorBody` for 4XX and 5XX. The app adds them to each route, so no route can leave them out.
- Schemas shared between routes, such as `ErrorBody`, have an `$id` and appear under the document's `components.schemas`.
- `@fastify/swagger` generates the OpenAPI 3.1 document from the same schemas. `pnpm --filter @polledanswer/api gen:openapi` writes it to [`packages/api/openapi.json`](../packages/api/openapi.json), which is committed.
- The contract tests in `packages/api/src/app.spec.ts` fail when the committed document is stale, and check real responses against it.

## Trace and record versions

Traces explain a tally (phase 3), and records are what the poll log holds (phase 6).

- Every trace and record names the version of its schema.
- A published version never changes. A change makes a new version.
- Verifiers keep supporting every published version, because a poll's records are verified long after it closes, and changing a format would break verification of every log already published ([ADR 0006](adr/0006-canonical-json-records.md)).
- The field that names the version, and the schemas' `$id` URLs, are decided with the first trace schema in phase 3 and the first record in phase 6.
