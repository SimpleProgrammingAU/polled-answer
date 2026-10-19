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

`pnpm check` runs the type check, lint (code and Markdown), format check and tests, as CI does.

Two versions of TypeScript are installed. The type check runs on TypeScript 7 (the `typescript-7` alias), which is about seven times faster, and pnpm links `tsc` to it. TypeScript 6 remains only because typescript-eslint doesn't support 7 yet; remove it once typescript-eslint does.

## Licence

Apache-2.0. Every source file starts with the licence header, which lint enforces and `pnpm lint:fix` adds.
