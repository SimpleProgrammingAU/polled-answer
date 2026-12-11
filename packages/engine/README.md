# @polledanswer/engine

The tally engine: it counts a poll's ballots under its voting method and explains every step it takes in a trace. It is pure, deterministic and exact, so the same ballots and rules give the same result on any machine ([roadmap §3](../../docs/roadmap.md#3-guiding-principles)).

## Counting

`count` takes a poll's rules (its voting method, spec version and parameters), its options, its ballots and its lot order, and gives its result and the trace that explains it, in [trace schema v1](../schemas/README.md). Whoever calls it draws the lot order from the poll's seed, as the [tie-break framework](../../docs/methods/tie-breaks/1.md#what-the-engine-receives) says. Each ballot must be valid under the rules: the engine doesn't check that yet, and phase 3 adds the check, so that a count fails on an invalid ballot rather than counting it ([ADR 0013](../../docs/adr/0013-every-ballot-is-valid-when-accepted.md)). It counts these spec versions, each in a module of its own under `src/methods`, at the same path as its spec:

| Voting method | Spec version                                 | Module                                                 |
| ------------- | -------------------------------------------- | ------------------------------------------------------ |
| Plurality     | [1](../../docs/methods/specs/plurality/1.md) | [`methods/plurality/1.ts`](src/methods/plurality/1.ts) |
| Approval      | [1](../../docs/methods/specs/approval/1.md)  | [`methods/approval/1.ts`](src/methods/approval/1.ts)   |
| Score         | [1](../../docs/methods/specs/score/1.md)     | [`methods/score/1.ts`](src/methods/score/1.ts)         |

The other voting methods of phase 3 of the [roadmap](../../docs/roadmap.md#phase-3-tally-engine) arrive as their counts are built. Before counting, each groups the ballots that mean the same, so that it handles each group once.

## Rules

These hold for every file in the package, tests included.

- **No runtime dependencies but the schemas.** `pnpm check:dependencies` fails if `package.json` gains `dependencies`, `peerDependencies`, `optionalDependencies` or `bundleDependencies` other than [`@polledanswer/schemas`](../schemas/README.md), which holds the trace's schema and has no dependencies of its own. It must come from the workspace, with a `workspace:` specifier, never from a registry, where anyone could publish a package of that name ([ADR 0015](../../docs/adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)). So the engine brings in no one else's code. Development dependencies are fine.
- **No clock, randomness or locale.** Lint ([`eslint/determinism.ts`](../../eslint/determinism.ts)) rejects:
    - the clock: `Date`, `performance`, `Temporal.Now` and `node:perf_hooks`;
    - randomness: `Math.random`, `crypto` and `node:crypto`. Random tie-breaks take a lot order, passed in and drawn from a seed committed before the poll opens ([tie-break framework](../../docs/methods/tie-breaks/1.md#what-the-engine-receives));
    - the locale: `Intl`, `localeCompare` and `toLocaleString`, `toLocaleUpperCase` and `toLocaleLowerCase`;
    - `sort()` and `toSorted()` without a comparator.
- **No floating point for vote quantities** ([ADR 0003](../../docs/adr/0003-exact-arithmetic-in-counting.md)). Lint can't detect floating point, so every vote quantity (such as a total, a head-to-head count, a quota or a transfer value) uses the engine's own integer and fraction types, branded so that a plain `number` can't be passed where one is expected. [`Integer`](src/integer.ts) is a `bigint` that only `integer`, `add` and `multiply` make, and `integer` refuses a `number` that isn't a safe integer. A function that only compares totals or writes them in a trace, making no new quantity, may take any `bigint`, so that its runnable example can pass one. Fractions will be exact too, built on `bigint`, and arrive with the first count that needs one, Australian Senate STV's. A voting method rounds only where its official rules say so.
- **Runs anywhere.** The sources must run unchanged in Node and in a browser. `tsconfig.src.json` checks them with neither Node's types nor the DOM's, and with no built-in newer than ES2024, so that they leave out ES2025's iterator helpers, which browsers still in use lack. Lint doesn't ask for those helpers in the sources ([`eslint.config.js`](../../eslint.config.js)).
