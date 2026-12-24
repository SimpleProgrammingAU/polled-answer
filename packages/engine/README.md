# @polledanswer/engine

The tally engine: it counts a poll's ballots under its voting method and explains every step it takes in a trace. It is pure, deterministic and exact, so the same ballots and rules give the same result on any machine ([roadmap §3](../../docs/roadmap.md#3-guiding-principles)).

## Counting

`count` takes a poll's rules (its voting method, spec version and parameters), its options, its ballots and its lot order, and gives its result and the trace that explains it, in [trace schema v1](../schemas/README.md). Whoever calls it draws the lot order from the poll's seed, as the [tie-break framework](../../docs/methods/tie-breaks/1.md#what-the-engine-receives) says. It counts these spec versions, each in a module of its own under `src/methods`, at the same path as its spec, which [`spec-versions.ts`](src/spec-versions.ts) lists for both counting and checking ballots:

| Voting method         | Spec version                                      | Module                                                           |
| --------------------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| Plurality             | [1](../../docs/methods/specs/plurality/1.md)      | [`methods/plurality/1.ts`](src/methods/plurality/1.ts)           |
| Approval              | [1](../../docs/methods/specs/approval/1.md)       | [`methods/approval/1.ts`](src/methods/approval/1.ts)             |
| Score                 | [1](../../docs/methods/specs/score/1.md)          | [`methods/score/1.ts`](src/methods/score/1.ts)                   |
| Instant-runoff        | [1](../../docs/methods/specs/instant-runoff/1.md) | [`methods/instant-runoff/1.ts`](src/methods/instant-runoff/1.ts) |
| Borda count           | [1](../../docs/methods/specs/borda/1.md)          | [`methods/borda/1.ts`](src/methods/borda/1.ts)                   |
| Schulze               | [1](../../docs/methods/specs/schulze/1.md)        | [`methods/schulze/1.ts`](src/methods/schulze/1.ts)               |
| Ranked Pairs          | [1](../../docs/methods/specs/ranked-pairs/1.md)   | [`methods/ranked-pairs/1.ts`](src/methods/ranked-pairs/1.ts)     |
| Copeland              | [1](../../docs/methods/specs/copeland/1.md)       | [`methods/copeland/1.ts`](src/methods/copeland/1.ts)             |
| Australian Senate STV | [1](../../docs/methods/specs/au-stv-senate/1.md)  | [`methods/au-stv-senate/1.ts`](src/methods/au-stv-senate/1.ts)   |

`countedSpecVersions` lists them as a poll's rules name them, each with the ballot type it counts, such as `{ method: 'plurality', specVersion: 1, ballotType: 'single-choice' }`, so that whoever calls `count`, such as the API, can tell what it counts, and which voting methods count the same ballots, without counting. It's made from the same table, so it can't leave one out.

These are every voting method in 1a to 1c of phase 3's build order in the [roadmap](../../docs/roadmap.md#phase-3-tally-engine). Those of 1d, which it specifies later, arrive as their counts are built. Each handles the ballots that mean the same once, as a group.

## Checking ballots

A poll accepts only valid ballots, so a count never meets an invalid one ([ADR 0013](../../docs/adr/0013-every-ballot-is-valid-when-accepted.md)). `checkBallot` checks one ballot against a poll's rules and options, as [ballot types version 1](../../docs/methods/ballot-types/1.md) defines its ballot type, with the poll's parameters and any its spec version fixes, and checks any parameters the spec version adds, for whoever accepts ballots, such as the API from phase 5. It takes any value parsed from JSON as a ballot, and gives every rule the ballot breaks, each with where in the ballot it breaks it, as a JSON Pointer, and a message for a person, or none when the ballot is valid. It checks the value it's given, so a member name repeated in a ballot's JSON, which parsing drops, is the parser's to refuse.

`count` makes the same check of every ballot before it counts, and fails on the first that's invalid, with an `InvalidBallotError` that says which ballot it is and why, rather than counting it or skipping it. It then groups the ballots that mean the same, and hands the groups to the spec version's count as [`ValidBallots`](src/validity.ts), a type that only this check makes. So a spec version's count can't be given a ballot that nothing has checked, and checks none again. A malformed parameter, or one the spec version doesn't take, is a mistake in the poll's rules rather than in a ballot, so both throw an `InvalidInputError` for it.

## Refusals

`count` and `checkBallot` refuse what they can't count with an `InvalidInputError`, a `RangeError` whose `path` says where in their input the mistake is, as a JSON Pointer, and whose message says what it is: a voting method or spec version the engine doesn't count (`/rules/method` or `/rules/specVersion`), a parameter its spec version doesn't take or a value its kind refuses (`/rules/parameters/<id>`), an option that's empty, isn't a string or repeats another (`/options/<index>`), or a lot order that doesn't hold each option once (`/lotOrder`, or the entry at fault). `InvalidBallotError` is one too, at `/ballots/<index>`. So whoever sends a count its input, such as the API, can tell its caller what to fix. Any other error from a count is a bug in the engine, never a mistake in its input.

## Senate ballot papers

A poll counted under Australian Senate STV whose voters mark Senate ballot papers, as the [golden dataset](../../docs/methods/datasets.md#australian-senate-election-2025)'s did, turns each paper's marks into a ranked ballot first, as its spec version's [Senate ballot papers](../../docs/methods/specs/au-stv-senate/1.md#senate-ballot-papers) says. `senateBallotPaperReader` takes the papers' layout, their options below the line and their groups above it, once, and gives a reader that takes each paper's marks, the whole number recorded in each square, a tick or cross recorded as 1. It gives where the paper counts, below the line or above it, and the ballot it gives, or nothing when the paper is informal. It refuses a layout that isn't a Senate ballot paper's, a mark that isn't a safe integer, and more marks on either side of the line than the paper has squares there, with a `RangeError`.

## Rules

These hold for every file in the package, tests included, but the golden tests in `golden/` ([CONTRIBUTING](../../CONTRIBUTING.md#golden-tests)), the script and the page that measure how fast the engine counts, `performance/senate.ts` and `performance/browser/` ([CONTRIBUTING](../../CONTRIBUTING.md#performance-targets)), and the cross-checks, `cross-checks/*.spec.ts` ([CONTRIBUTING](../../CONTRIBUTING.md#cross-checks)). The golden tests use `node:crypto`, to check each of a golden dataset's files against its SHA-256 and to draw the worked examples' lot order, which they then pass to `count`. The script and the page time each count with the clock. The random polls they count, in `performance/lib/`, keep to the rules. The cross-checks draw a run's seed at random, unless it's given one, as CI gives it, and their tooling, in `cross-checks/lib/`, keeps to the rules.

- **No runtime dependencies but the schemas.** `pnpm check:dependencies` fails if `package.json` gains `dependencies`, `peerDependencies`, `optionalDependencies` or `bundleDependencies` other than [`@polledanswer/schemas`](../schemas/README.md), which holds the trace's schema and has no dependencies of its own. It must come from the workspace, with a `workspace:` specifier, never from a registry, where anyone could publish a package of that name ([ADR 0015](../../docs/adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)). So the engine brings in no one else's code. Development dependencies are fine.
- **No clock, randomness or locale.** Lint ([`eslint/determinism.ts`](../../eslint/determinism.ts)) rejects:
    - the clock: `Date`, `performance`, `Temporal.Now` and `node:perf_hooks`;
    - randomness: `Math.random`, `crypto` and `node:crypto`. Random tie-breaks take a lot order, passed in and drawn from a seed committed before the poll opens ([tie-break framework](../../docs/methods/tie-breaks/1.md#what-the-engine-receives));
    - the locale: `Intl`, `localeCompare` and `toLocaleString`, `toLocaleUpperCase` and `toLocaleLowerCase`;
    - `sort()` and `toSorted()` without a comparator.
- **No floating point for vote quantities** ([ADR 0003](../../docs/adr/0003-exact-arithmetic-in-counting.md)). Lint can't detect floating point, so every vote quantity (such as a total, a head-to-head count, a quota or a transfer value) uses the engine's own integer and fraction types, branded so that a plain `number` can't be passed where one is expected. [`Integer`](src/integer.ts) is a `bigint` that only `integer`, `add`, `subtract` and `multiply` make, with `fraction` and `multiplyRoundedDown`, and `integer` refuses a `number` that isn't a safe integer. A function that only compares totals or writes them in a trace, making no new quantity, may take any `bigint`, so that its runnable example can pass one. [`Fraction`](src/fraction.ts), such as a transfer value, is an exact numerator and denominator, each an `Integer`, that only `fraction` makes, always in lowest terms, so that equal fractions are written the same. A voting method rounds only where its official rules say so, as `multiplyRoundedDown` rounds the votes an Australian Senate STV transfer gives.
- **Runs anywhere.** The sources must run unchanged in Node and in a browser. `tsconfig.src.json` checks them with neither Node's types nor the DOM's, and with no built-in newer than ES2024, so that they leave out ES2025's iterator helpers, which browsers still in use lack. Lint doesn't ask for those helpers in the sources ([`eslint.config.js`](../../eslint.config.js)).
