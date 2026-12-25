// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { mainHistory, tagsStarting, type MainHistory } from './git.ts';
import { temporaryDirectory, temporaryRepo } from './temporary-repo.ts';

// The main branch's history, which the test expects to be readable.
function historyOf(root: string): MainHistory {
	const history = mainHistory(root);
	if (typeof history === 'string') {
		throw new TypeError(history);
	}
	return history;
}

describe('mainHistory', () => {
	it('finds where the branch left main, whatever either has gained since', () => {
		const repo = temporaryRepo();
		const left = repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--create', 'a-branch');
		repo.commit({ 'a.md': 'Two.' });
		repo.git('switch', '--quiet', 'main');
		repo.commit({ 'b.md': 'Three.' });
		repo.git('switch', '--quiet', 'a-branch');
		expect(historyOf(repo.root).base.hash).toBe(left);
	});

	it('goes by origin/main before main, which can be behind', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--create', 'a-branch');
		const fetched = repo.commit({ 'a.md': 'Two.' });
		repo.git('update-ref', 'refs/remotes/origin/main', fetched);
		expect(historyOf(repo.root).base.hash).toBe(fetched);
	});

	it('says what to do outside a repository', () => {
		expect(mainHistory(temporaryDirectory())).toMatch(/^Git can't read the repository here\./v);
	});

	it('says what to do with no main branch', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('branch', '--move', 'trunk');
		expect(mainHistory(repo.root)).toMatch(/^there's no origin\/main or main\./v);
	});

	it('says what to do when the branch shares no history with main', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--orphan', 'a-branch');
		repo.commit({ 'a.md': 'Two.' });
		expect(mainHistory(repo.root)).toMatch(/^HEAD and main share no history here/v);
	});
});

describe('a commit', () => {
	it('lists the files in a directory, and those in its directories, whatever is there now', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/b/é.md': 'One.', 'docs/a.md': 'Two.', 'c.md': 'Three.' });
		repo.write({ 'docs/a.md': undefined, 'docs/d.md': 'Four.' });
		const base = historyOf(repo.root).base;
		expect(base.list('docs')).toEqual(['docs/a.md', 'docs/b/é.md']);
		expect(base.list('packages')).toEqual([]);
	});

	it('reads a file byte for byte, whatever is there now', () => {
		const repo = temporaryRepo();
		const text = `${String.fromCodePoint(0xfe_ff)}One. \r\n\n`;
		repo.commit({ 'a.md': text });
		repo.write({ 'a.md': 'Two.' });
		const base = historyOf(repo.root).base;
		expect(base.read('a.md')).toEqual(Buffer.from(text));
		expect(base.read('b.md')).toBeUndefined();
	});

	it('throws for a file that is there and that Git can’t read, rather than taking it for missing', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		const blob = repo.git('rev-parse', 'HEAD:a.md');
		rmSync(path.join(repo.root, '.git', 'objects', blob.slice(0, 2), blob.slice(2)));
		const { base } = historyOf(repo.root);
		expect(() => base.read('a.md')).toThrow(/a\.md/v);
	});
});

describe('changesTo', () => {
	it('gives each merge that changed the file, the oldest first', () => {
		const repo = temporaryRepo();
		const first = repo.commit({ 'a.md': 'One.' });
		const second = repo.merge({ 'a.md': 'Two.' });
		repo.merge({ 'b.md': 'Three.' });
		const third = repo.merge({ 'a.md': 'Four.' });
		const changes = historyOf(repo.root).changesTo('a.md');
		expect(changes.map(({ hash }) => hash)).toEqual([first, second, third]);
		expect(changes.map((commit) => commit.read('a.md')?.toString())).toEqual([
			'One.',
			'Two.',
			'Four.',
		]);
	});

	it('says which merges the branch holds, since it can hold what was merged without the merge', () => {
		const repo = temporaryRepo();
		const first = repo.commit({ 'a.md': 'One.' });
		repo.git('switch', '--quiet', '--create', 'a-parent');
		repo.commit({ 'a.md': 'Two.' });
		repo.git('switch', '--quiet', '--create', 'a-stacked-branch');
		repo.git('switch', '--quiet', 'main');
		repo.git('merge', '--quiet', '--no-ff', '--message', 'Merge', 'a-parent');
		const merged = repo.git('rev-parse', 'HEAD');
		const changes = (): (string | boolean)[][] => {
			const commits = historyOf(repo.root).changesTo('a.md');
			return commits.map(({ hash, isHeld }) => [hash, isHeld]);
		};
		expect(changes()).toEqual([
			[first, true],
			[merged, true],
		]);
		repo.git('switch', '--quiet', 'a-stacked-branch');
		expect(changes()).toEqual([
			[first, true],
			[merged, false],
		]);
	});

	it('gives none for a file that was never there', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		expect(historyOf(repo.root).changesTo('b.md')).toEqual([]);
	});
});

