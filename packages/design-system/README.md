# @polledanswer/design-system

What Polled Answer's pages are built from: its look, its components, and the rules that keep them accessible and stop them favouring any option.

The website of [phase 4a](../../docs/roadmap.md#phase-4a-education-site) is the first thing built from it.

## What's here

- [`brand-book.md`](brand-book.md): how to use it all, starting with the rules on neutrality.
- [`tokens.json`](tokens.json): every colour, size and font, and what each is for. It's the only place that one is written.
- `tokens.css`: the same as CSS custom properties, made from `tokens.json`. Nobody edits it.
- `components.css`: the components, as classes that start with `pa-`. They work only inside an element with `pa-page`, so they can't change another page's look.
- `components/`: a folder for each component, with its guidelines in `README.md` and an `example.html` that shows it. `Cover` isn't a component: it's the picture that stands for the design system on claude.ai.
- `fonts/` and `icons/`: other people's work, each with its licence beside it.

To see a component, open its `example.html` in a browser. It needs no build and no server.

## Changing it

1. Change `tokens.json`, `components.css`, or a component's guidelines and example.
2. Run `pnpm gen:design-system`, which writes `tokens.css`. It also writes the files of the maintainer's copy on claude.ai to `dist/design-system/`.
3. Look at every example that the change reaches, light and dark, on a narrow screen and a wide one.

`pnpm check:design-system`, which `pnpm check` runs, holds the package to its own rules:

- every token has a use written down, and every colour has a value in each theme;
- two colours that meet on a page are far enough apart to read. A component that puts two others together adds them to `colourPairs` in [`scripts/lib/design-system.ts`](../../scripts/lib/design-system.ts);
- `components.css` takes every colour and size from a token, and uses every token;
- each component has guidelines and an example, and each class is in an example;
- an example draws an icon as its file in `icons/` does;
- `tokens.css` is what `tokens.json` gives, and both stylesheets start with the licence's header.

The package stays at version 0.0.0. Only the website uses it, so it's never released, and has no changelog.

## Licence

This package isn't under the repository's Apache-2.0. It's source-available, under [a licence of its own](LICENSE.md): anyone may read it, and run it on their own computer to check it or to propose a change, and anything else needs permission. [ADR 0019](../../docs/adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md) says why.

The fonts and the icons keep [their](fonts/LICENSE.txt) [own](icons/LICENSE.txt).

Both stylesheets name that licence in a header, as `LicenseRef-Polled-Answer-Website`, and so would any code. The guidelines and examples have no header, since [`LICENSE.md`](LICENSE.md) covers everything here but the fonts and the icons.
