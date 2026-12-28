# Changelog

Changes to the API, by `info.version`. Before 1.0.0, a breaking change can land in `/v1` and is listed here ([API conventions](../../docs/api-conventions.md#paths-and-versions)).

## Unreleased

- `POST /v1/compare` says of each count with a `result` whether the lot order broke a tie in it, as `lotOrderBrokeTie`. When it's `false`, the count gives the same result under any lot order.
- A scenario may have a `scene`: who's voting and on what, to read before the ballots are counted, since it gives nothing away of what the scenario shows.

## 0.3.0

- `POST /v1/chances`, which says how much a result depended on the lot order. It takes what `POST /v1/tally` does, but for a `lotOrder`, and answers with each option's chance: the share of all possible lot orders under which a count of the ballots elects it, as a fraction such as `1/3`. The chances are exact wherever that takes few enough counts, and come from a sample of lot orders otherwise, which `exact` says.
- `GET /v1/methods` gives each family, ballot type, voting criterion and spec version a `url`, the page or section on GitHub where a person can read about it.

## 0.2.0

- `GET /v1/methods` lists every voting method Polled Answer describes, in order of their identifiers, where the list was always empty. Each has its method family, its ballot type, whether it elects one or several, whether it's proportional, the voting criteria it passes and fails, with their sources, and its spec versions. Each spec version says whether the engine counts it, which parameters a poll sets and which values it fixes.
- `GET /v1/scenarios`, which lists the scenarios, in order of their identifiers: ballots that show a phenomenon of voting methods, such as the spoiler effect, or that are a real election's. `GET /v1/scenarios/{scenarioId}` gives one in full. Each of its ballot sets has a `comparison` to send to `POST /v1/compare` as it is, and says what each voting method elects. An identifier that isn't a scenario's is a `not_found`.
- `POST /v1/tally`, which counts the ballots a request gives it, under the rules it gives, keeping nothing, and answers with the result, its trace in trace schema v1, and the lot order it used, which it draws when the request gives none. A request it can't count is an `invalid_request` whose `details` say where.
- `POST /v1/compare`, which counts the same ballots under each of several rules, with one lot order, and answers with each result. Every voting method must count the same ballot type. A count whose rules one of the ballots breaks has an `error` in place of its `result`, the one `POST /v1/tally` would answer with, and the rest are still answered.
- A request's body is at most 512 KB. In the sandbox, a poll has at most 50 options, each with an identifier of at most 100 characters, and 10,000 ballots, and a comparison has at most 10 sets of rules.
- In a minute, each address may make 120 requests to any route but `/health`, use 10 seconds of counting and be sent 20 MB of answers. Past that, it gets a `rate_limited`, whose `Retry-After` says when to try again.
- A page on any site may call the API from a browser, without credentials.
- `TRUSTED_PROXIES`, a new setting, names the proxies whose `X-Forwarded-For` gives a request's address.
- The repository's `compose.yml` runs the API with Docker, and the [deployment guide](../../docs/deployment.md) says how to use it.
- A request to `/health` is logged only when something goes wrong.
- `unavailable`, a new error code with the status 503 and a `Retry-After`, for a count the API is too busy for, or had to stop. The API goes on answering everything else while it counts, and addresses with counts waiting take turns.
- When it's asked to stop, the API answers a count that's still waiting with an `unavailable`, and closes any connection still open after 10 seconds, where it waited for every request to finish.
- A request's body nests arrays and objects at most 16 deep. One that nests more is an `invalid_request`.
- A connection on which nothing is sent or received for 2 minutes is closed.
- A request that takes more than 30 seconds to arrive is a 408.
- `error.details` holds at most 20 entries, and a route may give one for each mistake it finds, such as every rule a ballot breaks. A value that could be one of several things, such as a `count`'s `min`, fails once where it stands, rather than once for each thing it isn't.
- The log line of a rejected request holds nothing from its body: a schema failure is logged by where in the schema it failed, and an error's `details` aren't logged.
- A JSON body keeps an object's member named `__proto__`, or one named `constructor` holding `prototype`, as it keeps any other, for the route's schema to check, where Fastify's parser refused the body.
- A JSON body that repeats a member name in an object, or holds a string with a lone surrogate, is an `invalid_request` whose `details` point at it, since request bodies are I-JSON (RFC 7493).

## 0.1.0

- `GET /v1/methods`, which is always empty until phase 4 adds the voting methods.
- The common error body, `{ "error": { "code", "message", "details"? } }`.
- The OpenAPI document declares its JSON Schema dialect, 2020-12, in `jsonSchemaDialect`.
- A query parameter a route doesn't list is an `invalid_request`, on every route under `/v1`.
- Every route, parameter, response, property and shared schema in the OpenAPI document has a description.
