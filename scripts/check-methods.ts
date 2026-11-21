// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a file in docs/methods/ breaks its rules (scripts/lib/methods.ts): the ballot types, the tie-break framework, the templates, the families, the voting criteria, the reference list, the catalogue entries and their spec versions. A merged version is compared with Git's copy where this branch left the main branch, origin/main or else main, so that it never changes.

import { execFileSync } from 'node:child_process';
import { globSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { methodsViolations, type BaseFiles } from './lib/methods.ts';
import { toPosix } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');

/**
Runs Git in the repository.
@param parts - Its arguments.
@returns What it printed, or nothing when it failed.
*/
function git(...parts: string[]): string | undefined {
	try {
		return execFileSync('git', parts, {
			cwd: root,
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'ignore'],
		});
	} catch {
		return undefined;
	}
}

/**
Finds where this branch left the main branch: the merge base of `HEAD` with `origin/main`, or with `main` when there's no `origin/main`.
@returns The files in docs/methods/ there, or nothing when there's no main branch, no merge base with it, or Git can't list the files there.
*/
function baseFiles(): BaseFiles | undefined {
	const main = ['origin/main', 'main'].find(
		(branch) => git('rev-parse', '--verify', '--quiet', branch) !== undefined,
	);
	const commit = main === undefined ? undefined : git('merge-base', 'HEAD', main)?.trim();
	if (commit === undefined) {
		return undefined;
	}
	const listed = git('ls-tree', '-r', '--name-only', commit, '--', 'docs/methods');
	if (listed === undefined) {
		return undefined;
	}
	return {
		files: listed.split(/\r?\n/v).filter((file) => file !== ''),
		read: (file) => git('show', `${commit}:${file}`),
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
			? readFileSync(full, 'utf8')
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
