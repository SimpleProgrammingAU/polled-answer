// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a file in docs/methods/ breaks its rules (scripts/lib/methods.ts): the ballot types, the tie-break framework, the families, the voting criteria, the reference list and the catalogue entries.

import { globSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { methodsViolations } from './lib/methods.ts';
import { toPosix } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');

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
			? readFileSync(full, 'utf8')
			: undefined;
	},
	pages: globSync('docs/**/*.md', { cwd: root }).map((page) => toPosix(page)),
	root,
});
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
