# Polled Answer

A platform for running polls and teaching how votes are cast and counted under different voting methods. See the [roadmap](docs/roadmap.md) and the [glossary](GLOSSARY.md).

## Packages

- [`engine`](packages/engine): the tally engine
- [`verifier`](packages/verifier): checks a poll's result and integrity evidence
- [`api`](packages/api): the HTTP API

## Getting set up

You need Node 26 (`nvm use` reads `.nvmrc`) and pnpm, which `packageManager` pins. Then:

```sh
pnpm install
pnpm check
```

`pnpm check` runs the type check, lint, format check and tests, as CI does.

## Licence

Apache-2.0. Every source file starts with the licence header, which lint enforces and `pnpm lint:fix` adds.
