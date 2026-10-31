# Polled Answer

A platform for running polls and teaching how votes are cast and counted under different voting methods. See the [roadmap](docs/roadmap.md) and the [glossary](GLOSSARY.md).

## Packages

- [`engine`](packages/engine): the tally engine
- [`verifier`](packages/verifier): checks a poll's result and integrity evidence
- [`api`](packages/api): the HTTP API

## Getting set up

You need Node 26 as your default Node (`nvm alias default 26`), because the git hooks run on whichever Node your shell or editor starts with, and `nvm use` switches only the current terminal. You also need pnpm, which `packageManager` pins. Then:

```sh
pnpm install
pnpm check
```

`pnpm check` runs the type check, the dependency and changelog checks, lint (code, doc comments and Markdown), the spelling check, the doc check, format check and tests, which type-check and run each doc comment's example, as CI does. `pnpm docs` builds HTML docs from the doc comments into `dist/docs`. [CONTRIBUTING.md](CONTRIBUTING.md) sets out the conventions they check.

Two versions of TypeScript are installed. The type check runs on TypeScript 7 (the `typescript-7` alias), which is about seven times faster, and pnpm links `tsc` to it. TypeScript 6 remains because typescript-eslint and TypeDoc don't support 7 yet, and because the examples check ([`scripts/lib/examples.ts`](scripts/lib/examples.ts)) uses its compiler API, which 7 offers only as unstable. Remove it once all three can use 7. TypeDoc 0.28 supports up to 6.0, so `typescript` is pinned to 6.0 until a TypeDoc release supports a newer version.

## Licence

Apache-2.0. Every source file starts with the licence header, which lint enforces and `pnpm lint:fix` adds.
