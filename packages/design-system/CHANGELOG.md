# Changelog

Changes to the design system, by its `version`. Each component, prop, class and token that's added, renamed or removed is listed here, and so is each change to how something looks ([versioning](../../docs/versioning.md#version-numbers)).

## Unreleased

- The tokens in `tokens.json` and `tokens.css`, and the classes in `components.css`, for 29 components, each with its guidelines and an example, and the brand book.
- A temporary logo, made with AI and marked "AI", until a person designs one. `Logo` is the picture alone, at either of two sizes, and `SiteHeader` puts it beside the name.
- `Logo`, `SiteHeader` and `SiteFooter` as Svelte components. The footer has links to pages about the site, and its switch keeps a visitor's choice of light or dark in their browser.
- `BallotEditor`, `BallotGroups`, `Comparison`, `Counting`, `Credit`, `ErrorSummary`, `FieldError`, `Icon`, `MethodResult`, `Notice`, `Option`, `Radio` and `Select` as Svelte components.
- `ballots.ts`, which writes ballots in words, `ballot-view.ts`, which keeps how a visitor likes ballots shown, and `entered-ballots.ts`, which adds to the ballots a visitor enters and takes from them.
- `heading.ts`, which names the element of a heading from the level that the page gives a component, and `storage.ts`, which keeps text in the visitor's browser, or goes on without when the browser refuses.
- `theme.ts`, which shows a page in light, dark or the device's colours, says which it's in, and keeps a visitor's choice for their next page.
