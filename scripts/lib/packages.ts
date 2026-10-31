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
