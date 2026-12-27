// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The pnpm workspace's layout: its packages, where doc comments are checked, what versions and type-checks the code there, and what nothing checks. Lint, the examples check, the type check and TypeDoc read it here, so they find the same files. It also holds the helpers that keep the tooling portable, reading paths and text the same way on every platform (CONTRIBUTING.md, "Portability").

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { globalIgnores, includeIgnoreFile } from 'eslint/config';

// Every JavaScript and TypeScript extension that ESLint and typescript-eslint lint by default.
const codeExtensions = '{js,mjs,cjs,ts,mts,cts}';

/** Every JavaScript and TypeScript file, as a glob from the root. */
export const code = `**/*.${codeExtensions}`;

/** Every Svelte component and page, as a glob from the root. */
export const svelteFiles = '**/*.svelte';

/** Every spec, as a glob from the root. */
export const specs = `**/*.spec.${codeExtensions}`;

/**
What each `@example`'s code is named after, as a file of its own: `<file>/<n>_jsdoc-example.ts`, for
the file's `n`th example. Lint's examples processor lints it under that name, and the examples check
type-checks and runs it there (scripts/lib/examples.ts).
*/
export const exampleFileName = 'jsdoc-example.ts';

/** Each `@example`'s code, as a glob from the root. */
export const exampleCode = `**/*_${exampleFileName}`;

/** Code that needs no doc comments, as globs from the root: specs, and each `@example`'s code. */
export const undocumented: readonly string[] = [specs, exampleCode];

// Lint's fixtures, which break its rules on purpose, such as the determinism rules for
// eslint/determinism.spec.ts to lint, so nothing checks them.
const lintFixtures = 'eslint/fixtures/**';

// The repository's own tooling, which goes by the root's version and tsconfig.
const tooling = ['eslint', 'scripts'];

/**
Makes a glob for the code in a directory.
@param directory - The directory, from the root, such as `packages/engine`.
@returns The glob, from the root.
@example
```ts
import path from 'node:path';
path.matchesGlob('packages/engine/src/tally.ts', codeIn('packages/engine')); // true
```
*/
export function codeIn(directory: string): string {
	return `${directory}/${code}`;
}

/**
Writes a path with `/` between its segments, as the tooling compares and prints paths on every
platform. On Windows, `path` joins and relates paths with `\`.
@param file - The path, as `path.join` or `path.relative` gives it.
@returns The path, with `/`.
@example
```ts
import path from 'node:path';
toPosix(path.join('packages', 'api', 'tsconfig.json')); // 'packages/api/tsconfig.json'
```
*/
export function toPosix(file: string): string {
	return file.split(path.sep).join('/');
}

/**
Says whether two paths are the same, as `path.relative` compares them: on Windows, whatever their
separators and the case of their letters, since an editor can name the drive `c:` where the command
line names it `C:`. It compares the paths, not the files, so it doesn't follow a symbolic link, and
on macOS it tells letters' case apart.
@param a - One path.
@param b - The other.
@returns Whether they're the same.
@example
```ts
isSamePath('docs/adr', 'docs/./adr'); // true
```
*/
export function isSamePath(a: string, b: string): boolean {
	return path.relative(a, b) === '';
}

// The byte-order marks a text can start with, however many.
const leadingByteOrderMarks = new RegExp(`^${String.fromCodePoint(0xfe_ff)}+`, 'v');

/**
Drops the byte-order mark an editor can start a UTF-8 file with, which Prettier keeps, and any more
after it. The Markdown parser leaves a leading mark out of its offsets, so a heading read from the
text with it would start a character early, and `JSON.parse` fails on one. Lint drops two, since
ESLint drops one and its Markdown parser the next, so dropping them all reads a file's headings as
lint does. A mark after the text's first character stays.
@param text - The text, such as a file's as Git gives it.
@returns The text, without a mark at its start.
@example
```ts
withoutByteOrderMark(`${String.fromCodePoint(0xfe_ff)}# Changelog\n`); // '# Changelog\n'
```
*/
export function withoutByteOrderMark(text: string): string {
	return text.replace(leadingByteOrderMarks, '');
}

/**
Reads a text file as UTF-8, without the byte-order marks an editor can start it with
({@link withoutByteOrderMark}). The tooling reads every text file it parses itself this way
(CONTRIBUTING.md, "Portability"). TypeScript reads tsconfigs, and ESLint the files it lints, and
both drop the mark themselves.
@param file - The file's path.
@returns Its text.
@example
```ts
readText('package.json').startsWith('{'); // true
```
*/
export function readText(file: string): string {
	return withoutByteOrderMark(readFileSync(file, 'utf8'));
}

/**
Lists the workspace's packages: each folder in `packages` that holds a package.json. Anything else
there isn't one, such as macOS's `.DS_Store`, or a folder a branch switch left behind holding only
ignored files.
@param root - The repository's root.
@returns Each package's folder name, in order.
@example
```ts
workspacePackages('.'); // ['api', 'design-system', 'engine', 'schemas', 'verifier', 'website']
```
*/
export function workspacePackages(root: string): string[] {
	const packages = path.join(root, 'packages');
	return readdirSync(packages)
		.filter((name) => existsSync(path.join(packages, name, 'package.json')))
		.toSorted((a, b) => a.localeCompare(b));
}

