# Contributing

How to propose a change to Polled Answer, how to set up, and the conventions that lint and `pnpm check` hold the repository to. A few conventions, such as some of those under [Portability](#portability), are checked in review instead, as their sections say, and [package releases](#package-releases) are made by hand.

To report a vulnerability, follow [SECURITY](SECURITY.md) instead, since issues and pull requests are public.

## Proposing a change

Every pull request starts with an issue, even one for a small fix. [Open the issue](https://github.com/SimpleProgrammingAU/polled-answer/issues/new) first, saying what you'd change and why, and wait for the maintainer to agree to the change before you make it, so that nobody's work goes into a change that won't be taken. Then:

1. Fork the repository, and make a branch for the change.
2. Set up as [Getting set up](#getting-set-up) says, and make the change, keeping to the conventions below.
3. Run what [Pull requests](#pull-requests) asks for, and open a pull request that names its issue.

The maintainer reviews it and merges it.

Two kinds of pull request have no issue:

- **The maintainer's own.** Their work is planned in a private tracker, so the pull request's description says in full what changed and why.
- **Dependabot's.** It raises one a month at most, which updates the actions that CI runs ([`dependabot.yml`](.github/dependabot.yml)).

What you contribute is under the licence of the files you change. That's [Apache-2.0](LICENSE), as its section 5 says, except in [`packages/website`](packages/website) and [`packages/design-system`](packages/design-system), which share [a licence of their own](packages/design-system/LICENSE.md): under "Changes you propose", it says what you let the maintainer do with your change. You keep your copyright under either, and there's nothing to sign. For now, the header that lint adds to a source file names the maintainer, whoever wrote the file. It doesn't transfer your copyright, and its wording will change.

## Getting set up

You need Node 26 as your default Node, because the git hooks run on whichever Node your shell, editor or git client starts with. With nvm on macOS or Linux, that's `nvm alias default 26`, since `nvm use` switches only the current terminal. On Windows, Node 26 has to be on your user PATH, not just set up in a shell profile, or an editor's git won't find it. With fnm, for example, run `fnm default 26` and add `%APPDATA%\fnm\aliases\default` to your user PATH. You also need pnpm, which `packageManager` pins. Then:

```sh
pnpm install
pnpm check
```

`pnpm check` runs the type check, the dependency, design system, changelog, method, schema and `@since` checks, lint (code, doc comments and Markdown), the spelling check, the doc check, format check and tests, which type-check and run each doc comment's example, as CI does. The [website](#the-website) and the design system are type-checked by svelte-check, which also reports what Svelte's compiler finds wrong with a component, such as an image with no `alt`. `pnpm docs` builds HTML docs from the doc comments into `dist/docs`. The sections below set out the conventions they check.

It needs the repository's tags, since it compares each released version's section of a [changelog](#changelogs) with the one its tag holds, and each package's [`@since` tags](#versions) with its last release. A clone of a fork may not have them, so fetch them from the repository itself:

```sh
git fetch --tags https://github.com/SimpleProgrammingAU/polled-answer.git
```

Two versions of TypeScript are installed. The type check runs on TypeScript 7 (the `typescript-7` alias), which is about seven times faster, and pnpm links `tsc` to it. TypeScript 6 remains because typescript-eslint and TypeDoc don't support 7 yet, because svelte-check, which type-checks the website and the design system, supports it only as an experiment, and because the examples check ([`scripts/lib/examples.ts`](scripts/lib/examples.ts)) uses its compiler API, which 7 offers only as unstable. Remove it once all four can use 7. TypeDoc 0.28 supports up to 6.0, so `typescript` is pinned to 6.0 until a TypeDoc release supports a newer version.

## Supported platforms

The tooling runs on Linux, Windows and macOS. CI runs `pnpm check` on all three, on GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)), for every pull request and every push to `main`. It then makes a commit on each, to check that the pre-commit hook runs there. On Linux, it also runs the [container test](#container-test), the [generated polls' cross-checks](#cross-checks-in-ci) and the [browser checks](#browser-checks). [`.gitattributes`](.gitattributes) checks every text file out with LF line endings, so the tooling reads the same text on every platform, and [Portability](#portability) says how to keep code portable. A clone made before `.gitattributes` keeps its old line endings until its files are checked out again: with nothing uncommitted, run `git rm -r --cached .` and then `git reset --hard`.

## Pull requests

Before a pull request is ready for review, it names its issue, if it has one, and:

- `pnpm check` passes.
- **The [golden tests](#golden-tests)**, `pnpm test:golden`, pass, if it changes how the engine counts (`packages/engine/src`), the golden tests, or the ballots of a [scenario](docs/methods/README.md#a-scenario) made from a golden dataset.
- **The [cross-checks](#cross-checks)**, `pnpm test:cross-checks`, pass, if it changes how the engine counts (`packages/engine/src`) or the cross-checks (`packages/engine/cross-checks`).
- **The [browser checks](#browser-checks)**, `pnpm test:browser`, pass, and the [checks by hand](#checks-by-hand) are done, if it changes the website or the design system.

CI runs `pnpm check`, the [container test](#container-test), the generated polls' cross-checks and the browser checks on each pull request, but not the golden tests or the golden datasets' cross-checks, so whoever makes the change runs `pnpm test:golden` and the whole of `pnpm test:cross-checks` when the list above asks for them. The pull request's description says which of them ran, and what they gave: each golden test's time, each cross-check run's seed and the summary it prints, and what the checks by hand found.

## Commits

A commit's message is one short line that says what the commit does, such as `Give every API request 15 seconds to arrive`. The docs, ADRs and changelogs it changes, and its pull request, say why. Review holds commits to this, and no hook does. Dependabot words its own commits and pull requests.

Most older commits start with a key, such as `KAN-523`, and a few docs and code comments name one too. A key names a ticket in the maintainer's Jira, which is private, so it can't be opened from here. The maintainer's branches still start with one.

The repository moved to GitHub after its first 75 pull requests, which stay in its private home before then, on Bitbucket. So where a merge commit's first line reads `Merged in … (pull request #72)`, the number is one of those, and GitHub's own pull request or issue of that number, which it may link to, is something else.

## Doc comments

Everything in a package's API has a doc comment. Its API is:

- each top-level export that declares something, but not a `declare namespace`'s own exports. Each of an overloaded function's signatures is one, and so is its implementation. A named export's overloads need a doc comment only on their first signature, but a default export's need one on each;
- each member of an exported class other than `private` and `#name` ones and static blocks: its properties, methods, accessors, constructor and index signatures, `protected` and `abstract` ones included;
- each member of an exported interface: its properties and methods, and its index, call and construct signatures;
- each property of an exported object literal, nested ones included, through `as const` and `satisfies`. An export with a type annotation, such as `export const rule: Rule.RuleModule = { … }`, has the annotation's type, so the literal's properties aren't part of it. Nor are a call's options, an array's objects, or what's in a function or a class;
- each property of a TypeBox schema, in `Type.Object`'s first argument or `Type.Interface`'s second, wherever the schema is written, exported or not. They're the fields of the API's requests and responses (ADR 0007);
- each member of a type literal that an exported type alias, interface member or class property is made of, through `|`, `&`, index signatures and nested type literals. A type literal in a function's parameters or return type, or in a generic's type arguments, isn't followed.

[`package-api.ts`](eslint/package-api.ts) holds this list, as selectors that jsdoc's `require-jsdoc` and [`version-tags`](eslint/version-tags.ts) share, so what needs a doc comment is what may carry `@since`. Lint goes by what's written, not by types, so TypeDoc checks the rest (see [Generated docs](#generated-docs)). Specs, `eslint/fixtures/` and config files need none.

These rules apply in `packages/*/src`, `packages/*/scripts`, `eslint` and `scripts`, except to what `.gitignore` ignores. There, every `/** … */` comment is checked as a doc comment, even on a helper that needn't have one. A note that isn't documentation is a `//` comment. [`workspace.ts`](scripts/lib/workspace.ts) holds these directories and what's left out of them, and lint and the [examples](#examples) check both read them there, so they check the same files.

Export a declaration where it's written, as in `export function` or `export const`. That's where lint looks for exports, so [`inline-exports`](eslint/inline-exports.ts) rejects an `export { … }` list and `export default` of a name. A re-export (`export … from`) is documented in the module it comes from.

[`eslint.config.js`](eslint.config.js) sets the rules: eslint-plugin-jsdoc's, eslint-plugin-tsdoc's, and four local ones, [`version-tags`](eslint/version-tags.ts), [`enum-tag`](eslint/enum-tag.ts), [`returns-tag`](eslint/returns-tag.ts) and `inline-exports`. TypeDoc checks what lint can't (see [Generated docs](#generated-docs)).

### Layout

Doc comments are [TSDoc](https://tsdoc.org), with no `*` at the start of each line:

````ts
/**
The port to listen on: `PORT`, or 3000 when it's unset or blank. `0` asks the system for a free port.
@param environment - The process's environment variables.
@returns The port to pass to `listen`.
@throws A {@link RangeError} when `PORT` isn't a whole number from 0 to 65535, rather than listening somewhere unexpected.
@example
```ts
portFrom({ PORT: '8080' }); // 8080
```
@since 0.1.0
*/
````

- The description comes first, and says more than the name does: lint rejects one that only repeats it.
- Tags follow it, with no blank line before them. A comment with no tags can be one line: `/** … */`.
- `@since` goes last, after any `@example`, so it's always on the line above the `*/`. Lint doesn't check that.
- [`tsdoc.json`](tsdoc.json) lists the tags TSDoc and TypeDoc accept. Lint narrows them further: it rejects `@alias`, `@license`, `@author` and `@import`, and spellings such as `@template` and `@return` in favour of `@typeParam` and `@returns`.
- Each package has a `tsdoc.json` that extends the root's, because tsdoc/syntax and TypeDoc read it from beside the package's tsconfig. Without one, `@enum` and `@since` count as unknown tags.
- In prose, put `@` and braces inside backticks, as in `` `@fastify/swagger` ``. Otherwise TSDoc reads them as tags. Lint reports them but doesn't fix them.
- A line that starts with `*` loses it, so list items start with `-`.
- In an indented comment, such as a member's, an example's fence lines start at the start of the line. Without a `*`, TSDoc counts the indent, and a fence must start its line.

### Tags

| Tag                                   | Where                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `@param name - …`                     | One for each parameter, named as in the code, with a hyphen and a description.                    |
| `@typeParam Name - …`                 | One for each type parameter, in the same way.                                                     |
| `@returns …`                          | On every function that returns a value, and never on one that doesn't (see below).                |
| `@throws A {@link Error} when`        | On every function whose body throws (see [Errors](#errors)).                                      |
| `@example`                            | On every exported function and class, default exports included (see [Examples](#examples)).       |
| `@enum`                               | On an exported `as const` object whose values are all strings or numbers, negative ones included. |
| `@since X.Y.Z` or `@since Unreleased` | On every export, once its package has been released (see [Versions](#versions)).                  |
| `@deprecated …`                       | From 1.0.0 (see [Versions](#versions)).                                                           |

An arrow function in an exported constant counts as an exported function. A destructured parameter takes one `@param`, under any name. `erasableSyntaxOnly` rules out TypeScript's `enum`s, so an `as const` object marked `@enum` is how an enumeration is written, and TypeDoc shows it as one.

[`returns-tag`](eslint/returns-tag.ts) decides `@returns` from a function's return type, with a body or without, so an overload's signatures and its implementation agree, and so do an interface's method and the class method that implements it. It requires `@returns` unless the type means nothing comes back, and then it rejects it. The types that mean nothing are:

- `void`, `undefined` and `never`;
- a `Promise` or `PromiseLike` of one, `globalThis.Promise` included, such as `Promise<void>`;
- a union of them, such as `void | Promise<void>`;
- an assertion signature, such as `asserts value is string`.

Lint reads the type as it's written, so an alias of `void` or a thenable of your own counts as a value, and so do `null`, `Promise<void | number>` and a generator's `Generator<T>`, which is its iterator. A getter takes `@returns` whatever its type, since what it returns is its property's value, and a setter and a constructor never do. A function without a return type goes by its `return` statements instead. `@param` is checked on every function in the same way, with a body or without.

Give a function with a body the return type it has. Lint also rejects `@returns` where the body returns no value, so one typed as a value that never returns one fails with `@returns` or without: type one that only throws `never`, and one that returns nothing `void`.

#### Errors

Lint requires the error to be named with a link after an article: `@throws A {@link RangeError} when …`. TypeScript reads braces straight after `@throws` as a type, and TypeDoc then can't resolve a link to a built-in error. TypeDoc links `Error`, `RangeError` and `TypeError` to MDN ([`typedoc.config.js`](typedoc.config.js)); map any other built-in error there before linking it.

Lint only sees `throw` statements in a function's own body. Document the errors that pass through from what it calls too; review checks those.

#### Examples

Each `@example` is one ` ```ts ` fence. It holds the call, and its result as a comment where there is one:

```ts
portFrom({ PORT: '8080' }); // 8080
```

`pnpm test` type-checks each example and runs it, from the repository's root ([`examples.spec.ts`](examples.spec.ts)). `pnpm vitest run --project examples` checks only the examples.

- **What it can use.** Its module's exports are in scope, as though it imported them, and its package's tsconfig type-checks it. Anything else it imports from a package, such as `import { Type } from 'typebox';`, never by a relative path (lint rejects one). It builds what it uses, such as a `new Linter()`'s source code, rather than declaring it: the check rejects `declare`, so that every example can be copied as it is.
- **Result comments.** A result comment ends a top-level statement's line, and holds the value that line produces, compared exactly (`toStrictEqual`). After a declaration of one name it's that name's value, as in `const { status } = response; // 404`. A `…` as an array's last element or an object's last property stands for the rest, as in `[{ text: 'Notes', … }, …]`. Any other comment, prose included, fails the check.
- **No-run.** An example whose running would act outside the test, such as starting a server, or can't finish, such as a `throw`, has a ` ```ts no-run ` fence instead. It's type-checked but not run, so it has no result comments.

A doc comment ends at its first `*/`, even inside an example's string, so write one there as `*\u{2F}`.

Lint checks the example as TypeScript too, without type information ([`eslint/examples.ts`](eslint/examples.ts)). Each line must be a statement lint accepts, such as a call or a declaration. A bare `response.status;` fails `no-unused-expressions`, but `const { status } = response;` passes.

Lint and the check read each `@example` the same way, so they accept the same fences. The fence's grammar is written once, as `exampleFence` in [`scripts/lib/examples.ts`](scripts/lib/examples.ts), and lint's `examples/fence` rule and the check both read a tag's text with `exampleTagsIn` there, through the comment parser eslint-plugin-jsdoc uses. Both treat a file's `n`th example's code as a file of its own, `<file>/<n>_jsdoc-example.ts`, where a stack trace from its run points.

#### Versions

`@since` says which package release something first shipped in. It's a record for whoever reads the code, internal modules included, and not a promise: before 1.0.0 an export can still change or go. From a package's first release:

- every exported declaration carries `@since X.Y.Z`, the version that added it, which is no newer than the package's own;
- what a PR adds carries `@since Unreleased` instead, since the package release that adds it hasn't been given a version yet. The [release PR](#the-release-pr) replaces it with the version it releases. `Unreleased` is newer than every version;
- a member added after what holds it carries its own `@since`, newer than the one it would have from there, and other members go by what holds them: a nested property by the property it's in, and so on up to the export. An overloaded function is documented on its first signature, and the others go by it. One that a different release added carries its own `@since`, which is older than the first one's when a new signature was put first;
- what moves to another module keeps its `@since`, and what's renamed starts again at `Unreleased`, since nothing had that name before.

`@deprecated` starts at 1.0.0. Until then a package's API can change freely, so change or delete the code instead. From 1.0.0:

- `@deprecated` says what to use instead, and `@typescript-eslint/no-deprecated` flags each use of the declaration. A deprecated export stays until a major version, as [versioning](docs/versioning.md#deprecation) says.

A doc comment has at most one of each. When there's more than one thing to use instead, one `@deprecated` says so.

Both tags document a package's API, so they belong only on what [Doc comments](#doc-comments) lists. A schema's property outside any export goes by the package's version alone. Lint reads each package's version from its `package.json`, and goes by the root's for `eslint` and `scripts`. The root is never released, and a package at 0.0.0 hasn't been yet, so their exports carry no `@since`. So a package's first release fails lint until every export in it carries `@since` with that version.

Lint sees only the code as it is now, so it can't tell what's new. `pnpm check:since`, which `pnpm check` runs, compares each released package with the newest of its release tags that isn't newer than the package:

- an export that release doesn't have says `Unreleased`, or the package's own version while that has no tag, as on a release PR. So does a member it doesn't have, of something it does, and a new signature of an overloaded function;
- an export or member it does have says what it said there. That's its own `@since`, or without one, the one it goes by. Where it had neither, as in the releases before the tags were added, it may gain one that names that release or an older one;
- no `Unreleased` is left in a package whose version has no tag yet.

It finds an export by its name, in the same module or in one that no longer exports it, so a rename counts as new and a move doesn't. An unnamed default export has no name to follow, so it counts as new in another module. A type and a value with one name are two exports, so an interface that becomes a class counts as new. When several things share a name, such as an overloaded function's signatures, or a property that two of a union's types have, it goes by how many there are and what each `@since` says. When a tag it needs isn't in the clone, it says how to fetch it. [`scripts/lib/since.ts`](scripts/lib/since.ts) has the rules.

#### Links

No `{@link}` is required, but every one must resolve. A `Static<typeof X>` type alias beside a TypeBox schema links its schema:

```ts
/**
A value {@link ErrorBody} accepts.
@since 0.1.0
*/
export type ErrorBody = Static<typeof ErrorBody>;
```

### Generated docs

`pnpm docs` writes HTML docs to `dist/docs`, for every package with a `src`. [`typedoc.config.js`](typedoc.config.js) takes the packages from [`workspace.ts`](scripts/lib/workspace.ts), and each package's `typedoc.json`, like [the API's](packages/api/typedoc.json), says which files to document. A package that gains a `src` needs one.

`pnpm check` runs TypeDoc without output (`pnpm check:docs`). It fails on:

- an undocumented export or member, including one that lint can't see because only a type shows it;
- a link that doesn't resolve;
- an export whose type refers to something unexported.

An API schema's property also takes a `description`, for the OpenAPI document, and the app won't start without one ([API conventions](docs/api-conventions.md#schemas-and-the-openapi-document)). The doc comment is for whoever reads the code, and the description is for the API's clients, so the two can differ.

## Links and citations

Docs and comments point at each other, and lint checks that what they point at exists. Renaming a file or a heading, or mistyping an ADR's number, fails lint wherever it's linked or cited. Two local rules do this, [`markdown-links`](eslint/markdown-links.ts) and [`citations`](eslint/citations.ts).

### Links

A relative link in Markdown, an image's included, must lead to a file or directory in the repository. One that starts with `/` starts from the repository's root. Its fragment, on a link to a Markdown file, must name a heading there by the id GitHub gives it: lowercase, with spaces as hyphens and most punctuation dropped, so `## 3. Guiding principles` is `#3-guiding-principles`. A repeated heading's id gains `-1`, `-2` and so on. A link within the file, as `#3-guiding-principles`, is checked the same way. A heading can't name its own id, as in `## Principles {#principles}`: GitHub shows the `{#principles}` as text and makes it part of the heading's id, so lint rejects it. To show the form in a heading, quote it in a code span: escaping its brace doesn't count. The ids are GitHub's because the repository is there, and editors follow GitHub's.

External links aren't fetched, so lint stays offline and gives the same result every time.

### Citations

Comments, strings, Markdown text, alt text and titles included, and a Svelte file's text and attributes cite in these forms:

| Form                      | Example                                              | Must name                                                                                 |
| ------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| An ADR                    | `ADR 0009`, `ADRs 0009 and 0010`                     | An ADR in `docs/adr`, by its four-digit number.                                           |
| A section, by its heading | `docs/api-conventions.md, "Errors"`                  | A file, from the repository's root, and a heading in it, exactly. Backticks are optional. |
| A numbered section        | `[roadmap §3](docs/roadmap.md#3-guiding-principles)` | Only in a link's text. The link must lead to the heading that starts with that number.    |

A numbered section is in the roadmap or the threat model, named in any case, as in `Roadmap §3` or `the threat model's §5`, or, with no name, as in `§6`, in the doc it's in. Its number changes when a section is added before it, and plain text would then cite another section without failing. A link names the heading in its fragment, so it fails instead. In code, alt text and titles, which can't hold a link, cite the heading, as in `docs/roadmap.md, "3. Guiding principles"`.

A link whose text cites something, as in `[ADR 0009](adr/0009-json-schema-2020-12.md)` or `[see roadmap §3](docs/roadmap.md#3-guiding-principles)`, must lead to what it cites. It leads to one place, so its text cites one thing, and two citations take a link each. A section with no name, in a link that leads outside the repository, is that page's, as in `[RFC 9110 §15](https://www.rfc-editor.org/rfc/rfc9110#section-15)`, and isn't checked. A citation wholly in a code span, as in `` `ADR NNNN` ``, quotes the form rather than citing, and isn't checked. Nor is a path on its own, such as `docs/api-conventions.md`. A citation only partly in a code span is checked, as in `` `docs/api-conventions.md`, "Errors" ``, whose path alone is code. A list of ADRs may wrap a line, in a run of `//` comments as in Markdown, a blockquote's included. Markdown's text is read as it renders, so a citation may be partly emphasised, and an escape or a character reference counts as what it stands for: `ADR 000&#57;` cites ADR 0009. Alt text is read as written, since the parser drops its code spans.

The pre-commit hook lints only the files being committed, but renaming or deleting a doc or a heading breaks links and citations in others. So when a commit changes Markdown, the hook also runs `pnpm check:links`: these two rules across the whole repository, without type information, in a few seconds.

## Spelling

The repository is written in Australian English, and [cspell](https://cspell.org) checks its spelling: identifiers, comments and strings in code, Svelte files, Markdown and MDX with the code in them, HTML, JSON and YAML. `pnpm check:spelling` runs it, and so does `pnpm check`. The pre-commit hook runs it on the files being committed, and on every file when [`cspell.config.js`](cspell.config.js), [`cspell-words.txt`](cspell-words.txt) or `pnpm-lock.yaml` changes, since those change what cspell knows everywhere.

Only cspell's Australian English dictionary is on, so a US spelling in prose is an unknown word. Its dictionaries of code terms are on too, though, and they hold some US spellings. So the config's `flagWords` lists them: each word en-AU rejects whose Australian form, such as -ise for -ize or -our for -or, en-AU or the word list accepts. A dictionary update can add another, so add it to the list when one turns up. The spec fails on an entry no dictionary holds, because that word is already unknown.

### Names

The names we choose are Australian English, as in `serialiserFactory`. A library's own names keep its spelling, and the config allows each one by name, as with Fastify's `buildSerializer`, or by pattern, as with `.normalize(`.

### Unknown words

When cspell reports a word, it's one of these:

- **A typo**: fix it.
- **A word or name that's right here**: add it to `cspell-words.txt`, one per line, in order. Add each word on its own after checking it, never a whole report at once. The spec fails on a word cspell already knows, and on a list that's out of order.
- **A word that's right in only one file**, such as a misspelling a test quotes: excuse it in that file with `cspell:ignore`. cspell reads every word after it as one to ignore, so the reason goes in a comment on the line above:

    ```ts
    // The field is misspelt on purpose.
    // cspell:ignore nmae
    ```

These aren't checked:

- `pnpm-lock.yaml` and `LICENSE`;
- `packages/api/openapi.json`, which is built from strings in the API's code, `packages/website/api-types.ts`, which is built from that, and `packages/api/catalogue.json` and `packages/api/scenarios.json`, which are built from the files in `docs/methods/`, where they're checked;
- gitignored files;
- the `_Avoid_:` lines in `GLOSSARY.md`, which name words not to use.

cspell's editor extensions read `cspell.config.js`, so an editor reports the same words.

## Glossary terms

[`GLOSSARY.md`](GLOSSARY.md) names the words to avoid for each term. Most of them are ordinary words elsewhere, such as `vote` and `key`, so lint flags only a short list of those that are almost never right here, kept in [`eslint.config.js`](eslint.config.js). The local rule [`avoided-terms`](eslint/avoided-terms.ts) reports each one in comments, strings, Markdown text, alt text and titles included, and a Svelte file's text and attributes, and names the glossary's term to use instead. Like `citations`, it reads prose through [`eslint/prose.ts`](eslint/prose.ts).

A word matches whole, in any case, and with `-s` or `-es` on any of its words, so `surveys` and `proofs of vote` match but `surveyor` doesn't. A phrase may wrap a line, in a run of `//` comments as in Markdown, a blockquote's included. Markdown's text is read as it renders, as it is for citations, so a phrase may be partly emphasised, and an escape or a character reference counts as what it stands for: `audit&#32;trail` matches. Alt text is read as written. These aren't checked:

- code spans and code blocks, an `@example`'s code included;
- ESLint directives, and Markdown's HTML comments, so a reason can name the word it excuses. A Svelte file's HTML comments are its doc comments, so they're checked;
- `GLOSSARY.md` itself, which names the words.

There's no fix, because swapping a word can need the sentence reworded, and the pre-commit hook runs lint's fixes on staged files, which would rewrite prose unseen. Where a word is right, such as in a quoted name, excuse it with a directive that gives the reason:

```ts
// eslint-disable-next-line local/avoided-terms -- Quotes the vendor's product name.
```

```md
<!-- eslint-disable-next-line local/avoided-terms -- Quotes the vendor's product name. -->
```

To flag another word, add it to the list. It must be an _Avoid_ term in `GLOSSARY.md`, or lint fails on the glossary, as it does when an edit to the glossary drops a listed word.

## Golden tests

A golden test counts a golden dataset under a spec version that names it, and checks the result that spec version records ([glossary](GLOSSARY.md), [golden datasets](docs/methods/datasets.md)). They're in [`packages/engine/golden/`](packages/engine/golden/), a file for each golden dataset, and [`golden-tests.ts`](packages/engine/golden/lib/golden-tests.ts) lists what each one counts. `pnpm check` checks that list against the spec versions' pages, so that no spec version the engine counts names a golden dataset that isn't counted. [`golden-ballots.ts`](packages/engine/golden/lib/golden-ballots.ts) reads each golden dataset's ballot set from its file, once, and makes the golden poll that each spec version counts, for the golden tests, the [cross-checks](#cross-checks) and the script that times the [largest Senate state](#the-largest-senate-state). `pnpm check` tests it on small files written as the golden datasets' are.

Neither `pnpm check` nor CI runs the golden tests themselves, since their files run to hundreds of megabytes and none is committed. `pnpm test:golden` runs them all, and Vitest's filter picks some, such as `pnpm test:golden -t NT` for the Northern Territory's Senate count. The largest, New South Wales's, takes under a minute and about 3 GB of memory, so each file of golden tests runs in a process of its own, with a 4 GB heap. A pull request runs them before it goes ready whenever it changes what they check ([Pull requests](#pull-requests)), and so does each roadmap phase's release task, on `main`, as the maintainer's [release process](docs/agents/issue-tracker.md#phases) says.

- **Where the files are kept:** in `polled-answer/golden-datasets` in your cache folder, `$XDG_CACHE_HOME` or `~/.cache`, a folder for each golden dataset. `POLLED_ANSWER_GOLDEN_DATASETS` names another folder.
- **Fetching:** a file that isn't there is fetched from the URL its golden dataset's Files table gives, about 175 MB in all, and kept only once its size and SHA-256 are the ones the table gives. Each run checks every file again before reading it.
- **A file that fails its check** fails its golden test, and is left where it is. A golden dataset's files never change, so find out where it came from before removing it.
- **A source that refuses:** some sources refuse some networks, such as a VPN's, or a request repeated soon after another, as the AEC's results site does. The test then fails, naming the file and the folder to save it in. Download it from another network, or in a browser, and save it there. It's checked like any other.

## Property tests

A property test counts polls that [fast-check](https://fast-check.dev/) generates, and checks something that every one of those counts has to get right. In this section, a property is what such a test checks. It's not a voting criterion, which the [glossary](GLOSSARY.md) avoids calling a property. The engine's property tests are in [`packages/engine/properties/`](packages/engine/properties/), and `pnpm test` runs them, as `pnpm check` and CI do.

- **Counting:** [`counting.ts`](packages/engine/testing/counting.ts) counts each poll and checks its trace against the trace's schema, as it does for the spec versions' worked examples and the golden tests. Two properties count polls another way: the grouping property, with the spec version's own count, which gives the trace's events but no trace, and the property of chances, which needs only the options that each of many counts elects.
- **The polls:** [`polls.ts`](packages/engine/properties/lib/polls.ts) generates polls under each spec version the engine counts, with parameters drawn from their whole range, such as a `marked` that limits how many options a ballot marks. Its own test checks that `checkBallot` accepts every ballot it makes. A spec version the engine starts counting doesn't type-check until it has polls there.
- **What every count keeps:** ballot order never changes a count, and nor does grouping identical ballots, which the test compares with giving the spec version's count each ballot in a group of its own. A count breaks ties only at the tie-break points that its spec version declares ([`counts.spec.ts`](packages/engine/properties/counts.spec.ts)).
- **Chances:** each option's [chance](GLOSSARY.md#counting) is the share of lot orders that elect it, which the test finds by counting each poll, of up to 4 options, under every one of them ([`chances.spec.ts`](packages/engine/properties/chances.spec.ts)).
- **The voting criteria:** each voting criterion that a counted spec version's voting method passes, as its catalogue entry lists it, has a property in [`criteria.spec.ts`](packages/engine/properties/criteria.spec.ts). It counts polls whose voters each cast a sincere ballot, as [voting criteria](docs/methods/criteria.md) take them, with any lot order, so that every way of breaking a tie is checked. A spec version whose voting method passes a criterion with no property there fails the test, until the property is written and its sincere polls are generated.
- **Each voting method's own:** [`methods.spec.ts`](packages/engine/properties/methods.spec.ts) checks parts of some counts against what their spec versions say, worked out another way, such as Schulze's strengths by trying every path.

## Cross-checks

A cross-check counts the same polls with the engine and with an independent implementation of their voting method, and compares what the two give ([glossary](GLOSSARY.md)). [Cross-checks](docs/methods/cross-checks.md) says which implementation each spec version the engine counts is compared with, what's compared, and each difference in their rules that the comparison allows for. They're in [`packages/engine/cross-checks/`](packages/engine/cross-checks/), a file for each implementation.

`pnpm check` doesn't run them, since they need a container engine. [CI](#cross-checks-in-ci) runs the generated polls' alone, since it doesn't have the golden datasets' files. `pnpm test:cross-checks` runs them all, and Vitest's filter picks some, such as `pnpm test:cross-checks -t schulze/1`, `-t NT` for the Northern Territory's Senate poll, or `-t generated` for the generated polls. A pull request runs them all before it goes ready whenever it changes what they check ([Pull requests](#pull-requests)), and so does each roadmap phase's release task, on `main`, as the maintainer's [release process](docs/agents/issue-tracker.md#phases) says.

- **What they count:** the golden polls that the [golden tests](#golden-tests) count, and 1,000 of the property tests' polls under each spec version the engine counts, with 1,000 of their sincere polls where it has them.
- **Containers:** each implementation runs in a container, built from the `Containerfile` in its folder of [`images/`](packages/engine/cross-checks/images/), which pins everything it installs. `DOCKER` names the program that builds and runs them, `docker` unless it's set, so `DOCKER=podman pnpm test:cross-checks` runs them with Podman. Each run builds the images, and the first build fetches about 1 GB and takes a few minutes. Later builds come from the build cache, unless a `Containerfile` changes. A build that takes more than an hour, or a container that runs for more than 20 minutes, is stopped, and its cross-check fails.
- **The seed:** each run by hand draws the polls from a seed of its own, and prints it with a summary of how fully each spec version's polls were compared. `POLLED_ANSWER_CROSS_CHECK_SEED` repeats a run's seed. A spec version whose polls differ fails, showing the first five of them as JSON, with their differences.
- **A difference:** each one is a mistake, in the engine or in the implementation, or a difference in their rules. A mistake in the engine is fixed. One in the implementation, or a difference in their rules, is written on the page, and the comparison allows for it. One that the spec version seems to get wrong gets a ticket of its own.
- **A spec version the engine starts counting** doesn't type-check until [`comparisons.ts`](packages/engine/cross-checks/lib/comparisons.ts) compares it, and fails a unit test until the page has a section on it.
- **A newer version of an implementation** is a change of its own: pin it, run the cross-checks under several seeds, and update the page.

### Cross-checks in CI

CI runs the generated polls' cross-checks on Linux, for every pull request and every push to `main`, in a check of its own that a pull request must pass to merge ([`ci.yml`](.github/workflows/ci.yml)). It picks them by the word "generated" in their titles.

- **On a pull request,** the seed is always 1, so each one counts the same polls, and a difference comes from what it changed. `POLLED_ANSWER_CROSS_CHECK_SEED=1 pnpm test:cross-checks -t generated` repeats the run.
- **On `main`,** each push has a seed of its own, taken from its commit, so new polls keep being tried. A difference there may be an old mistake that no poll had shown before. Repeat it with the seed that the job's log gives. It's fixed in a pull request of its own. Only [package releases](#tagging-a-package-release) wait for the fix, unless seed 1 finds it too, or a release has merged and isn't tagged yet, when no other pull request merges until it is.
- **When an image doesn't build,** the change may not be the cause, since a build fetches from several hosts. CI gives each build a few tries. If they all fail, re-run the job once. If `main`'s latest run fails too, that's fixed first, in a pull request of its own, and the check stays required meanwhile, so other pull requests wait for the fix.

## Container test

The container test builds the API's image and starts it with [`compose.yml`](compose.yml), as an [operator](docs/deployment.md) does, then checks what `pnpm check` can't: that the image holds everything the API needs and nothing it doesn't, that the API answers and counts with the container locked down, that it takes each request's address from the proxies it trusts, and that stopping it lets a running count finish. It's in [`packages/api/container/`](packages/api/container/).

`pnpm check` doesn't run it, since it needs a container engine. CI does, for every pull request and every push to `main`, in a check of its own that a pull request must pass to merge ([`ci.yml`](.github/workflows/ci.yml)). So a [release PR](#the-release-pr) and the merge commit it's tagged from are both tested, and a package release needs no run by hand. CI runs it on Linux alone, since Windows's runners run only Windows containers and macOS's have no container engine. To run it yourself, `pnpm test:container` takes about a minute, or `DOCKER=podman pnpm test:container` with Podman. Stop any deployment of your own on the same computer first, since both use the network range that `compose.yml` fixes.

The test can fail when a change didn't cause it, because each build takes the newest Node 26 image, as an operator's does, and fetches packages. CI fetches Node's image with a few tries before the test, since Docker Hub sometimes refuses a pull for a while. For any other failure that a change didn't seem to cause, re-run the job once. If `main`'s latest run fails it too, `main`'s image is broken. That's fixed first, in a pull request of its own, and the check stays required meanwhile, so other pull requests wait for the fix.

The image has no build step: Node runs the TypeScript as it is. It refuses to for a file under `node_modules`, so the image keeps the workspace's layout. When the API starts to depend on another of the repository's packages, add it to the [`Dockerfile`](Dockerfile) and to [`.dockerignore`](.dockerignore), which lists what an image may hold.

## Performance targets

[Phase 3](docs/roadmap.md#phase-3-tally-engine) ends when the engine meets two targets, which can be revised: it counts the largest Senate state in under 5 minutes on the production server, and it runs in a browser on polls of up to 100,000 ballots. What measures them is in [`packages/engine/performance/`](packages/engine/performance/). Its script and its page time each count with the clock, so they're outside the engine's [rules](packages/engine/README.md#rules), as the golden tests are, but the random polls the page counts keep to them. A measurement's results go in the pull request or ticket it was made for, with the commit and the machine, rather than here, where they'd go stale.

### The largest Senate state

<!-- The AEC's file names. -->
<!-- cspell:ignore formalpreferences -->

New South Wales, the largest state in the [Senate's golden dataset](docs/methods/datasets.md#australian-senate-election-2025), counts in under 5 minutes, timed from the state's zip to the result: reading its formal preferences and converting each ballot paper, then counting the golden poll they make. Checking the count against the AEC's is the golden test's job, so it isn't timed.

`pnpm performance:senate <zip>` times it, given a state's formal preferences zip, such as `~/.cache/polled-answer/golden-datasets/australian-senate-election-2025/aec-senate-formalpreferences-31496-NSW.zip`, which `pnpm test:golden -t NSW` fetches ([Golden tests](#golden-tests)). It prints the machine, the poll, each part's time, the total and whether it's under 5 minutes, the peak memory, and the options elected, which should be those that `au-stv-senate`'s spec version gives the state ([Golden datasets](docs/methods/specs/au-stv-senate/1.md#golden-datasets)). New South Wales peaks at about 2 GB.

On a server without a checkout, such as the production server, it runs in Docker from a copy of the engine's files, with no install: it reaches only Node's built-in modules and the engine's own files, and Node strips their types. A test in `pnpm check` fails if it loads a file that the archive below leaves out.

1. From the repository's root, archive the files it reaches:

    ```sh
    git archive --output=engine.tar HEAD packages/engine/package.json packages/engine/src packages/engine/golden/lib packages/engine/performance
    ```

2. Copy `engine.tar` and the state's zip to a new folder on the server, and in it run `tar -xf engine.tar`.
3. Check with `free -m` that the server has 3 GB to spare, then, in the folder, count the state in `node:26-alpine`. The memory limit keeps the count from pushing the server's services into swap: past it, Docker stops the count instead. Node's heap is set below the limit, so that Node, rather than Docker, says when the count needs more.

    ```sh
    docker run --rm --memory 3g --memory-swap 3g -v "$PWD:/work:ro" -w /work node:26-alpine \
      node --max-old-space-size=2560 packages/engine/performance/senate.ts aec-senate-formalpreferences-31496-NSW.zip
    ```

4. Remove the folder, and the `node:26-alpine` image if the run pulled it.

### A browser

Each voting method the engine counts counts a poll of 100,000 random ballots with 30 options in under 10 seconds, the slowest of three counts, in current Chromium and Firefox, and on a phone. Each ballot marks a random number of options in a random order, so almost no two are the same, and grouping identical ballots saves a count almost nothing: they're harder to count than a real poll's ballots. The random numbers start from the same value every time, so every measurement counts the same ballots ([`random-polls.ts`](packages/engine/performance/lib/random-polls.ts)).

`pnpm performance:browser` builds the page that measures it and serves it, on your machine and to its network. Open the address it prints, `http://localhost:4173/`, or from a phone on the same network, the network address. The page's worker counts each poll, and the page shows each count's time and, at the target's size, whether the target is met. `?ballots=` and `?options=` change the polls' size, such as `?ballots=1000&options=5`. The server prints each line the page shows, so a phone's measurements reach the terminal. A firewall or a VPN on your machine can keep a phone from reaching it.

## The design system

The website's pages are built from [`packages/design-system`](packages/design-system/README.md), which says what's in it and how to change it. Its [brand book](packages/design-system/brand-book.md) has the rules that keep a page accessible, and stop it favouring an option or a voting method. `pnpm check:design-system` checks what a script can, and review checks the rest.

`pnpm docs:design-system` opens its documentation in a browser, with [Storybook](https://storybook.js.org): the brand book, then a page for each component, with what it's for, an example to try, and its guidelines. A component in Svelte also has its props, from their doc comments. Storybook is only for whoever works on the pages, so it's published nowhere. It would report how it's used to its makers, and here it's told not to.

A component becomes a Svelte component when a page first needs more of it than a class, and until then its page shows its `example.html`. One in Svelte has, in its folder:

- `<Name>.svelte`, with an `@component` comment, after the licence's header, that says what its `README.md`'s first paragraph does;
- `<Name>.stories.svelte`, whose stories show it, the first with what's in `example.html`.

It renders the markup in `example.html`, which `components.spec.ts` checks, so what's reviewed in one is what a page gets from the other.

## The website

[`packages/website`](packages/website/README.md) holds the pages, and its README says how to run them.

### Svelte files

The same lint rules apply to a `.svelte` file in the website and in the design system ([`eslint/svelte.ts`](eslint/svelte.ts)). Its script keeps the rules that all code does, and its text keeps the [glossary's terms](#glossary-terms). It also has these of its own:

- **Props** are declared in an `interface Props`, and each has a doc comment.
- **No `<style>`, and no `style` attribute.** How something looks belongs in the design system's `components.css`. A page's content security policy refuses an inline style too.
- **The licence's header** is an HTML comment, the first thing in the file.

### Words

The maintainer writes every word on the website, and they're all in [`words.ts`](packages/website/src/words.ts). A change that needs new ones marks what it puts there with `placeholder()`, and the maintainer replaces it. `pnpm check:words` lists what's still to be written. It isn't part of `pnpm check`, so it holds up a deployment of the website, but not a pull request.

### Browser checks

`pnpm test:browser` builds the website and the design system's documentation, and checks them in Chromium, through [Playwright](https://playwright.dev). It opens every page of the website, every example in the design system and every Svelte component's stories, in light and dark, on a screen 320 pixels wide and one 1280 wide. The first run needs Playwright's browser, which this fetches:

```sh
pnpm --filter @polledanswer/website exec playwright install --only-shell chromium
```

It fails when:

- **a page or a component breaks a rule of WCAG 2.2 at level A or AA** that [axe](https://github.com/dequelabs/axe-core) can check, such as a button with no name, text too faint to read, or a target too small to press;
- **a page breaks what axe calls best practice,** such as a heading that skips a level. Most of it is about a whole page, so it isn't asked of a component's example;
- **anything scrolls sideways;**
- **a page logs an error,** which is what the browser does when the page breaks its content security policy, or asks any other site but the API for anything;
- **a page has no icon for the browser's tab,** or one that the browser can't draw;
- **the switch between light and dark** forgets the visitor's choice, or shows the page in the wrong colours first;
- **a scenario's winners aren't the ones its file names,** in any of its ballot sets. The checks run the API's own code, and never call the one in production;
- **a visitor's ballots are lost,** such as when the API is busy or the page is loaded again, or are kept or sent anywhere they shouldn't be.

[`accessibility.spec.ts`](packages/website/browser/accessibility.spec.ts) proves the first three, on a page with one mistake at a time.

When axe can't tell, the check passes, and prints "Needs review" with what to look at and why. Most of them are text whose contrast it can't measure, such as a name over the highlighter or a score of one digit, and `pnpm check:design-system` covers those, since it knows which colours meet. Look at any other, and say in the pull request what you found.

`pnpm check` doesn't run them, since they need a browser. CI does, on Linux, for every pull request and every push to `main`, in a check of its own that a pull request must pass to merge ([`ci.yml`](.github/workflows/ci.yml)).

### Checks by hand

A script finds only some of what can go wrong, so whoever changes a page or a component also:

- **uses it with a keyboard alone,** and sees where the focus is throughout;
- **listens to it with a screen reader,** such as NVDA, VoiceOver or Orca;
- **makes the text twice as large** in the browser's settings, and looks for anything cut off or covered;
- **looks at it in high-contrast colours,** as Windows's contrast themes give, or Firefox's own colour settings.

The pull request says which of these were done, on what, and what they found.

## Changelogs

Each package whose version is past 0.0.0 has a `CHANGELOG.md`, as [the API](packages/api/CHANGELOG.md) does. A package at 0.0.0 has never been released, so the check doesn't require one. Its first PR with code starts one all the same, with an `## Unreleased` section, and review checks that. The website is never released, so it has none. A changelog is `# Changelog`, an introduction, then an `## Unreleased` section when changes are waiting for the next package release, then a section for each version, newest first:

- Each `##` heading is `Unreleased`, or the version alone, written `X.Y.Z`, such as `## 0.1.0`, with no `v`, date or link.
- `## Unreleased` comes first, once. A PR that changes a package lists its changes there, never under a version that's been released. A new export that only the package's own code uses needs no entry, even though it carries [`@since`](#versions).
- Each section lists its changes as list items. `###` headings, such as `### Fixed`, may group them. An `## Unreleased` with nothing in it is deleted.
- The package's version has a section, and no section is newer. So a [package release](#package-releases) renames `## Unreleased` to the version it bumps the package to. A prerelease, such as `1.1.0-rc.1`, has no section of its own: its changes go under the version it leads to, `1.1.0`.
- Once a version is [tagged](#tagging-a-package-release), its section never changes and is never deleted, even to fix a mistake in it. That covers its formatting as well as its words, such as a code span, or a blank line between items. The next version's section says what it left out or got wrong. Where its links lead, how its lines wrap and its HTML comments may still change, so that a doc it links to can move.

The package's version is the `version` in its `package.json`. It isn't the API's `/v1`, a voting method's spec version or a schema's version.

`pnpm check:changelogs` checks every package's changelog, and so does `pnpm check`. It compares each version's section with the one its tag holds, since a merge can change one without a conflict. A release PR renames `## Unreleased`, so when a branch that added a line there merges after it, Git puts the line under the version that was released. Move such a line to a new `## Unreleased` section. A package's own version may have no tag yet, as on a release PR, but the check fails when an earlier one's isn't in the clone, and says how to fetch it. [`scripts/lib/changelogs.ts`](scripts/lib/changelogs.ts) has the rules.

## Package releases

A package release gives a package a new version, by the rules in [versioning](docs/versioning.md#version-numbers). Each package is versioned on its own. The repository's root package and the website are never released.

### When

- **At the end of each roadmap phase,** for each package whose changelog has an `## Unreleased` section. A change that needs no changelog entry, such as to a package's tests, doesn't make a package release. Phase 6 is the exception: it ends by bringing the API, the engine, the schemas and the verifier to [1.0.0](docs/versioning.md#what-100-means) together, whether or not each has changed. Each phase has a task for this in the maintainer's tracker, ranked last among its tasks, so its end isn't missed, as the maintainer's [release process](docs/agents/issue-tracker.md#phases) says. If a package has an `## Unreleased` section, or the phase is 6, whoever works the task raises a release PR.
- **In between,** whenever the maintainer asks for one, such as before deploying. It gets a task in the maintainer's tracker too, whose closing includes [tagging](#tagging-a-package-release).

### The release PR

Before raising one, compare each `## Unreleased` section it will release with what has changed in the package since its last tag, since only a person can tell whether the section says it all:

```sh
git diff "@polledanswer/api@0.2.0" -- packages/api
```

Correct a section that leaves something out, or gets something wrong, in the release PR's first commit, on its own.

One release PR releases each package it bumps. Apart from such a correction, it changes nothing but these:

1. Bump the package's `version` in its `package.json`. A package at 0.0.0 becomes 0.1.0, except in phase 6's release, which makes the four that it brings together 1.0.0.
2. Rename its changelog's `## Unreleased` section to the new version (see [Changelogs](#changelogs)). A package that reaches 1.0.0 with nothing unreleased gets a section that says nothing has changed since the version before it.
3. Replace each `@since Unreleased` in the package with the new version, as [Versions](#versions) says. `pnpm check` fails on any that's left, until the version is tagged.
4. For the API, regenerate the OpenAPI document, whose `info.version` is the package's version: `pnpm --filter @polledanswer/api gen:openapi`.
5. For the engine, put its new version in each `engineVersion` of the responses that the README shows under [Counting ballots](README.md#counting-ballots) and [Showing how much a result depended on the lot order](README.md#showing-how-much-a-result-depended-on-the-lot-order). `pnpm check` fails until it's there, since it sends the README's requests to the API and compares the responses.
6. At a package's first release, give every export in it `@since` with that version, as [Versions](#versions) requires.

The maintainer merges it once CI passes with its branch up to date with `main`, so that the merge commit holds only what was checked. CI checks a pull request as merged with `main`, but doesn't run again when `main` moves, so if it moves before the merge, update the branch.

A package release of `@polledanswer/schemas` [publishes](docs/versioning.md#schema-versions) each schema version it's the first to hold, and nothing in that version's JSON file can change afterwards, not even a description. So before the release PR is raised, review the whole file, not only what changed last, against the code that writes what it describes and the docs that code follows. Fix what the review finds first, in a PR of its own.

Prereleases, such as `1.1.0-rc.1`, aren't used yet. How a release PR handles one is worked out when one is first needed.

The API's 0.1.0 came before release PRs, so the PR that set them up released it, at the end of phase 1, with no version to bump.

### Tagging a package release

Once the release PR merges, and CI passes on the merge commit, whoever closes its task tags that commit for each package it released, with an annotated tag named `<package name>@<version>`, and pushes the tags:

```sh
git tag -a @polledanswer/api@0.2.0 <merge commit> -m "@polledanswer/api 0.2.0"
git push origin @polledanswer/api@0.2.0
```

Nothing else merges between the release PR and its tags, apart from a fix that the release needs. Until a version is tagged, there's nothing to compare its [changelog's section](#changelogs) with, so another branch's change could merge into it unseen.

The [cross-checks](#cross-checks-in-ci) can fail on the merge commit when they passed on the release PR, since `main` counts new polls. Re-running them counts the same ones, so the difference is fixed first, in a pull request of its own. Until a version is tagged it hasn't been released, so a fix that changes the package goes under that version in its changelog, not under `## Unreleased`. The fix's merge commit is then tagged in place of the release PR's, once CI passes on it. A security fix's release doesn't wait for a difference that the fix didn't cause: its merge commit is tagged once every other check passes, as [SECURITY](SECURITY.md#what-happens-next) promises.

A tag is never moved or deleted ([ADR 0011](docs/adr/0011-packages-versioned-independently-and-tagged.md)). A mistake in a package release is fixed by the next one.

## Portability

The tooling runs on Linux, Windows and macOS, and these rules keep it portable. CI runs it on all three ([Supported platforms](#supported-platforms)), but on a fresh clone, so it can't see everything they cover, such as a file that an editor saved with other line endings. Review holds code to them too:

- **Paths.** A path the tooling compares, matches or prints uses `/`. `path.join` and `path.relative` use `\` on Windows, so pass what they give through `toPosix`, and compare two files with `isSamePath`, which ignores case on Windows, as the file system there does, so `c:` matches `C:`. Both are in [`workspace.ts`](scripts/lib/workspace.ts). Turn a `file:` URL into a path with `fileURLToPath`, never from its `pathname`.
- **Line endings.** [`.gitattributes`](.gitattributes) checks files out with LF, but an editor can save one with CRLF, and the pre-commit hook lints it before Prettier fixes it. Split text into lines with `/\r?\n/v`, and match a line's end with `\r?\n`.
- **Byte-order marks.** [`.editorconfig`](.editorconfig) asks for UTF-8 without one, but an editor that ignores it can start a file with a byte-order mark, and Prettier keeps it. The Markdown parser leaves it out of its offsets, and `JSON.parse` fails on it, so use `readText` to read a text file you parse, and pass text from anywhere else, such as Git's output, through `withoutByteOrderMark`. Both are in [`workspace.ts`](scripts/lib/workspace.ts). JSON that others read, such as the files in `docs/methods/`, the schemas and `openapi.json`, may not start with one at all, since their parsers can fail on it too, and lint says so ([`json-plugin.ts`](eslint/json-plugin.ts)).
- **Child processes.** Run a package's tool with `process.execPath` and the path of its JavaScript, as [`check-types.ts`](scripts/check-types.ts) runs `tsc`. On Windows, a bin on the PATH is a `.cmd` shim, which `spawn` can't start without a shell, and a shell doesn't escape arguments.
- **Signals.** Windows can't send another process a signal, so a spec that does skips Windows, and says why.
- **Coverage.** The tests must cover all of the code on every platform, so a branch that only one platform reaches fails CI on the others. Write the code without the branch, or take what differs as a parameter, so that the tests can reach it everywhere.
