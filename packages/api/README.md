# @polledanswer/api

Polled Answer's HTTP API, served at `api.polledanswer.com`. Every route follows the [API conventions](../../docs/api-conventions.md).

- `pnpm start` serves it on `PORT` (3000 by default).
- `pnpm gen:openapi` writes [`openapi.json`](openapi.json) from the routes' schemas. Commit the result: the tests fail when it's stale.
- [`CHANGELOG.md`](CHANGELOG.md) lists each version's changes.
