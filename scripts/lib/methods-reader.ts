// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { globSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { mainHistory } from './git.ts';
import type { BaseFiles, MethodsFiles } from './methods.ts';
import { readText, toPosix, withoutByteOrderMark } from './workspace.ts';

/**
Reads docs/ where this branch left the main branch.
@param root - The repository's root.
@returns The files there, or why they can't be read, as a sentence that says what to do.
@throws An {@link Error} with what Git says when it finds the commit and can't read it.
*/
function baseFiles(root: string): BaseFiles | string {
	const history = mainHistory(root);
	if (typeof history === 'string') {
		return history;
	}
	const { base } = history;
	return {
		files: base.list('docs'),
		read: (file) => {
			const text = base.read(file)?.toString();
			return text === undefined ? undefined : withoutByteOrderMark(text);
		},
	};
}

/**
Gives the checks of docs/methods/ the repository's files (scripts/lib/methods.ts, scripts/lib/scenarios.ts, scripts/lib/served-files.ts), with Git's copies where this branch left the main branch, `origin/main` or else `main`.
@param root - The repository's root, an absolute path.
@returns The files, each read only when it's asked for.
@throws An {@link Error} with what Git says when it can't read where the branch left the main branch.
@example
```ts
const files = methodsFilesIn(process.cwd());
const family = files.read('docs/methods/families/stv.json'); // '{ "name": "Single transferable vote" }\n'
```
*/
export function methodsFilesIn(root: string): MethodsFiles {
	return {
		list: (directory) => {
			const full = path.join(root, directory);
			return statSync(full, { throwIfNoEntry: false })?.isDirectory() === true
				? readdirSync(full, { withFileTypes: true })
				: [];
		},
		read: (file) => {
			const full = path.join(root, file);
			return statSync(full, { throwIfNoEntry: false })?.isFile() === true
				? readText(full)
				: undefined;
		},
		pages: globSync('docs/**/*.md', { cwd: root }).map((page) => toPosix(page)),
		root,
		base: baseFiles(root),
	};
}
