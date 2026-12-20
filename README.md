# Polled Answer

A platform for running polls and teaching how ballots are cast and counted under different voting methods. See the [roadmap](docs/roadmap.md) and the [glossary](GLOSSARY.md).

## Packages

- [`engine`](packages/engine): the tally engine
- [`schemas`](packages/schemas): the schemas of the traces and records that verifiers read
- [`verifier`](packages/verifier): checks a poll's result and integrity evidence
- [`api`](packages/api): the HTTP API

Each package has its own version, and its own changelog from its first code. [Versioning](docs/versioning.md) says what a version means, and how long an old one is supported.

## Running it

[Deploying Polled Answer](docs/deployment.md) says how to run the API on your own computer or server, with Docker.

## Getting set up

You need Node 26 as your default Node, because the git hooks run on whichever Node your shell, editor or git client starts with. With nvm on macOS or Linux, that's `nvm alias default 26`, since `nvm use` switches only the current terminal. On Windows, Node 26 has to be on your user PATH, not just set up in a shell profile, or an editor's git won't find it. With fnm, for example, run `fnm default 26` and add `%APPDATA%\fnm\aliases\default` to your user PATH. You also need pnpm, which `packageManager` pins. Then:

```sh
pnpm install
pnpm check
```

`pnpm check` runs the type check, the dependency, changelog, method and schema checks, lint (code, doc comments and Markdown), the spelling check, the doc check, format check and tests, which type-check and run each doc comment's example, as CI does. `pnpm docs` builds HTML docs from the doc comments into `dist/docs`. [CONTRIBUTING.md](CONTRIBUTING.md) sets out the conventions they check.

Two versions of TypeScript are installed. The type check runs on TypeScript 7 (the `typescript-7` alias), which is about seven times faster, and pnpm links `tsc` to it. TypeScript 6 remains because typescript-eslint and TypeDoc don't support 7 yet, and because the examples check ([`scripts/lib/examples.ts`](scripts/lib/examples.ts)) uses its compiler API, which 7 offers only as unstable. Remove it once all three can use 7. TypeDoc 0.28 supports up to 6.0, so `typescript` is pinned to 6.0 until a TypeDoc release supports a newer version.

## Supported platforms

The tooling runs on macOS, Linux and Windows. CI (Bitbucket Pipelines, in `node:26`) runs `pnpm check` on Linux for every pull request and every push to `main`. Windows isn't in CI, so it's checked by hand before each package release and at the end of each roadmap phase, unless the check is on hold ([CONTRIBUTING](CONTRIBUTING.md#the-windows-check)). [`.gitattributes`](.gitattributes) checks every text file out with LF line endings, so the tooling reads the same text on every platform, and [CONTRIBUTING](CONTRIBUTING.md#portability) says how to keep code portable between those checks. A clone made before `.gitattributes` keeps its old line endings until its files are checked out again: with nothing uncommitted, run `git rm -r --cached .` and then `git reset --hard`.

## Licence

Apache-2.0. Every source file starts with the licence header, which lint enforces and `pnpm lint:fix` adds.

The ballots of real elections keep their own terms, which each scenario in [`docs/methods/scenarios/`](docs/methods/README.md#a-scenario) gives with its ballots:

- [`debian-2006.json`](docs/methods/scenarios/debian-2006.json) holds a modified version of the tally sheet of Debian's 2006 leader election. Copyright © 2006-2020 SPI and others. This material may be distributed only subject to the terms and conditions set forth in the [Open Publication License](https://www.debian.org/opl), Draft v1.0 or later.
- [`alaska-2022.json`](docs/methods/scenarios/alaska-2022.json) is made from ballots that FairVote published under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), which asks for nothing.
