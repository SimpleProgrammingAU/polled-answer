// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { existsSync, readdirSync } from 'node:fs';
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
