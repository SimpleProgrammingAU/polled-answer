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
	@throws An {@link Error} with what Git says when it can't read the commit, or a file that's there.
	*/
	read(file: string): Buffer | undefined;
}

/** A commit on the main branch. */
export interface MainCommit extends Commit {
	/** Whether this branch holds it, as a branch doesn't when it was merged after the branch left. */
	readonly isHeld: boolean;
}

/** The main branch's history. */
export interface MainHistory {
	/** Where this branch left the main branch: the newest commit that both hold. */
	readonly base: Commit;
	/** Whether the repository is a shallow clone, whose history stops short of its first commit. */
	readonly isShallow: boolean;
	/**
	Lists the commits on the main branch that changed a file. Each is the pull request's merge that brought the change, not a commit of the branch it merged, since it follows only each merge's first parent. A branch can hold another's commits without holding its merge, as one stacked on it does.
	@param file - The file's path from the repository's root, such as `packages/schemas/package.json`.
	@returns The commits, the oldest first, or none when the file was never there.
	@throws An {@link Error} with what Git says when it can't read the history.
	*/
	changesTo(file: string): MainCommit[];
}

/** A tag, and the commit it names. */
export interface Tag {
	/** Its name, such as `@polledanswer/api@0.1.0`. */
	readonly name: string;
	/** The commit it names, whether it names it itself or through an annotation. */
	readonly commit: Commit;
	/** Whether what's checked out is that commit, or comes from it. */
	readonly isInHistory: boolean;
}

/** How to get a tag that isn't in the clone, for messages that ask for one. */
export const fetchTags =
	'git fetch --tags https://github.com/SimpleProgrammingAU/polled-answer.git (CONTRIBUTING.md, "Getting set up")';

// Why nothing can be read when Git doesn't work here, as a sentence that says what to do.
const unreadable =
	"Git can't read the repository here. Check that Git is installed, and that it trusts the directory, as git status shows.";

// What tells Git where a repository is, whatever folder it runs in.
const repoVariables = new Set([
	'GIT_ALTERNATE_OBJECT_DIRECTORIES',
	'GIT_COMMON_DIR',
	'GIT_DIR',
	'GIT_INDEX_FILE',
	'GIT_NAMESPACE',
	'GIT_OBJECT_DIRECTORY',
	'GIT_PREFIX',
	'GIT_WORK_TREE',
]);

/**
Gives the environment to run Git in, so that it uses the repository in the folder it runs in. Git sets variables that name another, such as `GIT_DIR`, for some of the hooks and commands it runs, and they'd come before the folder.
@returns This process's environment, without those variables.
@example
```ts
const { GIT_DIR } = gitEnvironment(); // undefined
```
*/
export function gitEnvironment(): NodeJS.ProcessEnv {
	return Object.fromEntries(
		Object.entries(process.env).filter(([name]) => !repoVariables.has(name)),
	);
}

// Runs Git in the repository, and gives what it printed. It throws what Git says when it fails.
function runGit(root: string, ...parameters: string[]): Buffer {
	return execFileSync('git', parameters, {
		cwd: root,
		env: gitEnvironment(),
		maxBuffer: 64 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
}

// Runs Git in the repository, and gives what it printed, or nothing when it fails.
function tryGit(root: string, ...parameters: string[]): Buffer | undefined {
	try {
		return runGit(root, ...parameters);
	} catch {
		return undefined;
	}
}

// Whether Git can read the repository.
function isReadable(root: string): boolean {
	return tryGit(root, 'rev-parse', '--git-dir') !== undefined;
}

// The lines that a Git command prints, without empty ones.
function linesOf(printed: Buffer): string[] {
	return printed
		.toString()
		.split(/\r?\n/v)
		.filter((line) => line !== '');
}

// The hashes of the commits that `git rev-list` gives, the newest first.
function hashesIn(root: string, ...parameters: string[]): string[] {
	return linesOf(runGit(root, 'rev-list', ...parameters));
}

function commitAt(root: string, hash: string): Commit {
	// Each name ends with a NUL, so that Git doesn't quote one with characters outside ASCII.
	const list = (directory: string): string[] => {
		const listed = runGit(root, 'ls-tree', '-r', '-z', '--name-only', hash, '--', directory);
		return listed
			.toString()
			.split('\0')
			.filter((file) => file !== '');
	};
	return {
		hash,
		list,
		// Listed first, so that a file Git can't read isn't taken for one that isn't there.
		read: (file) => {
			return list(file).includes(file)
				? runGit(root, 'cat-file', 'blob', `${hash}:${file}`)
				: undefined;
		},
	};
}

/**
Reads the main branch's history: `origin/main`'s, or `main`'s when there's no `origin/main`.
@param root - The repository's root.
@returns The history, or why it can't be read, as a sentence that says what to do.
@throws An {@link Error} with what Git says when it fails in some other way.
@example
```ts
const history = mainHistory('.');
const pages = typeof history === 'string' ? [] : history.base.list('docs/adr');
```
*/
export function mainHistory(root: string): MainHistory | string {
	if (!isReadable(root)) {
		return unreadable;
	}
	const main = ['origin/main', 'main'].find(
		(branch) => tryGit(root, 'rev-parse', '--verify', '--quiet', branch) !== undefined,
	);
	if (main === undefined) {
		return "there's no origin/main or main. Fetch origin/main, or create main.";
	}
	const base = tryGit(root, 'merge-base', 'HEAD', main)?.toString().trim();
	if (base === undefined) {
		return `HEAD and ${main} share no history here, as in a shallow clone. Fetch the whole history, with git fetch --unshallow.`;
	}
	const shallow = runGit(root, 'rev-parse', '--is-shallow-repository').toString().trim();
	return {
		base: commitAt(root, base),
		isShallow: shallow === 'true',
		changesTo: (file) => {
			const held = new Set(hashesIn(root, 'HEAD'));
			return hashesIn(root, '--first-parent', main, '--', file)
				.toReversed()
				.map((hash) => ({ ...commitAt(root, hash), isHeld: held.has(hash) }));
		},
	};
}

/**
Finds the tags here whose names start with some text, as a package's releases do with its name (ADR 0011). A clone holds only the tags it has fetched, so a tag that isn't here can still be on GitHub.
@param root - The repository's root.
@param start - What their names start with, such as `@polledanswer/api@`.
@returns Each tag, in the order of their names, or why none can be read, as a sentence that says what to do.
@throws An {@link Error} with what Git says when it fails in some other way, such as with no commit checked out, or when a tag names something other than a commit.
@example
```ts
const tags = tagsStarting('.', '@polledanswer/no-such-package@'); // []
```
*/
export function tagsStarting(root: string, start: string): Tag[] | string {
	if (!isReadable(root)) {
		return unreadable;
	}
	const list = [root, 'for-each-ref', '--format=%(refname:strip=2)', 'refs/tags'] as const;
	const merged = new Set(linesOf(runGit(...list, '--merged=HEAD')));
	return linesOf(runGit(...list))
		.filter((name) => name.startsWith(start))
		.map((name) => {
			// `^0` gives the commit that an annotated tag names, rather than the annotation.
			const hash = runGit(root, 'rev-parse', '--verify', `refs/tags/${name}^0`);
			return {
				name,
				commit: commitAt(root, hash.toString().trim()),
				isInHistory: merged.has(name),
			};
		});
}
