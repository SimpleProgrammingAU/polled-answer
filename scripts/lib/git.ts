// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the checks read from the repository's history, so that they can compare what's there now with what was merged or released before.

import { execFileSync } from 'node:child_process';

/** A commit, and the files it holds. */
export interface Commit {
	/** Its hash, in full. */
	readonly hash: string;
	/**
	Lists the files in a directory there, and in the directories in it.
	@param directory - Its path from the repository's root, such as `docs`.
	@returns Each file's path from the repository's root, in order, or none when there's no such directory.
	@throws An {@link Error} with what Git says when it can't read the commit.
	*/
	list(directory: string): string[];
	/**
	Reads a file there.
	@param file - Its path from the repository's root, such as `docs/roadmap.md`.
	@returns Its bytes as they were committed, or nothing when there's no such file.
	*/
	read(file: string): Buffer | undefined;
}

// Runs Git in the repository, and gives what it printed. It throws what Git says when it fails.
function output(root: string, ...parameters: string[]): Buffer {
	return execFileSync('git', parameters, {
		cwd: root,
		maxBuffer: 64 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
}

// Runs Git in the repository, and gives what it printed, or nothing when it fails.
function outputIfAny(root: string, ...parameters: string[]): Buffer | undefined {
	try {
		return output(root, ...parameters);
	} catch {
		return undefined;
	}
}

function commitAt(root: string, hash: string): Commit {
	return {
		hash,
		// Each name ends with a NUL, so that Git doesn't quote one with characters outside ASCII.
		list: (directory) => {
			const listed = output(
				root,
				'ls-tree',
				'-r',
				'-z',
				'--name-only',
				hash,
				'--',
				directory,
			);
			return listed
				.toString()
				.split('\0')
				.filter((file) => file !== '');
		},
		read: (file) => outputIfAny(root, 'cat-file', 'blob', `${hash}:${file}`),
	};
}

/**
Finds where this branch left the main branch: the merge base of `HEAD` with `origin/main`, or with `main` when there's no `origin/main`.
@param root - The repository's root.
@returns The commit, or why it can't be found, as a sentence that says what to do.
@example
```ts
const base = branchBase('.');
const pages = typeof base === 'string' ? [] : base.list('docs/adr');
```
*/
export function branchBase(root: string): Commit | string {
	if (outputIfAny(root, 'rev-parse', '--git-dir') === undefined) {
		return "Git can't read the repository here. Check that Git is installed, and that it trusts the directory, as git status shows.";
	}
	const main = ['origin/main', 'main'].find(
		(branch) => outputIfAny(root, 'rev-parse', '--verify', '--quiet', branch) !== undefined,
	);
	if (main === undefined) {
		return "there's no origin/main or main. Fetch origin/main, or create main.";
	}
	const hash = outputIfAny(root, 'merge-base', 'HEAD', main)?.toString().trim();
	return hash === undefined
		? `HEAD and ${main} share no history here, as in a shallow clone. Fetch the whole history, with git fetch --unshallow.`
		: commitAt(root, hash);
}

/**
Lists the commits that changed a file, from a commit back, following only each merge's first parent. So on the main branch, where every change is a pull request's merge, each is the merge that brought the change, not a commit of the branch it merged.
@param root - The repository's root.
@param from - The commit to start from.
@param file - The file's path from the repository's root, such as `packages/schemas/package.json`.
@returns The commits, the newest first, or none when the file was never there.
@throws An {@link Error} with what Git says when it can't read the history.
@example
```ts
const base = branchBase('.');
const commits = typeof base === 'string' ? [] : commitsChanging('.', base, 'package.json');
```
*/
export function commitsChanging(root: string, from: Commit, file: string): Commit[] {
	return output(root, 'log', '--first-parent', '--format=%H', from.hash, '--', file)
		.toString()
		.split('\n')
		.filter((hash) => hash !== '')
		.map((hash) => commitAt(root, hash));
}

/**
Says whether the repository is a shallow clone, whose history stops short of its first commit.
@param root - The repository's root.
@returns Whether it's shallow.
@throws An {@link Error} with what Git says when there's no repository there.
@example
```ts
const isWhole = !isShallow('.');
```
*/
export function isShallow(root: string): boolean {
	return output(root, 'rev-parse', '--is-shallow-repository').toString().trim() === 'true';
}
