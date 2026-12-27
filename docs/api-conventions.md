# API conventions

How Polled Answer's HTTP API is shaped. Every route follows these, and `packages/api` has the code that applies them. Terms are as in [`GLOSSARY.md`](../GLOSSARY.md).

## Paths and versions

- Resources live under `/v1`, such as `GET /v1/methods`. Operational endpoints sit outside it: `GET /health` answers while the API is up, for Docker and monitoring, and isn't part of the API's contract.
- The API's version is the OpenAPI document's `info.version`, which is `packages/api/package.json`'s `version`. It follows semver, starting at `0.1.0`.
- **Before 1.0.0, nothing is promised.** A breaking change may land in `/v1`, and is recorded in [`packages/api/CHANGELOG.md`](../packages/api/CHANGELOG.md). [Versioning](versioning.md#what-100-means) says what 1.0.0 means, and what it waits for.
- **From 1.0.0:**
    - Additive changes stay in `/v1` and raise the minor version. They are new routes, new optional request fields, new response fields and new error codes.
    - A breaking change raises the major version and is served under `/v2`, alongside `/v1`. Breaking changes include removing or renaming a route, field or code, changing a field's type or meaning, and accepting less than before.
    - A route being retired answers with a `Deprecation` header ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)) and a `Sunset` header ([RFC 8594](https://www.rfc-editor.org/rfc/rfc8594)) at least **6 months** before it stops, and the changelog says so.
- Clients ignore response fields they don't know, and treat an error code they don't know by its HTTP status or, inside a 200, as a failure of the one thing it's given for ([Errors](#errors)).
- [Versioning](versioning.md) says when a package release happens, what a patch version means, and how long an old major version is supported.

## Resources and fields

- Paths use plural nouns in kebab-case, such as `/v1/polls/{pollId}/ballots`. An action that isn't simply creating, reading, updating or deleting a resource is a `POST` that creates a record of it, such as `POST /v1/polls/{pollId}/amendments`.
- A route that only works something out, and keeps nothing, is a `POST` named for what it works out, such as the sandbox's `POST /v1/tally`, which counts the ballots it's given, `POST /v1/compare`, which counts them under each of several rules, and `POST /v1/chances`, which works out how much their result depended on the lot order. It creates nothing, so it answers 200, not 201.
- JSON fields are camelCase.
- IDs are opaque strings. Clients never parse them.
- A `url` is for a person to open, such as the page that explains a voting method's family, or a source. Where one leads can change in any release, and that isn't a breaking change. So clients take it from the answer, and never build one, parse one or use one as an identifier.
- Times are [RFC 3339](https://www.rfc-editor.org/rfc/rfc3339) strings in UTC, such as `2026-10-17T00:58:13Z`.
- Numbers are integers within JavaScript's safe range. Anything else, such as a fraction or a larger count, is a string in the format its schema gives, so no number is ever a float ([ADR 0003](adr/0003-exact-arithmetic-in-counting.md), [ADR 0006](adr/0006-canonical-json-records.md)).
- `null` means a value is known to be empty, such as `nextCursor` on the last page. A field that doesn't apply is left out.
- A request's body is I-JSON ([RFC 7493](https://www.rfc-editor.org/rfc/rfc7493)). One that repeats a member name in an object, or holds a string with a lone surrogate, is an `invalid_request` whose `details` point at it. An object's member may have any other name, `__proto__` and `constructor` included, since an option's identifier can be either ([ADR 0017](adr/0017-the-api-takes-any-option-identifier-in-i-json-bodies.md)).
- Requests are validated strictly, by these rules. An app that breaks one never becomes ready, so it never starts.
    - Every object in a request's body, query string and path parameters, a map included, sets `additionalProperties: false`. So a field the schema doesn't list is rejected rather than ignored, and a misspelt field fails loudly. Headers are the exception, because clients and proxies add their own.
    - A request object is one flat object, so `allOf` (`Type.Intersect`) isn't allowed. Compose one with `Type.Interface([Base], { ... }, { additionalProperties: false })`, because TypeBox's `Partial`, `Pick`, `Omit` and `Evaluate` drop `additionalProperties`.
    - Nothing in a request accepts any value, as `Type.Unknown` and `Type.Any` do, and an array says what its `items` are.
    - A header schema is written in full, never as a `$ref`, because its header names are lowercased before it's checked.
- The API's own routes, under `/v1`, have two more rules. Others, such as `/health`, keep Fastify's defaults.
    - A route that declares no query string accepts none.
    - A `POST`, `PUT` or `PATCH` route declares its body. One that takes nothing declares a closed `{}`, so its clients send `{}`.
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
- `details` appears only on `invalid_request`, and says where the request is wrong. `path` is a JSON Pointer into the request, starting with the part that's wrong (`body`, `querystring`, `params` or `headers`).
    - Validation stops at the first failure, so a request that fails its schema has one entry. Where a schema lets a value be one of several things, such as a number or `"all"`, the value fails once, where it stands, rather than once for each thing it isn't.
    - A route that checks more than its schema can give an entry for each mistake it finds, such as every rule a ballot breaks.
    - `details` holds at most 20 entries, so that a small request can't get a very large answer.
- A route that answers for several things at once, such as each count of `POST /v1/compare`, can fail for one and not the rest. It then answers 200, and gives that one an `error` in place of its result: the same `error` object, with paths into the same request, that a route answering for it alone would send. It's still a 200 when every one of them failed, so a client takes an `error` there as a failure whatever its code, including one it doesn't know. A mistake in the request itself, such as a parameter that a spec version doesn't take, still fails the whole request.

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
| 503    | `unavailable`            | The API is too busy to count, had to stop a count, or is stopping itself. `Retry-After` says when to try again                                                   |

When Node, Fastify or a Fastify plugin rejects a request before a route handles it, the status is theirs, and the code is the one the table gives that status, such as `unauthenticated` for a plugin's 401. A status the table doesn't list is an `invalid_request`, such as 408 for a request that took too long to arrive, 413 for a body or chunk extensions that are too large, 414 for a path parameter that's too long, 415 for a body in a format the API can't parse, or 431 for headers that are too large. So is a 422, because `idempotency_key_reused` is only for a reused key.

[`packages/api/src/errors.ts`](../packages/api/src/errors.ts) answers every error the API sends, whichever way it reaches the client: thrown while a route handles a request, rejected by Fastify before routing, a route that doesn't exist, or a request too malformed to parse. Each takes its status, or its code when the status is Node's, Fastify's or a plugin's, from the table above. It logs each one: as an error when it's answered with a 5xx status, and as info otherwise. The exception is an `unavailable` that only means the API is busy or stopping, which is info, so that a flood of requests doesn't fill the log with errors. One for a count that was stopped is still an error, since it means that one of the [limits](#limits) is wrong. A rejection's log line holds nothing from the request's body, which can hold ballots. A request that fails its schema is logged by where in the schema it failed, such as `body#/properties/ballots/type`, or `body Ballot/type` when that's in a shared schema, never by where in the request, which can be an option's identifier. An `ApiError` is logged by its message, which quotes nothing from the request, without its `details`. An `error` inside a 200 isn't logged, since the request was answered. Anything logged as an error is logged in full, since only a bug, or a limit that's wrong, gets there, and fixing it needs the detail. Its spec tests each way against a bare Fastify. Node answers a few requests itself before the API sees them, such as one with no `Host` header (400) or an `Expect` header it doesn't know (417), with an empty body and no log line.

## Limits

Every request has limits, so that none can cost the server more than a known amount ([ADR 0018](adr/0018-the-sandboxs-limits-are-part-of-the-apis-contract.md)). They're the same in every deployment, and [`packages/api/src/limits.ts`](../packages/api/src/limits.ts) sets them.

| What a request holds                                                                    | At most |
| --------------------------------------------------------------------------------------- | ------- |
| Its body, on any route                                                                  | 512 KB  |
| Arrays and objects, each inside the last, in its body                                   | 16 deep |
| Options, in the sandbox, and entries in a lot order, a ballot or a group ranked equally | 50      |
| Characters in an option's identifier, in the sandbox, each a Unicode code point         | 100     |
| Ballots, in the sandbox                                                                 | 10,000  |
| Sets of rules, in `POST /v1/compare`                                                    | 10      |

- A body that's too large is a 413, and anything else over a limit is an `invalid_request` that says where. The OpenAPI document gives each limit in its schemas, but the body's size, which the routes' descriptions give, and its nesting.
- From 1.0.0, raising a limit is an additive change, and lowering one is a breaking change.
- `POST /v1/chances` counts under 1,000 lot orders for a poll of up to 20 options and 1,000 ballots, and 100 for a larger one, when it can't work the chances out exactly. It can, unless some count turns on the order of so many options that they have more orders than that. Six options have 720 orders, and seven have 5,040, so a small poll of up to six options always gets exact chances. Its slowest request takes a few seconds, as the slowest comparison does, however many ways its ties could go.
    - A count can turn on an order that changes nothing, such as the order of equally strong defeats that all lie below an option that beats every other. So a poll that every lot order decides the same way can still get its chances from the sample.
    - An answer from the sample uses far more of an address's counting time than a count does. For 20 options and 30 ballots, it takes about 0.3 seconds on a development workstation, so an address gets about 30 of them a minute. The numbers can change in any release, since the answer gives how many it tried.
- A request has 30 seconds to arrive, headers and body, or it's a 408, within 5 seconds of running out of time. A connection on which nothing is sent or received for 2 minutes is closed, so that nobody can make the API hold answers they never read.
- Bodies are read one at a time, and addresses with bodies waiting take turns, since nothing else can run while one is read. So many large bodies at once don't hold up a request with a small one, or with none, such as `/health`.
- The sandbox counts in two worker threads, so that the API goes on answering everyone else, and 60 more counts can wait, which leaves room for a whole class to ask at the same moment. While both workers are busy, addresses take turns, so that one that asks for many counts doesn't hold up the rest. Once the queue is full, a count is an `unavailable`, unless its address has fewer waiting than another: then the address with the most loses the last it asked for instead. A count stopped after 10 seconds, or for needing more than 256 MB, is an `unavailable` too.
- In a minute, each address may make 120 requests, use 10 seconds of counting and be sent 20 MB of answers. Past any of them, its requests are a `rate_limited`, before their bodies are read, until the minute that began with its first request ends, which `Retry-After` gives in seconds.
    - Every request counts, whatever it's answered with, and one for a route that doesn't exist. What isn't limited is `/health`, an `OPTIONS` request, with which a browser asks whether it may call the API, and a request whose URL is malformed. None of them has its body read.
    - Counting is charged as the time it took in its worker. A count and its answer are charged once they're done, and so is the time of one that's stopped. So an address can go over its budget by what the counts it already has running cost.
    - An address is an IPv4 address, or the /64 that an IPv6 address is in. It's not the caller, whom the API knows by their key or sign-in: a whole class can share one address.
    - Behind a proxy, every request comes from the proxy's address, so `TRUSTED_PROXIES` names the proxies whose `X-Forwarded-For` the API believes. A port after an address there is ignored, and a request whose proxy gives something other than an address is charged to the proxy ([`packages/api/README.md`](../packages/api/README.md#settings)).
- A count that's waiting is dropped when its connection closes. When the API stops, running counts finish and waiting ones are an `unavailable`.

## Calling from a browser

A page on any site may call the API from a browser, and read its answers, errors and `Retry-After` included. Each has `Access-Control-Allow-Origin: *`, so a browser sends no cookies or other credentials with such a request. The exception is the answer to a request that the API couldn't read, such as one that took too long to arrive, which a page sees only as a failed request. These routes know no caller and keep nothing, so another site could learn or change nothing through a visitor's browser, and what it asks for counts against the visitor's address. The polls of phase 5 will have callers to protect, and decide this again for themselves.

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
- Schemas are JSON Schema 2020-12, and the document says so in `jsonSchemaDialect` ([ADR 0009](adr/0009-json-schema-2020-12.md)). Fastify validates requests against them with Ajv's 2020-12 build. It serialises responses with them using fast-json-stringify, which only understands draft-07, so a response can't carry a field its schema doesn't list.
- So schemas keep to the keywords both dialects agree on, and an app whose schemas don't never starts:
    - no tuples, so use an object;
    - nothing beside a `$ref`, not even a `description`;
    - `$id`, `$schema` and `$defs` only at the root of a shared schema;
    - a `$ref` is a JSON Pointer fragment within its schema, such as `#/$defs/Event`, or a shared schema's whole `$id`, alone or with such a fragment, such as `https://polledanswer.com/schemas/trace/1#/$defs/Result`. The OpenAPI document and the response serialiser resolve no other kind, such as one relative to a URL `$id`.
- Response schemas leave their objects open, without `additionalProperties: false`, so a client that checks responses against an older document still accepts a field added later. Trace and record schemas are the exception (see [Trace and record versions](#trace-and-record-versions)). `error.code` is an open string that lists today's codes as examples, for the same reason.
- Every route's responses include `ErrorBody` for 4XX and 5XX. [`packages/api/src/errors.ts`](../packages/api/src/errors.ts) adds them to each route, so no route can leave them out.
- Schemas shared between routes, such as `ErrorBody` and the sandbox's `Rules`, have an `$id`. Each appears under the document's `components.schemas`, named after its `$id`:
    - A plain `$id`, such as `ErrorBody`, is the name as it is.
    - A URL `$id` is named by its path after `https://polledanswer.com/schemas/`, with `/` as `.`, so `https://polledanswer.com/schemas/trace/1` is `trace.1`.
    - Each of a shared schema's `$defs` becomes a component too, such as `trace.1-Event`.

    A name OpenAPI doesn't allow, or two schemas that would share one, stops the app starting.

- `@fastify/swagger` generates the OpenAPI 3.1 document from the same schemas. `pnpm --filter @polledanswer/api gen:openapi` writes it to [`packages/api/openapi.json`](../packages/api/openapi.json), which is committed. `pnpm gen:api-types` then writes [`packages/website/api-types.ts`](../packages/website/api-types.ts) from that, which is how the website knows what the API takes and answers.
- Everything the document shows is described, and an app with a gap never starts:
    - Each route has a `summary` and a `description`, unless `hide: true` leaves it out of the document.
    - Each response has a description: in its schema, or in a `{ description, content }` wrapper around it, as the error responses have. A response that's a `$ref` takes the description of the schema it names.
    - A route whose path has parameters, such as `/v1/polls/:id`, declares `params`. Without it, `@fastify/swagger` makes up the parameters, undescribed.
    - Each property has a `description`, or is a `$ref` to a schema that has one. The properties of the query string, path and headers become the operation's parameters, with their descriptions. A request body needs none of its own, since the route's description covers it. An array's items and a map's values need none either, because the property holding them has one. Nor do the subschemas of `if`, `not` and the other keywords that test a value rather than say what it is.
    - Each shared schema, and each of its `$defs`, has a `description`, for its component.

    A description is text that isn't blank. The app checks that each is there, and review checks what it says.

- The contract tests in `packages/api/src/app.spec.ts`:
    - fail when the committed document is stale;
    - check that it's valid OpenAPI 3.1, that it describes everything it shows, and that it leaves responses open.
- Each route's spec injects through `testApp()`, from [`packages/api/src/test-app.ts`](../packages/api/src/test-app.ts), which checks every real response against the committed document, by its path, method and status. Errors are checked too, and one from a route the document doesn't have is checked against `ErrorBody`. A success the document doesn't show fails, so a new route's spec fails until `gen:openapi` has run.

    Lint ([`eslint/api-specs.ts`](../eslint/api-specs.ts)) rejects a spec that imports `buildApp`, or that imports anything dynamically, which lint couldn't see. The exception is `app.spec.ts`, which tests `buildApp` itself: the document, `/health`, which is outside the contract, and the modules `buildApp` installs. Lint doesn't stop a spec injecting into a bare Fastify it builds, as a module's spec does to test the module apart from `buildApp`, so a route's spec that adds its route to one goes unchecked.

[`packages/api/src/schema-rules.ts`](../packages/api/src/schema-rules.ts) applies the rules in this section and those for requests in [Resources and fields](#resources-and-fields), and validates requests. It checks a route's schemas as Fastify compiles them, the route itself as it's added, and the shared schemas of the app and every plugin once the app has loaded, including those no route uses. Whichever check finds a rule broken, the app's `ready`, which `listen` calls, fails, naming the rule and what broke it. Its spec tests each rule against a bare Fastify.

## Trace and record versions

Traces explain a tally (phase 3). Records are everything Polled Answer hashes or signs ([ADR 0006](adr/0006-canonical-json-records.md)), from the poll log's entries in phase 5 to receipts and checkpoints in phase 6.

- Every trace and record names the version of its schema.
- A published version never changes. A change makes a new version.
- Verifiers keep supporting every published version, because a poll's records are verified long after it closes, and changing a format would break verification of every log already published ([ADR 0006](adr/0006-canonical-json-records.md)).
- Each trace and record schema has an `$id` under `https://polledanswer.com/schemas/`, such as `https://polledanswer.com/schemas/trace/1`, and declares `"$schema": "https://json-schema.org/draft/2020-12/schema"` ([ADR 0010](adr/0010-schema-ids-name-the-format.md)). Other shared schemas have plain `$id`s.
    - The `$id` names the format, not a deployment.
    - It's an identifier only: verifiers bundle every version they support, and never fetch one from its `$id`.
- Each `$id` is `https://polledanswer.com/schemas/<format>/<n>`, where `<format>` names what the schema describes, in kebab-case, and `<n>` is its version, a whole number from 1. Every trace and record names its schema's whole `$id` in a top-level `schema` field ([ADR 0016](adr/0016-a-trace-or-record-names-its-schemas-id-in-its-schema-field.md)).
- The schemas live in `@polledanswer/schemas`, as JSON files written by hand ([ADR 0015](adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)).
- Their objects are closed, with `additionalProperties: false`, unlike response schemas: a published version never gains a field, so a field it doesn't list is a mistake, which a verifier rejects.
