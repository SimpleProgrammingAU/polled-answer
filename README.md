# Polled Answer

[![CI](https://github.com/SimpleProgrammingAU/polled-answer/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SimpleProgrammingAU/polled-answer/actions/workflows/ci.yml?query=branch%3Amain)

A platform for running polls, and for teaching how ballots are cast and counted under different voting methods. It counts ballots under a voting method, and explains the result: which options were excluded or elected, in what order, and why.

Today it's an education API. Send it ballots, and it counts them under one voting method, or several side by side, and keeps nothing. It also describes each voting method, and serves scenarios that show how they differ. The [glossary](GLOSSARY.md) defines the words these docs use, such as poll, option and voting method.

## Where it is

Polled Answer is built in the phases the [roadmap](docs/roadmap.md#5-phases) sets out, and it has finished phase 4 of 8:

- **Live now:** the education API, at `https://api.polledanswer.com`.
- **Next:** a small website that counts the same ballots under different voting methods, side by side (phase 4a), and then organisations run real polls (phase 5). After that, every poll becomes tamper-evident (phase 6), and a secret poll can keep its ballots from the operator, yet let anyone verify the count (phase 7).
- **Nothing is promised before 1.0.0,** which comes at the end of phase 6, when anyone in a poll's audience can check it for tampering, in a deployment that issues receipts ([what 1.0.0 means](docs/versioning.md#what-100-means)). Until then, a route or field may change in any release, and [the API's changelog](packages/api/CHANGELOG.md) says so. Once polls can be run, one that runs before 1.0.0 does so at its organisers' own risk. At `api.polledanswer.com`, polls will share a database server with the maintainer's other applications at first, and 1.0.0 waits until they have one of their own.
- **There's been no independent security review yet,** and 1.0.0 won't wait for one. It comes once Polled Answer's use or income justifies the cost.

## Using the API

The API is at `https://api.polledanswer.com`, under `/v1`. It needs no key, and a page on any site may call it from a browser.

| Route                            | What it does                                                                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/methods`                | Lists the voting methods: each one's method family, ballot type and spec versions, and the voting criteria it passes and fails, with sources, and links to the pages that explain each of these.             |
| `POST /v1/tally`                 | Counts ballots under one voting method's rules, and answers with the result and the trace that explains it.                                                                                                  |
| `POST /v1/compare`               | Counts the same ballots under each of several sets of rules, and answers with each result, side by side.                                                                                                     |
| `POST /v1/chances`               | Counts ballots under one voting method's rules, and answers with each option's chance: the share of all possible lot orders that elect it, which shows how much the result depended on how ties were broken. |
| `GET /v1/scenarios`              | Lists the scenarios: ballots chosen to show a phenomenon, such as the spoiler effect, or taken from a real election.                                                                                         |
| `GET /v1/scenarios/{scenarioId}` | Gives one scenario, with its ballots, ready to send to `POST /v1/compare`.                                                                                                                                   |

The [OpenAPI document](packages/api/openapi.json) describes each route's requests and answers in full. The [API conventions](docs/api-conventions.md) say what every route shares, such as its [errors](docs/api-conventions.md#errors), and the [limits](docs/api-conventions.md#limits) on what a request may hold and how often an address may ask. [The API's changelog](packages/api/CHANGELOG.md) lists what each version changed.

### Listing the voting methods

```sh
curl https://api.polledanswer.com/v1/methods
```

Each voting method in the answer gives its spec versions, and each spec version that the engine counts gives the `parameters` that `rules` takes for it. Each spec version, family, ballot type and voting criterion has a `url`, the page or section that explains it.

### Counting ballots

Nine voters rank three options, `alice`, `bob` and `carol`, and the sandbox counts their ballots by instant-runoff:

```sh
curl https://api.polledanswer.com/v1/tally \
	--header 'Content-Type: application/json' \
	--data '{
		"rules": { "method": "instant-runoff", "specVersion": 1, "parameters": { "marked": { "min": 1, "max": "all" } } },
		"options": ["alice", "bob", "carol"],
		"ballots": [
			["alice"], ["alice"], ["alice"], ["alice"],
			["bob", "carol"], ["bob", "carol"], ["bob", "carol"],
			["carol", "bob"], ["carol", "bob"]
		],
		"lotOrder": ["alice", "bob", "carol"]
	}'
```

`alice` has the most first preferences, but not a majority. So `carol`, with the fewest, is excluded, and its ballots go to their next preference, `bob`, which then has a majority:

```json
{
	"result": { "engineVersion": "0.3.0", "elected": ["bob"] },
	"trace": {
		"schema": "https://polledanswer.com/schemas/trace/1",
		"events": [
			{ "type": "RoundStarted", "round": 1 },
			{
				"type": "TotalsComputed",
				"totals": { "alice": "4", "bob": "3", "carol": "2" },
				"exhaustedBallots": "0"
			},
			{ "type": "OptionExcluded", "option": "carol" },
			{ "type": "RoundStarted", "round": 2 },
			{
				"type": "BallotsTransferred",
				"from": "carol",
				"received": { "alice": "0", "bob": "2" },
				"exhausted": "0"
			},
			{
				"type": "TotalsComputed",
				"totals": { "alice": "4", "bob": "5" },
				"exhaustedBallots": "0"
			},
			{ "type": "OptionElected", "option": "bob" },
			{ "type": "ResultDeclared", "result": { "engineVersion": "0.3.0", "elected": ["bob"] } }
		]
	},
	"lotOrder": ["alice", "bob", "carol"]
}
```

- `result` names the options elected, and the version of the engine that counted them.
- `trace` explains the result, one event at a time, in the trace schema that its `schema` names. Each number is a decimal string ([ADR 0014](docs/adr/0014-a-trace-writes-a-counts-numbers-as-decimal-strings.md)).
- `lotOrder` breaks any tie that the rules leave. Left out, one is drawn at random, and the answer gives it, so the same request with that lot order always gets the same answer.

`POST /v1/compare` takes the same `options` and `ballots`, with a list of rules to count them under, and each scenario's ballot sets are ready to send to it.

### Showing how much a result depended on the lot order

Nine friends choose dinner. Six prefer curry to pizza, seven prefer pizza to sushi, and five prefer sushi to curry, so each option loses to another. Copeland counts only which option wins each comparison, so all three tie, and `POST /v1/chances` says how many of all the possible lot orders elect each:

```sh
curl https://api.polledanswer.com/v1/chances \
	--header 'Content-Type: application/json' \
	--data '{
		"rules": { "method": "copeland", "specVersion": 1, "parameters": { "marked": { "min": "all", "max": "all" }, "equalRankings": false } },
		"options": ["curry", "pizza", "sushi"],
		"ballots": [
			["curry", "pizza", "sushi"], ["curry", "pizza", "sushi"], ["curry", "pizza", "sushi"], ["curry", "pizza", "sushi"],
			["pizza", "sushi", "curry"], ["pizza", "sushi", "curry"], ["pizza", "sushi", "curry"],
			["sushi", "curry", "pizza"], ["sushi", "curry", "pizza"]
		]
	}'
