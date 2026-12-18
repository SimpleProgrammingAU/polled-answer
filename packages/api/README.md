# @polledanswer/api

Polled Answer's HTTP API, served at `api.polledanswer.com`. Every route follows the [API conventions](../../docs/api-conventions.md). The sandbox counts the ballots a request gives it with [`@polledanswer/engine`](../engine/README.md), and keeps nothing: `POST /v1/tally` counts them under one poll's rules, with the trace that explains the result, and `POST /v1/compare` under each of several, with the results side by side.

- `pnpm start` serves it on `PORT`, or 3000 when that's unset or blank. SIGTERM or SIGINT stops it once requests in flight have finished. A request that arrives meanwhile on a connection that's already open is still answered, and the connection then closes.
- `pnpm gen:openapi` writes [`openapi.json`](openapi.json) from the routes' schemas. Commit the result: the tests fail when it's stale.
- [`CHANGELOG.md`](CHANGELOG.md) lists each version's changes.

## Adding a route

1. Write it as a plugin in a module of its own in `src`, as [`methods.ts`](src/methods.ts) is, with its path given without `/v1`.
2. List it in `routes` in [`app.ts`](src/app.ts), which registers it under `/v1`.
3. Give it a spec that injects through `testApp()`, from [`test-app.ts`](src/test-app.ts), which checks every response against `openapi.json`. Lint rejects a spec that imports `buildApp`, other than `app.spec.ts`.
4. Run `pnpm gen:openapi`, and add the route to [`CHANGELOG.md`](CHANGELOG.md).
