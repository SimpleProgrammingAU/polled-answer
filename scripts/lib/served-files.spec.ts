// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// jsonIn, namedBy and sourceWriter are covered by the specs of what they make, catalogue.spec.ts and scenarios.spec.ts.

import { describe, expect, it } from 'vitest';

import { servedFileViolations } from './served-files.ts';

describe('servedFileViolations', () => {
	const served = {
		path: 'packages/api/things.json',
		script: 'gen:things',
		make: () => [{ id: 'one', name: 'One' }],
	};
	const violationsOf = (text: string | undefined, file = served) =>
		servedFileViolations({ list: () => [], read: () => text }, file);

	it.each([
		['on one line', '[{"id":"one","name":"One"}]'],
		['indented', '[\n\t{\n\t\t"id": "one",\n\t\t"name": "One"\n\t}\n]\n'],
	])('accepts a file that holds what is made, %s', (_, text) => {
		expect(violationsOf(text)).toEqual([]);
	});

	it.each([
		['a name has changed since', '[{ "id": "one", "name": "First" }]'],
		['something is missing', '[]'],
		['it is not JSON, as after a merge conflict', '<<<<<<< HEAD\n[]'],
	])('rejects a file when %s', (_, text) => {
		expect(violationsOf(text)).toEqual([
			"packages/api/things.json isn't what docs/methods/ gives. Run pnpm gen:things to write it again, and change the files in docs/methods/ rather than it.",
		]);
	});

	it('says when there is no file, without making what it should hold', () => {
		const unmade = { ...served, make: () => expect.fail('It made the file.') };
		expect(violationsOf(undefined, unmade)).toEqual([
			'packages/api/things.json is missing. Run pnpm gen:things to write it from docs/methods/.',
		]);
	});
});
