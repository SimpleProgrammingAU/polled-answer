# @polledanswer/website

The pages at `polledanswer.com`, built with [SvelteKit](https://svelte.dev/docs/kit) from the [design system](../design-system/README.md). For now there's one, which holds only a title. The rest of [phase 4a](../../docs/roadmap.md#phase-4a-education-site) adds the page that compares voting methods.

Every page is built into plain files, and a visitor's browser calls the API itself ([ADR 0020](../../docs/adr/0020-the-website-is-static-files-and-the-browser-calls-the-api.md)).

## Running it

From this folder, after [getting set up](../../CONTRIBUTING.md#getting-set-up):

- `pnpm dev` serves the pages at `http://localhost:5173`, and shows each change as it's made.
- `pnpm build` builds them into `dist`, and `pnpm preview` serves what it built.
- `pnpm test` runs the tests that need no browser. From the repository's root, `pnpm test:browser` builds the pages and [checks them in one](../../CONTRIBUTING.md#browser-checks).

## What's here

- `src/routes/`: the pages. `+layout.svelte` is what they all share: the design system's styles, the header and the footer.
- `src/app.html`: the HTML around every page.
- `static/theme.js`: puts a page in the colours that the visitor picked, before it's drawn. A page loads it as a script of its own, since the rest of its code runs only after the page is on the screen.
- `static/favicon.svg` and `static/favicon.ico`: the icon for a browser's tab ([below](#the-browser-icon)).
- `browser/`: the browser checks.
- `vite.config.ts`: SvelteKit's settings, with the content security policy that every page carries. It allows only what the website itself serves, so a page that needs anything else, such as the API, adds it there.

A page takes its look from the design system, and has no styles of its own ([Svelte files](../../CONTRIBUTING.md#svelte-files)).

The website has no version and no changelog. A deployment names the commit it was built from.

## The browser icon

It's the top turn of the design system's [logo](../design-system/brand-book.md#logo), in the light theme's `brand` and `on-brand`. A picture can't read a token, so it has a copy of each colour, and `src/favicon.spec.ts` fails when one is out of date. Like the logo, it's temporary, and was made with AI.

A browser that can't use `favicon.svg` uses `favicon.ico`, which holds the same picture at 16, 32 and 48 pixels. Nothing checks that the two match, so when the SVG changes, make the other again with [ImageMagick](https://imagemagick.org), from this folder. It draws each size by itself, since a picture that's shrunk to 16 pixels is blurred:

```sh
magick -background none -density 48 static/favicon.svg -density 96 static/favicon.svg -density 144 static/favicon.svg static/favicon.ico
```

## Licence

The website isn't under the repository's Apache-2.0. It's source-available, under [the design system's licence](LICENSE.md): anyone may read it, and run it on their own computer to check it or to propose a change, and anything else needs permission. [ADR 0019](../../docs/adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md) says why.
