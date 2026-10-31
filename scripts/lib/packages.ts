// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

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
packageVersion('packages/api'); // '0.1.0'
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
