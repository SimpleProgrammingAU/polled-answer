// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A temporary Git repository, and a temporary folder outside one, for the specs of the checks that read the repository's history.

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished } from 'vitest';

import { gitEnvironment } from './git.ts';

/** Files to write, each one's text by its path from the repository's root, or nothing for one to delete. */
type Files = Readonly<Record<string, string | undefined>>;

/** A temporary Git repository, whose main branch is `main`. */
export interface TemporaryRepo {
	/** Its root. */
	readonly root: string;
	/**
	Runs Git in it.
	@param parameters - What to run, such as `switch` and `main`.
	@returns What it printed, without the spaces and line breaks around it.
	@throws An {@link Error} with what Git says when it fails.
	*/
	git(...parameters: string[]): string;
	/**
	Writes files, and deletes others, without committing them.
	@param files - What to write or delete.
	*/
	write(files: Files): void;
	/**
	Commits files on the branch that's checked out.
	@param files - The files to write or delete first.
	@returns The commit's hash.
	@throws An {@link Error} with what Git says when it can't commit them.
	*/
	commit(files: Files): string;
	/**
	Merges a change to the branch that's checked out, as a pull request does: a commit on a branch of its own, then a merge commit.
	@param files - The files that the change writes or deletes.
	@returns The merge commit's hash.
	@throws An {@link Error} with what Git says when it can't merge them.
	*/
	merge(files: Files): string;
}

// What each command needs, whatever the user's own Git config says: someone to commit as, no
// signing, no hooks, and files kept byte for byte, which Git for Windows changes by default.
const settings = [
	'user.name=Alice',
	'user.email=alice@example.invalid',
	'commit.gpgSign=false',
	'tag.gpgSign=false',
	'core.hooksPath=no-hooks',
	'core.autoCRLF=false',
].flatMap((setting) => ['-c', setting]);

/**
Makes an empty temporary folder that isn't in a Git repository, and removes it when the test that makes it finishes.
@returns Its path.
@example
```ts no-run
import { writeFileSync } from 'node:fs';
import path from 'node:path';
const directory = temporaryDirectory();
writeFileSync(path.join(directory, 'README.md'), '# Not in a repository\n');
```
*/
export function temporaryDirectory(): string {
	const directory = mkdtempSync(path.join(tmpdir(), 'polled-answer-'));
	onTestFinished(() => {
		rmSync(directory, { recursive: true });
	});
	return directory;
}

/**
Makes a temporary Git repository with no commits yet, and removes it when the test that makes it finishes.
@returns The repository.
@throws An {@link Error} with what Git says when it can't make one.
@example
```ts no-run
const repo = temporaryRepo();
repo.commit({ 'README.md': '# A repository\n' });
```
*/
export function temporaryRepo(): TemporaryRepo {
	const root = temporaryDirectory();
	const git = (...parameters: string[]): string => {
		const printed = execFileSync('git', [...settings, ...parameters], {
			cwd: root,
			encoding: 'utf8',
			env: gitEnvironment(),
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		return printed.trim();
	};
	const write = (files: Files): void => {
		for (const [file, text] of Object.entries(files)) {
			const full = path.join(root, file);
			if (text === undefined) {
				rmSync(full);
			} else {
				mkdirSync(path.dirname(full), { recursive: true });
				writeFileSync(full, text);
			}
		}
	};
	const commit = (files: Files): string => {
		write(files);
		git('add', '--all');
		git('commit', '--quiet', '--allow-empty', '--message', 'A change');
		return git('rev-parse', 'HEAD');
	};
	git('init', '--quiet', '--initial-branch', 'main');
	return {
		root,
		git,
		write,
		commit,
		merge: (files) => {
			git('switch', '--quiet', '--create', 'a-change');
			commit(files);
			git('switch', '--quiet', '-');
			git('merge', '--quiet', '--no-ff', '--message', 'Merge a change', 'a-change');
			git('branch', '--quiet', '--delete', 'a-change');
			return git('rev-parse', 'HEAD');
		},
	};
}
