// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a file in docs/methods/ breaks its rules (scripts/lib/methods.ts): the ballot types, the tie-break framework, the templates, the families, the voting criteria, the reference list, the catalogue entries and their spec versions. A merged version is compared with Git's copy where this branch left the main branch, origin/main or else main, so that it never changes, and so is each catalogue entry and page in docs/ that cites a reference, so that it doesn't come to cite another work.

import { globSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { mainHistory } from './lib/git.ts';
import { methodsViolations, type BaseFiles } from './lib/methods.ts';
import { readText, toPosix, withoutByteOrderMark } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');

/**
Reads docs/ where this branch left the main branch.
@returns The files there, or why they can't be read, as a sentence that says what to do.
@throws An {@link Error} with what Git says when it finds the commit and can't read it.
*/
function baseFiles(): BaseFiles | string {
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

const violations = methodsViolations({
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
	base: baseFiles(),
});
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
