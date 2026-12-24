// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The temporary files that tests read: written as asked, and gone once the test that made one is.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { temporaryFile } from './files.ts';

describe('temporaryFile', () => {
	const made: string[] = [];

	it('writes the file, under the name it was given, in a folder of its own', () => {
		const files = [temporaryFile('a.txt', 'one'), temporaryFile('a.txt', Buffer.from('two'))];
		made.push(...files);
		expect(files.map((file) => path.basename(file))).toStrictEqual(['a.txt', 'a.txt']);
		expect(files.map((file) => readFileSync(file, 'utf8'))).toStrictEqual(['one', 'two']);
	});

	it('removes each folder once the test that made it finishes', () => {
		expect(made).toHaveLength(2);
		expect(made.filter((file) => existsSync(path.dirname(file)))).toStrictEqual([]);
	});
});