/**
Reads the version in a package.json's text, such as one from Git's history.
@param manifest - The package.json's text, without a byte-order mark, as {@link readText} reads it.
@returns Its `version`, or nothing (`''`) when it has none.
@throws A {@link SyntaxError} when the text isn't JSON.
@example
```ts
manifestVersion('{ "version": "0.1.0" }'); // '0.1.0'
```
*/
export function manifestVersion(manifest: string): string {
	return manifestField(manifest, 'version');
}

// Reads a field that holds text from a package.json's text, or nothing (`''`) when it doesn't.
function manifestField(manifest: string, field: 'name' | 'version'): string {
	const value = (JSON.parse(manifest) as Readonly<Record<string, unknown>>)[field];
	return typeof value === 'string' ? value : '';
}

/**
Reads a package's version from its package.json.
@param directory - Where the package's package.json is, such as `packages/api`.
@returns Its `version`, or nothing (`''`) when it has none.
@throws A {@link SyntaxError} when the package.json isn't JSON.
@example
```ts
packageVersion('.'); // '0.0.0'
```
*/
export function packageVersion(directory: string): string {
	return manifestVersion(readText(path.join(directory, 'package.json')));
}

/**
Reads a package's name from its package.json, which its releases' tags start with (ADR 0011).
@param directory - Where the package's package.json is, such as `packages/api`.
@returns Its `name`, or nothing (`''`) when it has none.
@throws A {@link SyntaxError} when the package.json isn't JSON.
@example
```ts
packageName('.'); // 'polled-answer'
```
*/
export function packageName(directory: string): string {
	return manifestField(readText(path.join(directory, 'package.json')), 'name');
}

/**
Reads a package's changelog (CONTRIBUTING.md, "Changelogs"), with {@link readText}.
@param directory - Where the package's CHANGELOG.md would be, such as `packages/api`.
@returns Its text, or nothing when the package has none, as the repository's root package doesn't.
@example
```ts
packageChangelog('.'); // undefined
```
*/
export function packageChangelog(directory: string): string | undefined {
	const changelog = path.join(directory, 'CHANGELOG.md');
	return existsSync(changelog) ? readText(changelog) : undefined;
}

// Whether a package has sources yet. One without a `src` has nothing to document, or to type-check
// on their own.
function hasSources(directory: string): boolean {
	return existsSync(path.join(directory, 'src'));
}

/**
Lists the packages that have sources, in a `src`, which TypeDoc documents.
@param root - The repository's root.
@returns Each package's directory, from the root, in order.
@example
```ts
packagesWithSources('.'); // ['packages/api', 'packages/design-system', 'packages/engine', 'packages/schemas', 'packages/website']
```
*/
export function packagesWithSources(root: string): string[] {
	return workspacePackages(root)
		.map((name) => `packages/${name}`)
		.filter((directory) => hasSources(path.join(root, directory)));
}

/**
Lists the tsconfigs that type-check a package, or the repository's tooling from its root: its
tsconfig.json, then its tsconfig.src.json when it has one and a `src`. A tsconfig.src.json checks
the sources on their own, as the engine's does without Node's types, and would find no files before
there's a `src`.
@param directory - The package's directory, or the root.
@returns Each tsconfig, in `directory`.
@example
```ts
tsconfigsIn('packages/api'); // ['packages/api/tsconfig.json']
```
*/
export function tsconfigsIn(directory: string): [string, ...string[]] {
	const sources = path.join(directory, 'tsconfig.src.json');
	return [
		toPosix(path.join(directory, 'tsconfig.json')),
		...(existsSync(sources) && hasSources(directory) ? [toPosix(sources)] : []),
	];
}

/**
Lists what lint and the examples check leave out, as globs from the root: what the root's .gitignore
ignores, as ESLint reads it, then lint's fixtures, which break its rules on purpose.
@param root - The repository's root.
@returns The globs, in order, since a `!` one brings back what an earlier one left out.
@example
```ts
const last = ignored('.').at(-1); // 'eslint/fixtures/**'
```
*/
export function ignored(root: string): string[] {
	const gitignore = path.resolve(root, '.gitignore');
	if (!existsSync(gitignore)) {
		return [lintFixtures];
	}
	const imported = includeIgnoreFile(gitignore).ignores;
	assert.ok(imported !== undefined);
	return [...imported, lintFixtures];
}

// A directory whose code needs doc comments, from the root, with the package whose version it goes
// by and the tsconfig its examples are type-checked with.
interface DocumentedDirectory {
	readonly directory: string;
	readonly versionedBy: string;
	readonly tsconfig: string;
}

