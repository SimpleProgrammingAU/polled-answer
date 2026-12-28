# @polledanswer/design-system

What Polled Answer's pages are built from: its look, its components, and the rules that keep them accessible and stop them favouring any option.

[The website](../website/README.md) is built from it, and is all that uses it.

## What's here

- [`brand-book.md`](brand-book.md): how to use it all, starting with the rules on neutrality.
- [`tokens.json`](tokens.json): every colour, size and font, and what each is for. It's the only place that one is written.
- `tokens.css`: the same as CSS custom properties, made from `tokens.json`. Nobody edits it.
- `components.css`: the components, as classes that start with `pa-`. They work only inside an element with `pa-page`, so they can't change another page's look.
- `components/`: a folder for each component, with its guidelines in `README.md` and an `example.html` that shows it. Those that a page uses are Svelte components too, each with its stories. `Cover` isn't a component: it's the picture that stands for the design system on claude.ai.
- `src/`: the code that the components share. Like the components, it uses no part of JavaScript newer than ES2024, which `tsconfig.src.json` checks, so that a page works in browsers a year or two old.
- `.storybook/`: the settings of the documentation.
- `fonts/` and `icons/`: other people's work, each with its licence beside it.

To read about the components and try them, run `pnpm docs:design-system` from the repository's root. To see one on its own, open its `example.html` in a browser, which needs no build and no server.

[`CHANGELOG.md`](CHANGELOG.md) says what each version changes.

## Using it

A page of the website imports a stylesheet or a component by its name:

```svelte
<script lang="ts">
	import '@polledanswer/design-system/tokens.css';
	import '@polledanswer/design-system/components.css';

	import SiteFooter from '@polledanswer/design-system/SiteFooter.svelte';
</script>

<SiteFooter />
```

A component that isn't in Svelte yet is used as its example shows, by its classes. [CONTRIBUTING](../../CONTRIBUTING.md#the-design-system) says when one is put into Svelte, and what it needs.

## Changing it

1. Change `tokens.json`, `components.css`, or a component's guidelines and example.
2. Run `pnpm gen:design-system`, which writes `tokens.css`. It also writes the files of the maintainer's copy on claude.ai to `dist/design-system/`.
3. Look at every example that the change reaches, light and dark, on a narrow screen and a wide one.
4. Run the [browser checks](../../CONTRIBUTING.md#browser-checks), and the ones by hand.
5. List the change in `CHANGELOG.md`, under `## Unreleased`.

`pnpm check:design-system`, which `pnpm check` runs, holds the package to its own rules:

- every token has a use written down, and every colour has a value in each theme;
- two colours that meet on a page are far enough apart to read. A component that puts two others together adds them to `colourPairs` in [`scripts/lib/design-system.ts`](../../scripts/lib/design-system.ts);
- `components.css` takes every colour and size from a token, and uses every token;
- each component has guidelines and an example, and each class is in an example;
- each component in Svelte has its stories, and an `@component` comment that says what its guidelines do;
- an example draws an icon as its file in `icons/` does;
- `tokens.css` is what `tokens.json` gives, and both stylesheets start with the licence's header.

Its version changes by [the rules every package's does](../../docs/versioning.md#version-numbers), though it stays out of the shared 1.0.0.

## Licence

This package isn't under the repository's Apache-2.0. It's source-available, under [a licence of its own](LICENSE.md): anyone may read it, and run it on their own computer to check it or to propose a change, and anything else needs permission. [ADR 0019](../../docs/adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md) says why.

The fonts and the icons keep [their](fonts/LICENSE.txt) [own](icons/LICENSE.txt).

Both stylesheets name that licence in a header, as `LicenseRef-Polled-Answer-Website`, and so does the code. The guidelines and examples have no header, since [`LICENSE.md`](LICENSE.md) covers everything here but the fonts and the icons.
