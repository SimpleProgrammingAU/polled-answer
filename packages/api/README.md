# @polledanswer/api

Polled Answer's HTTP API, served at `api.polledanswer.com`. Every route follows the [API conventions](../../docs/api-conventions.md).

- `pnpm start` serves it on `PORT`, or 3000 when that's unset or blank. SIGTERM or SIGINT stops it once requests in flight have finished. A request that arrives meanwhile on a connection that's already open is still answered, and the connection then closes.
- `pnpm gen:openapi` writes [`openapi.json`](openapi.json) from the routes' schemas. Commit the result: the tests fail when it's stale.
- [`CHANGELOG.md`](CHANGELOG.md) lists each version's changes.
