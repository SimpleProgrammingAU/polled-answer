// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { methodsFilesIn } from './methods-reader.ts';
import { temporaryRepo } from './temporary-repo.ts';

const byteOrderMark = String.fromCodePoint(0xfe_ff);

describe('methodsFilesIn', () => {
	it('lists a directory, and nothing for a file or a path with nothing there', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/a/b.md': 'B\n', 'docs/a/c/d.md': 'D\n' });
		const files = methodsFilesIn(repo.root);
		expect(files.list('docs/a').map((entry) => [entry.name, entry.isFile()])).toEqual([
			['b.md', true],
			['c', false],
		]);
		expect(files.list('docs/a/b.md')).toEqual([]);
		expect(files.list('docs/z')).toEqual([]);
	});

	it('reads a file without its byte-order mark, and nothing for a directory or a path with nothing there', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/a/b.md': `${byteOrderMark}B\n` });
		const files = methodsFilesIn(repo.root);
		expect(files.read('docs/a/b.md')).toBe('B\n');
		expect(files.read('docs/a')).toBeUndefined();
		expect(files.read('docs/z.md')).toBeUndefined();
	});

	it('finds every page in docs/, and no other', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/a/b.md': 'B\n', 'docs/c.json': '{}\n', 'README.md': 'D\n' });
		const { pages, root } = methodsFilesIn(repo.root);
		expect(pages).toEqual(['docs/a/b.md']);
		expect(root).toBe(repo.root);
	});

	it('gives the files where the branch left the main branch', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/a.md': `${byteOrderMark}Before\n` });
		repo.git('switch', '--quiet', '--create', 'a-branch');
		repo.commit({ 'docs/a.md': 'After\n', 'docs/b.md': 'New\n' });
		const files = methodsFilesIn(repo.root);
		const { base } = files;
		expect(files.read('docs/a.md')).toBe('After\n');
		expect(base).toMatchObject({ files: ['docs/a.md'] });
		const before = typeof base === 'string' ? undefined : base;
		expect(before?.read('docs/a.md')).toBe('Before\n');
		expect(before?.read('docs/b.md')).toBeUndefined();
	});

	it('says why when there is no main branch to compare with', () => {
		const repo = temporaryRepo();
		repo.commit({ 'docs/a.md': 'A\n' });
		repo.git('branch', '--move', 'trunk');
		expect(methodsFilesIn(repo.root).base).toBeTypeOf('string');
	});
});
