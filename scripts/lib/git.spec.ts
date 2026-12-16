// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it, onTestFinished } from 'vitest';

import { branchBase, commitsChanging, isShallow, type Commit } from './git.ts';
import { temporaryRepo } from './temporary-repo.ts';

// Where the branch left the main branch, which the test expects to be found.
function baseOf(root: string): Commit {
	const base = branchBase(root);
	if (typeof base === 'string') {
		throw new TypeError(base);
	}
	return base;
}

describe('branchBase', () => {
	it('finds where the branch left main, whatever either has gained since', () => {
		const repo = temporaryRepo();
		const left = repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--create', 'a-branch');
		repo.commit({ 'a.md': 'Two.' });
		repo.git('switch', '--quiet', 'main');
		repo.commit({ 'b.md': 'Three.' });
		repo.git('switch', '--quiet', 'a-branch');
		expect(baseOf(repo.root).hash).toBe(left);
	});

	it('goes by origin/main before main, which can be behind', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--create', 'a-branch');
		const fetched = repo.commit({ 'a.md': 'Two.' });
		repo.git('update-ref', 'refs/remotes/origin/main', fetched);
		expect(baseOf(repo.root).hash).toBe(fetched);
	});

	it('says what to do outside a repository', () => {
		const directory = mkdtempSync(path.join(tmpdir(), 'no-repo-'));
		onTestFinished(() => {
			rmSync(directory, { recursive: true });
		});
		expect(branchBase(directory)).toMatch(/^Git can't read the repository here\./v);
	});

	it('says what to do with no main branch', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('branch', '--move', 'trunk');
		expect(branchBase(repo.root)).toMatch(/^there's no origin\/main or main\./v);
	});

	it('says what to do when the branch shares no history with main', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--orphan', 'a-branch');
		repo.commit({ 'a.md': 'Two.' });
		expect(branchBase(repo.root)).toMatch(/^HEAD and main share no history here/v);
	});
});

describe('a commit', () => {
	it('lists the files in a directory, and those in its directories, whatever is there now', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/b/é.md': 'One.', 'docs/a.md': 'Two.', 'c.md': 'Three.' });
		repo.write({ 'docs/a.md': undefined, 'docs/d.md': 'Four.' });
		const base = baseOf(repo.root);
		expect(base.list('docs')).toEqual(['docs/a.md', 'docs/b/é.md']);
		expect(base.list('packages')).toEqual([]);
	});

	it('reads a file byte for byte, whatever is there now', () => {
		const repo = temporaryRepo();
		const text = `${String.fromCodePoint(0xfe_ff)}One. \r\n\n`;
		repo.commit({ 'a.md': text });
		repo.write({ 'a.md': 'Two.' });
		const base = baseOf(repo.root);
		expect(base.read('a.md')).toEqual(Buffer.from(text));
		expect(base.read('b.md')).toBeUndefined();
	});
});

describe('commitsChanging', () => {
	it('gives each merge that changed the file, the newest first', () => {
		const repo = temporaryRepo();
		const first = repo.commit({ 'a.md': 'One.' });
		const second = repo.merge({ 'a.md': 'Two.' });
		repo.merge({ 'b.md': 'Three.' });
		const third = repo.merge({ 'a.md': 'Four.' });
		const commits = commitsChanging(repo.root, baseOf(repo.root), 'a.md');
		expect(commits.map(({ hash }) => hash)).toEqual([third, second, first]);
		expect(commits.map((commit) => commit.read('a.md')?.toString())).toEqual([
			'Four.',
			'Two.',
			'One.',
		]);
	});

	it('gives none for a file that was never there', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		expect(commitsChanging(repo.root, baseOf(repo.root), 'b.md')).toEqual([]);
	});
});

describe('isShallow', () => {
	it('tells a shallow clone from a whole one', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.commit({ 'a.md': 'Two.' });
		const clone = path.join(repo.root, 'clone');
		repo.git('clone', '--quiet', '--depth', '1', pathToFileURL(repo.root).href, clone);
		expect(isShallow(clone)).toBe(true);
		expect(isShallow(repo.root)).toBe(false);
	});
});
