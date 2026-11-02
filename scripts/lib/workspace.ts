// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { includeIgnoreFile } from 'eslint/config';

/** Every JavaScript and TypeScript extension that ESLint and typescript-eslint lint by default, as a glob. */
export const codeExtensions = '{js,mjs,cjs,ts,mts,cts}';

/** Specs, as a glob from the root: code that needs no doc comments. */
export const specs = `**/*.spec.${codeExtensions}`;

/** Lint's fixtures, as a glob from the root: code that breaks its rules on purpose, so nothing checks it. */
export const lintFixtures = 'eslint/fixtures/**';

/**
Lists the workspace's packages: each folder in `packages` that holds a package.json. Anything else
there isn't one, such as macOS's `.DS_Store`, or a folder a branch switch left behind holding only
ignored files.
@param root - The repository's root.
@returns Each package's folder name, in order.
@example
```ts
workspacePackages('.'); // ['api', 'engine', 'verifier']
```
*/
export function workspacePackages(root: string): string[] {
	const packages = path.join(root, 'packages');
	return readdirSync(packages)
		.filter((name) => existsSync(path.join(packages, name, 'package.json')))
		.toSorted((a, b) => a.localeCompare(b));
}

/**
Reads a package's version from its package.json.
@param directory - Where the package's package.json is, such as `packages/api`.
@returns Its `version`, or nothing (`''`) when it has none.
@example
```ts
packageVersion('.'); // '0.0.0'
```
*/
export function packageVersion(directory: string): string {
	const manifest = readFileSync(path.join(directory, 'package.json'), 'utf8');
	const { version } = JSON.parse(manifest) as { readonly version?: unknown };
	return typeof version === 'string' ? version : '';
}

/** Some directories whose files need doc comments, and the package whose version they go by. */
export interface DocumentedDirectories {
	/** The directory whose package.json versions them, such as `packages/api`, or `.` for the root. */
	readonly versionedBy: string;
	/** The directories, from the root, such as `packages/api/src`. */
	readonly directories: readonly string[];
}

/**
Lists where doc comments are required and checked: the repository's own tooling, which goes by the
root's version, and each package's `src` and `scripts`, which go by the package's.
@param root - The repository's root.
@returns The tooling's directories, then each package's.
@example
```ts
documentedDirectories('.'); // [{ versionedBy: '.', directories: ['eslint', 'scripts'] }, { versionedBy: 'packages/api', directories: ['packages/api/src', 'packages/api/scripts'] }, …]
```
*/
export function documentedDirectories(root: string): DocumentedDirectories[] {
	return [
		{ versionedBy: '.', directories: ['eslint', 'scripts'] },
		...workspacePackages(root).map((name) => {
			return {
				versionedBy: `packages/${name}`,
				directories: [`packages/${name}/src`, `packages/${name}/scripts`],
			};
		}),
	];
}

/** A file whose doc comments are checked. */
export interface DocumentedFile {
	/** The file, from the root. */
	readonly file: string;
	/** The documented directory it's in, such as `packages/api/src`. */
	readonly directory: string;
	/** The directory whose package.json versions it, such as `packages/api`, or `.` for the root. */
	readonly versionedBy: string;
}

// Whether ignore globs, as ESLint reads them from .gitignore, leave out a file: the last one that
// matches it or a folder it's in decides, and a `!` one brings it back.
function isIgnored(file: string, ignores: readonly string[]): boolean {
	let isLeftOut = false;
	for (const ignore of ignores) {
		const glob = ignore.replace(/^!/v, '');
		if (path.matchesGlob(file, glob) || path.matchesGlob(file, `${glob}/**`)) {
			isLeftOut = !ignore.startsWith('!');
		}
	}
	return isLeftOut;
}

/**
Lists the files whose doc comments are checked, as lint finds them: the code in each documented
directory, leaving out specs, lint's fixtures and what the root's .gitignore ignores.
@param root - The repository's root.
@returns Each file, by directory and then by name, with its directory and what versions it.
@example
```ts
const hasPort = documentedFilesIn('.').some(({ file }) => file === 'packages/api/src/port.ts'); // true
```
*/
export function documentedFilesIn(root: string): DocumentedFile[] {
	const gitignore = path.resolve(root, '.gitignore');
	const ignores = [specs, lintFixtures];
	if (existsSync(gitignore)) {
		const imported = includeIgnoreFile(gitignore).ignores;
		assert.ok(imported !== undefined);
		ignores.push(...imported);
	}
	return documentedDirectories(root).flatMap(({ versionedBy, directories }) => {
		return directories.flatMap((directory) => {
			return globSync(`${directory}/**/*.${codeExtensions}`, { cwd: root })
				.filter((file) => !isIgnored(file, ignores))
				.toSorted((a, b) => a.localeCompare(b))
				.map((file) => ({ file, directory, versionedBy }));
		});
	});
}
