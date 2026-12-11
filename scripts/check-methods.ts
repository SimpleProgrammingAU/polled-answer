// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a file in docs/methods/ breaks its rules (scripts/lib/methods.ts): the ballot types, the tie-break framework, the templates, the families, the voting criteria, the reference list, the catalogue entries and their spec versions. A merged version is compared with Git's copy where this branch left the main branch, origin/main or else main, so that it never changes, and so is each catalogue entry and page in docs/ that cites a reference, so that it doesn't come to cite another work.

import { execFileSync } from 'node:child_process';
import { globSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { methodsViolations, type BaseFiles } from './lib/methods.ts';
import { readText, toPosix, withoutByteOrderMark } from './lib/workspace.ts';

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
@returns The files in docs/ there, or why they can't be read, as a sentence that says what to do.
*/
function baseFiles(): BaseFiles | string {
	if (git('rev-parse', '--git-dir') === undefined) {
		return "Git can't read the repository here. Check that Git is installed, and that it trusts the directory, as git status shows.";
	}
	const main = ['origin/main', 'main'].find(
		(branch) => git('rev-parse', '--verify', '--quiet', branch) !== undefined,
	);
	if (main === undefined) {
		return "there's no origin/main or main. Fetch origin/main, or create main.";
	}
	const commit = git('merge-base', 'HEAD', main)?.trim();
	if (commit === undefined) {
		return `HEAD and ${main} share no history here, as in a shallow clone. Fetch the whole history, with git fetch --unshallow.`;
	}
	// Each name ends with a NUL, so that Git doesn't quote one with characters outside ASCII.
	const listed = git('ls-tree', '-r', '-z', '--name-only', commit, '--', 'docs');
	if (listed === undefined) {
		return `Git can't list docs at ${commit}, where HEAD left ${main}.`;
	}
	return {
		files: listed.split('\0').filter((file) => file !== ''),
		read: (file) => {
			const text = git('show', `${commit}:${file}`);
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
