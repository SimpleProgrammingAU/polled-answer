# Designs

This repo's profile for a KAN task that adds a visual element or changes how one looks. The workflow's `designs.md` has the steps. This file holds only what this repo adds to them.

The design system on claude.ai is the maintainer's copy, and private. Everyone else has the same thing in [`packages/design-system`](../../packages/design-system/README.md), and follows [CONTRIBUTING](../../CONTRIBUTING.md#the-design-system).

## The design system

- **The source** is `packages/design-system`. Its [brand book](../../packages/design-system/brand-book.md) comes first, then the guidelines of each component a design will use. A value is written only in its `tokens.json`.
- **The copy** is the Design System artifact ["Polled Answer"](https://claude.ai/artifact/SeDXXQusU3X8UwzxXzAVhv), slug `cfa6b4a1-3b9f-421e-8485-4b9cd6a9c42d`. Designs are made from it, and the maintainer reviews components there. Nobody edits it by hand, and its index says that it comes from code.

## Changing a component

A task that adds a component, or changes how one looks, updates both in the same task:

1. Change the package, as [its README](../../packages/design-system/README.md#changing-it) says. `pnpm gen:design-system` then writes the copy's files to `dist/design-system/project/`.
2. Read the artifact's version and its index, `project/design-system.json`. The generator doesn't make the index, because claude.ai keeps the page's own settings there. Change only its `lastChange`.
3. Send the files that changed, each to the same path in the artifact, with the index. Send only those, and remove a file only when its component has gone.
4. Check the page, as below, before saying that a change shows.
5. Say in the pull request that the copy was updated.

A comment on the artifact is answered in its thread. The change it asks for is made in the package first.

The Svelte components, their stories and Storybook's settings aren't in the copy, so a change to one of those alone doesn't touch it.

## Checking the copy

An `example.html` that looks right doesn't show that the copy does. claude.ai's page makes the properties its previews use from `tokens.json` itself. It has none for a text style's size, line height, weight or tracking, and it takes away the page's ground. `artifactFiles` in [`scripts/lib/design-system.ts`](../../scripts/lib/design-system.ts) puts both back, in the copy's `bundle.css`. The page can change without notice, so check it whenever the components' stylesheet or the tokens change:

1. Read the artifact's `index.html` and the files in its `artifact-type/` folder, and put them beside the generated `project/` folder, with the index.
2. Serve that folder on this computer, at `/_f/<version>/`. The page also asks for `_files.json`, which holds the version as `ver`, and each file's `sha256`, `size` and `contentType` by its path, under `files`.
3. Open "Components", and compare each preview with its `example.html` at the same width: every element's box, type and colours, in light and dark, and at a phone's width.
