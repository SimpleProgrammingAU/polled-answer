# Contributing

The conventions that lint and `pnpm check` hold the repository to. The [README](README.md#getting-set-up) says how to set up and run the checks.

## Doc comments

Every export has a doc comment, and so does every public member of an exported class or interface: its properties, methods, accessors and constructor. Members marked `private`, `protected` or `#name` need none, and neither do specs, `eslint/fixtures/` or config files.

These rules apply in `packages/*/src`, `packages/*/scripts`, `eslint` and `scripts`. There, every `/** … */` comment is checked as a doc comment, even on a helper that needn't have one. A note that isn't documentation is a `//` comment.

[`eslint.config.js`](eslint.config.js) sets the rules: eslint-plugin-jsdoc's, eslint-plugin-tsdoc's, and two local ones, [`version-tags`](eslint/version-tags.ts) and [`enum-tag`](eslint/enum-tag.ts). TypeDoc checks what lint can't (see [Generated docs](#generated-docs)).

### Layout

Doc comments are [TSDoc](https://tsdoc.org), with no `*` at the start of each line:

````ts
/**
Builds an error body.
@param code - What went wrong, for the client to branch on.
@param message - What went wrong, for a person to read.
@returns The body, ready to send.
@example
```ts
errorBody('not_found', 'No such poll.'); // { error: { code: 'not_found', message: 'No such poll.' } }
```
*/
````

- The description comes first, and says more than the name does: lint rejects one that only repeats it.
- Tags follow it, with no blank line before them. A comment with no tags can be one line: `/** … */`.
- [`tsdoc.json`](tsdoc.json) lists the tags allowed, which are TSDoc's and TypeDoc's. `@alias` isn't one.
- In prose, put `@` and braces inside backticks, as in `` `@fastify/swagger` ``. Otherwise TSDoc reads them as tags.
- A line that starts with `*` loses it, so list items start with `-`.

### Tags

| Tag                            | Where                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `@param name - …`              | One for each parameter, named as in the code, with a hyphen and a description.                   |
| `@typeParam Name - …`          | One for each type parameter, in the same way.                                                    |
| `@returns …`                   | On every function that returns a value, and never on one that returns `void` or `Promise<void>`. |
| `@throws A {@link Error} when` | On every function whose body throws (see [Errors](#errors)).                                     |
| `@example`                     | On every exported function and class (see [Examples](#examples)).                                |
| `@enum`                        | On an exported `as const` object whose values are all string or number literals.                 |
| `@since X.Y.Z`                 | From 1.0.0 (see [Versions](#versions)).                                                          |
| `@deprecated …`                | From 1.0.0 (see [Versions](#versions)).                                                          |

An arrow function in an exported constant counts as an exported function. `erasableSyntaxOnly` rules out TypeScript's `enum`s, so an `as const` object marked `@enum` is how an enumeration is written, and TypeDoc shows it as one.

#### Errors

Name the error with a link after an article: `@throws A {@link RangeError} when …`. TypeScript reads braces straight after `@throws` as a type, and TypeDoc then can't resolve a link to a built-in error. TypeDoc links `Error` and `RangeError` to MDN ([`typedoc.config.js`](typedoc.config.js)); map any other built-in error there before linking it.

Lint only sees `throw` statements in a function's own body. Document the errors that pass through from what it calls too; review checks those.

#### Examples

Each `@example` is one ` ```ts ` fence. It holds the call, with no imports, and its result as a comment where there is one:

```ts
portFrom({ PORT: '8080' }); // 8080
```

Lint checks the example as TypeScript, without type information. Each line must be a statement lint accepts, such as a call or a declaration. A bare `response.status;` fails `no-unused-expressions`, but `const { status } = response;` passes.

#### Versions

Below 1.0.0 a package's API can change freely, so lint rejects `@since` and `@deprecated`: change or delete the code instead. From 1.0.0:

- every exported declaration carries `@since X.Y.Z`, the version that added it, which is no newer than the package's own;
- a member added after its declaration carries its own `@since`, newer than its declaration's, and other members go by their declaration's;
- `@deprecated` says what to use instead, and `@typescript-eslint/no-deprecated` flags each use of the declaration.

Both tags document a package's API, so they belong only on exports and their public members. Lint reads each package's version from its `package.json`, so the bump to 1.0.0 fails lint until every export carries `@since 1.0.0`.

#### Links

No `{@link}` is required, but every one must resolve. A `Static<typeof X>` type alias beside a TypeBox schema links its schema:

```ts
/** A value {@link ErrorBody} accepts. */
export type ErrorBody = Static<typeof ErrorBody>;
```

### Generated docs

`pnpm docs` writes HTML docs to `dist/docs`, for every package with a `src`. [`typedoc.config.js`](typedoc.config.js) finds the packages, and each package's `typedoc.json`, like [the API's](packages/api/typedoc.json), says which files to document. A package that gains a `src` needs one.

`pnpm check` runs TypeDoc without output (`pnpm check:docs`). It fails on:

- an undocumented export or member, including a property of an exported object or schema, which takes a doc comment in the object literal;
- a link that doesn't resolve;
- an export whose type refers to something unexported.

TypeDoc runs on the root's TypeScript 6. TypeDoc 0.28 supports TypeScript up to 6.0, so the root stays on 6.0 until a TypeDoc release supports a newer version.