```

```json
{
	"engineVersion": "0.3.0",
	"chances": { "curry": "1/3", "pizza": "1/3", "sushi": "1/3" },
	"exact": true
}
```

- It takes what `POST /v1/tally` does, but for a `lotOrder`.
- An exact chance of `1/1` means that every lot order elects the option, as instant-runoff elects `curry` from the same ballots. A chance says nothing about how the voters might have voted, so it isn't a margin of error.
- When there are too many ties to follow every way they could go, `exact` is `false`, and the chances come from a sample of lot orders, whose size `lotOrders` gives. A chance of `1/1` then means only that none of those went another way.

## Running your own deployment

[Deploying Polled Answer](docs/deployment.md) says how to run the API on your own computer or server, with Docker and Git. It needs nothing but this repository. The website isn't part of a deployment, since [its licence](#licence) doesn't let others run it.

## Packages

- [`engine`](packages/engine): the tally engine
- [`schemas`](packages/schemas): the schemas of the traces and records that verifiers read
- [`verifier`](packages/verifier): checks a poll's result and integrity evidence
- [`api`](packages/api): the HTTP API
- [`design-system`](packages/design-system): the look, the components and the rules that the website's pages are built from
- [`website`](packages/website): the pages at `polledanswer.com`

Each package but the website has its own version, and its own changelog from its first code. [Versioning](docs/versioning.md) says what a version means, and how long an old one is supported.

## Contributing

The code is [on GitHub](https://github.com/SimpleProgrammingAU/polled-answer), and so are its [issues](https://github.com/SimpleProgrammingAU/polled-answer/issues) and [pull requests](https://github.com/SimpleProgrammingAU/polled-answer/pulls). [CONTRIBUTING](CONTRIBUTING.md) says how to set up, how to propose a change, and the conventions that the checks hold code and docs to. To report a vulnerability, follow [SECURITY](SECURITY.md) instead, since issues and pull requests are public. The [ADRs](docs/adr) record the decisions behind the design.

## Licence

[Apache-2.0](LICENSE), apart from the website, its design system and the ballots of real elections. Every file of TypeScript, JavaScript or Svelte starts with its licence's header, which lint enforces and `pnpm lint:fix` adds.

[The website](packages/website) and [its design system](packages/design-system) are source-available, not open source. Anyone may read them, and run them on their own computer to check them or to propose a change. Running them for other people, or using them in something else, needs permission. [Their licence](packages/design-system/LICENSE.md) has the terms, and [ADR 0019](docs/adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md) says why they have one.

The ballots of real elections keep their own terms, which each scenario in [`docs/methods/scenarios/`](docs/methods/README.md#a-scenario) gives with its ballots:

- [`debian-2006.json`](docs/methods/scenarios/debian-2006.json) holds a modified version of the tally sheet of Debian's 2006 leader election. Copyright © 2006-2020 SPI and others. This material may be distributed only subject to the terms and conditions set forth in the [Open Publication License](https://www.debian.org/opl), Draft v1.0 or later.
- [`alaska-2022.json`](docs/methods/scenarios/alaska-2022.json) is made from ballots that FairVote published under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), which asks for nothing.
