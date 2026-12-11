# @polledanswer/engine

The tally engine: it counts a poll's ballots under its voting method and explains every step it takes in a trace. It is pure, deterministic and exact, so the same ballots and rules give the same result on any machine ([roadmap §3](../../docs/roadmap.md#3-guiding-principles)).

The first voting methods arrive in phase 3 of the [roadmap](../../docs/roadmap.md).

## Rules

These hold for every file in the package, tests included.

- **No runtime dependencies but the schemas.** `pnpm check:dependencies` fails if `package.json` gains `dependencies`, `peerDependencies`, `optionalDependencies` or `bundleDependencies` other than [`@polledanswer/schemas`](../schemas/README.md), which holds the trace's schema and has no dependencies of its own. It must come from the workspace, with a `workspace:` specifier, never from a registry, where anyone could publish a package of that name ([ADR 0015](../../docs/adr/0015-trace-and-record-schemas-are-hand-written-json-in-a-package-with-no-dependencies.md)). So the engine brings in no one else's code. Development dependencies are fine.
- **No clock, randomness or locale.** Lint ([`eslint/determinism.ts`](../../eslint/determinism.ts)) rejects:
    - the clock: `Date`, `performance`, `Temporal.Now` and `node:perf_hooks`;
    - randomness: `Math.random`, `crypto` and `node:crypto`. Random tie-breaks take a lot order, passed in and drawn from a seed committed before the poll opens ([tie-break framework](../../docs/methods/tie-breaks/1.md#what-the-engine-receives));
    - the locale: `Intl`, `localeCompare` and `toLocaleString`, `toLocaleUpperCase` and `toLocaleLowerCase`;
    - `sort()` and `toSorted()` without a comparator.
- **No floating point for vote quantities** ([ADR 0003](../../docs/adr/0003-exact-arithmetic-in-counting.md)). Lint can't detect floating point, so every vote quantity (such as a total, a head-to-head count, a quota or a transfer value) uses the engine's own integer and fraction types, branded so that a plain `number` can't be passed where one is expected. Fractions are exact, built on `bigint`, and a voting method rounds only where its official rules say so. The types arrive with the first voting method in phase 3.
- **Runs anywhere.** The sources must run unchanged in Node and in a browser. `tsconfig.src.json` checks them with neither Node's types nor the DOM's, once `src/` exists.