describe('isShallow', () => {
	it('tells a shallow clone from a whole one', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.commit({ 'a.md': 'Two.' });
		const clone = path.join(repo.root, 'clone');
		repo.git('clone', '--quiet', '--depth', '1', pathToFileURL(repo.root).href, clone);
		expect(historyOf(clone).isShallow).toBe(true);
		expect(historyOf(repo.root).isShallow).toBe(false);
	});
});

describe('tagsStarting', () => {
	it('gives each tag whose name starts with the text, with the commit it names', () => {
		const repo = temporaryRepo();
		const first = repo.commit({ 'a.md': 'One.' });
		repo.git('tag', '--annotate', '@polledanswer/api@0.1.0', '--message', 'The API');
		const second = repo.commit({ 'a.md': 'Two.' });
		repo.git('tag', '@polledanswer/api@0.2.0');
		repo.git('tag', '@polledanswer/api-client@0.1.0');
		repo.git('tag', 'old/@polledanswer/api@0.1.0');
		repo.commit({ 'a.md': 'Three.' });
		const tags = tagsStarting(repo.root, '@polledanswer/api@');
		if (typeof tags === 'string') {
			throw new TypeError(tags);
		}
		expect(
			tags.map(({ name, commit }) => [name, commit.hash, commit.read('a.md')?.toString()]),
		).toEqual([
			['@polledanswer/api@0.1.0', first, 'One.'],
			['@polledanswer/api@0.2.0', second, 'Two.'],
		]);
	});

	it('says whether what’s checked out comes from a tag’s commit', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		repo.git('tag', '--annotate', 'a@1', '--message', 'One');
		repo.git('switch', '--quiet', '--create', 'a-branch');
		repo.commit({ 'a.md': 'Two.' });
		repo.git('tag', '--annotate', 'a@2', '--message', 'Two');
		const held = () => {
			const tags = tagsStarting(repo.root, 'a@');
			return typeof tags === 'string' ? tags : tags.map((tag) => tag.isInHistory);
		};
		expect(held()).toEqual([true, true]);
		repo.git('switch', '--quiet', 'main');
		expect(held()).toEqual([true, false]);
	});

	it('gives none when no tag starts with it', () => {
		const repo = temporaryRepo();
		repo.commit({ 'a.md': 'One.' });
		expect(tagsStarting(repo.root, '@polledanswer/api@')).toEqual([]);
	});

	it('says what to do outside a repository', () => {
		expect(tagsStarting(temporaryDirectory(), '')).toMatch(
			/^Git can't read the repository here\./v,
		);
	});
});

describe('gitEnvironment', () => {
	it('has Git use the repository in the folder it runs in, whatever the variables a hook gets name', () => {
		const other = temporaryRepo();
		const first = other.commit({ 'a.md': 'One.' });
		onTestFinished(() => {
			vi.unstubAllEnvs();
		});
		vi.stubEnv('GIT_DIR', path.join(other.root, '.git'));
		vi.stubEnv('GIT_WORK_TREE', other.root);
		vi.stubEnv('GIT_INDEX_FILE', path.join(other.root, '.git', 'index'));
		const repo = temporaryRepo();
		const second = repo.commit({ 'b.md': 'Two.' });
		expect(historyOf(repo.root).base.hash).toBe(second);
		expect(historyOf(repo.root).base.list('.')).toEqual(['b.md']);
		expect(other.git('rev-list', '--all')).toBe(first);
	});
});
