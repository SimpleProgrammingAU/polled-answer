# @polledanswer/website

The pages at `polledanswer.com`, built with [SvelteKit](https://svelte.dev/docs/kit) from the [design system](../design-system/README.md). The first compares voting methods: it counts a scenario's ballots, or ones that a visitor enters, and shows each voting method's result side by side. The others come with [phase 5](../../docs/roadmap.md#phase-5-polling-api).

Every page is built into plain files, with the scenarios and the voting methods in them, and a visitor's browser calls the API itself to count ballots ([ADR 0020](../../docs/adr/0020-the-website-is-static-files-and-the-browser-calls-the-api.md)).

## Running it

From this folder, after [getting set up](../../CONTRIBUTING.md#getting-set-up):

- `pnpm dev` serves the pages at `http://localhost:5173`, and shows each change as it's made.
- `pnpm build` builds them into `dist`, and `pnpm preview` serves what it built.
- Both call the API in production, unless `VITE_API_ADDRESS` names another. To use one on your own computer, run `pnpm --filter @polledanswer/api start`, then `VITE_API_ADDRESS=http://localhost:3000 pnpm dev`.
- `pnpm test` runs the tests that need no browser. From the repository's root, `pnpm test:browser` builds the pages and [checks them in one](../../CONTRIBUTING.md#browser-checks).

## What's here

- `src/routes/`: the pages. `+layout.svelte` is what they all share: the design system's styles, the header and the footer.
  `404/` is the page for an address that has nothing at it. It's built into `404.html`, which the web server sends with the status 404.
- `src/parts/`: the parts of the page that compares voting methods. Each part holds its own state, and what they share is passed between them.
- `src/*.ts`: what those parts do that needs no page, such as sending a count to the API (`count.ts`), and checking and keeping a visitor's ballots (`own-ballots.ts`). Each has its tests beside it.
- `src/words.ts`: every word of the website's own. The maintainer writes them, so what's marked `placeholder()` is waiting for its words, and `pnpm check:words`, from the repository's root, lists what's left ([how a page gets its words](../../docs/agents/website-words.md)).
- `api-types.ts`: the types of the API's answers, which `pnpm gen:api-types` writes.
- `src/app.html`: the HTML around every page.
- `static/theme.js`: puts a page in the colours that the visitor picked, before it's drawn. A page loads it as a script of its own, since the rest of its code runs only after the page is on the screen.
- `browser/`: the browser checks. Those that count ballots run the API's own code, so they never call the one in production.
- `vite.config.ts`: SvelteKit's settings, with the content security policy that every page carries. It allows only what the website itself serves, and the API.

A page uses no part of JavaScript newer than ES2024, since visitors' browsers can be a year or two old, and one missing function takes the whole page away. `tsconfig.src.json` checks that, here and in the design system, and a browser check runs the page without the newer functions.

A page takes its look from the design system, and has no styles of its own ([Svelte files](../../CONTRIBUTING.md#svelte-files)).

The website has no version and no changelog. A deployment names the commit it was built from.

## Licence

The website isn't under the repository's Apache-2.0. It's source-available, under [the design system's licence](LICENSE.md): anyone may read it, and run it on their own computer to check it or to propose a change, and anything else needs permission. [ADR 0019](../../docs/adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md) says why.
