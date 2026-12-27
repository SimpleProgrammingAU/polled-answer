# @polledanswer/api

Polled Answer's HTTP API, served at `api.polledanswer.com`. Every route follows the [API conventions](../../docs/api-conventions.md). The sandbox counts the ballots a request gives it with [`@polledanswer/engine`](../engine/README.md), and keeps nothing: `POST /v1/tally` counts them under one poll's rules, with the trace that explains the result, `POST /v1/compare` under each of several, with the results side by side, and `POST /v1/chances` under one, with how much the result depended on the lot order.

- `pnpm start` serves it on `PORT`, or 3000 when that's unset or blank. SIGTERM or SIGINT stops it once requests in flight have finished, except that a count still waiting for a worker is refused with a 503, and that any connection still open after 10 seconds, such as one whose request never finished arriving, is closed. A request that arrives meanwhile on a connection that's already open is still answered, and the connection then closes.
- `pnpm gen:openapi` writes [`openapi.json`](openapi.json) from the routes' schemas. Commit the result: the tests fail when it's stale. The website takes its types from that file, so run `pnpm gen:api-types` from the repository's root after it, and commit those too.
- `GET /v1/methods` serves [`catalogue.json`](catalogue.json), which `pnpm gen:catalogue`, run from the repository's root, writes from [`docs/methods/`](../../docs/methods/README.md#the-catalogue-the-api-serves). Commit the result: `pnpm check:methods` fails when it's stale.
- `GET /v1/scenarios` and `GET /v1/scenarios/{scenarioId}` serve [`scenarios.json`](scenarios.json), which `pnpm gen:scenarios` writes from [`docs/methods/scenarios/`](../../docs/methods/README.md#the-scenarios-the-api-serves) in the same way. It holds the ballots of real elections, which [keep their own terms](../../README.md#licence).
- The sandbox counts in worker threads ([`worker-pool.ts`](src/worker-pool.ts)), so a count never holds up anyone else's request. [`counting.ts`](src/counting.ts) is what they do.
- [`limits.ts`](src/limits.ts) holds every limit on a request ([API conventions](../../docs/api-conventions.md#limits)).
- [`CHANGELOG.md`](CHANGELOG.md) lists each version's changes.

## Settings

Each is an environment variable, read as the API starts. A value it can't use stops it starting. The [deployment guide](../../docs/deployment.md#settings) is for whoever sets them.

| Setting           | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`            | The port to listen on, 3000 by default.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `TRUSTED_PROXIES` | The proxies in front of the API, as IP addresses or CIDR ranges separated by commas, such as `172.18.0.0/16`. None by default, though [`compose.yml`](../../compose.yml) sets its own network's range. The API [limits each address](../../docs/api-conventions.md#limits), and believes only these proxies when they say, in `X-Forwarded-For`, which address a request came from. Without it, everyone who comes through a proxy shares the proxy's limits. A range of every address is refused, since anyone could then name the address they're limited by. Name only proxies that add the address they were asked from to the header, as nginx does with `$proxy_add_x_forwarded_for`. |

## Adding a setting

1. Read it in [`settings.ts`](src/settings.ts), from a module of its own that checks its value, as [`port.ts`](src/port.ts) does.
2. Describe it in [`.env.example`](../../.env.example), pass it to the container in `compose.yml` with the same default, and add it to the table above and the [deployment guide's](../../docs/deployment.md#settings). `deployment-files.spec.ts` fails until all four have it.
3. Add it to [`CHANGELOG.md`](CHANGELOG.md).

## Adding a route

1. Write it as a plugin in a module of its own in `src`, as [`methods.ts`](src/methods.ts) is, with its path given without `/v1`.
2. List it in `routes` in [`app.ts`](src/app.ts), which registers it under `/v1`.
3. Give it a spec that injects through `testApp()`, from [`test-app.ts`](src/test-app.ts), which checks every response against `openapi.json`. Lint rejects a spec that imports `buildApp`, other than `app.spec.ts`.
4. Run `pnpm gen:openapi`, then `pnpm gen:api-types` from the repository's root, and add the route to [`CHANGELOG.md`](CHANGELOG.md).