// The tsconfigs that type-check a package, or the tooling, from the root: the one for all its code,
// and the one for its sources, which is the same one unless it has a tsconfig.src.json.
function tsconfigsFrom(root: string, directory: string): { all: string; sources: string } {
	const [all, sources = all] = tsconfigsIn(path.join(root, directory));
	return {
		all: toPosix(path.relative(root, all)),
		sources: toPosix(path.relative(root, sources)),
	};
}

// The tooling's directories, then each package's sources and scripts. A package's sources go by its
// tsconfig.src.json when it's type-checked with one, and the rest by its tsconfig.json.
function documentedDirectoriesIn(root: string): DocumentedDirectory[] {
	const toolingTsconfig = tsconfigsFrom(root, '.').all;
	return [
		...tooling.map((directory) => ({ directory, versionedBy: '.', tsconfig: toolingTsconfig })),
		...workspacePackages(root).flatMap((name) => {
			const versionedBy = `packages/${name}`;
			const { all, sources } = tsconfigsFrom(root, versionedBy);
			return [
				{ directory: `${versionedBy}/src`, versionedBy, tsconfig: sources },
				{ directory: `${versionedBy}/scripts`, versionedBy, tsconfig: all },
			];
		}),
	];
}

/** Some code whose doc comments are checked, and the package whose version it goes by. */
export interface DocumentedCode {
	/** The directory whose package.json versions it, such as `packages/api`, or `.` for the root. */
	readonly versionedBy: string;
	/** Its directories, from the root, such as `packages/api/src`. One may not exist. */
	readonly directories: readonly string[];
	/** Globs for its directories' code, from the root, as {@link codeIn} makes them. */
	readonly files: readonly string[];
}

/**
Lists where doc comments are required and checked: the repository's own tooling, which goes by the
root's version, and each package's `src` and `scripts`, which go by the package's.
@param root - The repository's root.
@returns The tooling's code, then each package's.
@example
```ts
const versions = documentedCode('.').map(({ versionedBy }) => versionedBy); // ['.', 'packages/api', 'packages/design-system', 'packages/engine', 'packages/schemas', 'packages/verifier', 'packages/website']
```
*/
export function documentedCode(root: string): DocumentedCode[] {
	return Map.groupBy(documentedDirectoriesIn(root), ({ versionedBy }) => versionedBy)
		.entries()
		.map(([versionedBy, documented]) => {
			const directories = documented.map(({ directory }) => directory);
			return { versionedBy, directories, files: directories.map((each) => codeIn(each)) };
		})
		.toArray();
}

/** A file whose doc comments are checked. */
export interface DocumentedFile {
	/** The file, from the root. */
	readonly file: string;
	/** The tsconfig its examples are type-checked with, from the root. */
	readonly tsconfig: string;
}

/**
Lists every file in a directory and the directories in it, dotfiles included.
@param root - The repository's root.
@param directory - The directory's path from there, such as `packages/api/src`.
@returns Each file's path from the root, or none when there's no such directory.
@example
```ts
const hasPort = filesIn('.', 'packages/api/src').includes('packages/api/src/port.ts'); // true
```
*/
export function filesIn(root: string, directory: string): string[] {
	const absolute = path.join(root, directory);
	return existsSync(absolute)
		? readdirSync(absolute, { recursive: true, withFileTypes: true })
				.filter((entry) => entry.isFile())
				.map((entry) =>
					toPosix(path.relative(root, path.join(entry.parentPath, entry.name))),
				)
		: [];
}

/**
Lists the files whose doc comments are checked, as lint finds them. ESLint, given only
{@link documentedCode}'s globs, {@link ignored} and {@link undocumented}, says which files in each
documented directory it lints.
@param root - The repository's root.
@returns Each file, by directory and then by name, with the tsconfig its examples are checked with.
@example
```ts
const files = await documentedFilesIn('.');
const port = files.find(({ file }) => file === 'packages/api/src/port.ts'); // { file: 'packages/api/src/port.ts', tsconfig: 'packages/api/tsconfig.json' }
```
*/
export async function documentedFilesIn(root: string): Promise<DocumentedFile[]> {
	// Loaded only here, so what reads only the layout doesn't load ESLint.
	const { ESLint } = await import('eslint');
	const directories = documentedDirectoriesIn(root);
	const eslint = new ESLint({
		cwd: path.resolve(root),
		overrideConfigFile: true,
		// Undocumented code is ignored globally, since ESLint's own config matches every `.js`,
		// `.mjs` and `.cjs` file whatever a config's `ignores` leave out.
		overrideConfig: [
			globalIgnores([...ignored(root), ...undocumented]),
			{ files: directories.map(({ directory }) => codeIn(directory)) },
		],
	});
	const found = await Promise.all(
		directories.map(async ({ directory, tsconfig }) => {
			const files = filesIn(root, directory).toSorted((a, b) => a.localeCompare(b));
			const linted = await Promise.all(
				files.map(async (file) =>
					(await eslint.isPathIgnored(file)) ? [] : [{ file, tsconfig }],
				),
			);
			return linted.flat();
		}),
	);
	return found.flat();
}
