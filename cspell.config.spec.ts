// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// This spec's strings quote the misspellings and US spellings cspell must reject.
// cspell:ignore tallly Cuont clsoed optoins color behavior serializer enroll organizer enrollment

import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { CSpellUserSettings } from 'cspell';
import { spellCheckDocument } from 'cspell-lib';
import { describe, expect, it } from 'vitest';

import config from './cspell.config.js';
import { readText } from './scripts/lib/workspace.ts';

const root = import.meta.dirname;

// A file of each kind cspell checks with its own dictionaries.
const kinds = ['src/fixture.ts', 'docs/fixture.md', 'fixture.json', 'fixture.yaml'];

const order = new Intl.Collator('en-AU');

// Checks text as though it were `file` in this repository. With `settings`, it uses them instead of
// the config.
async function check(
	file: string,
	text: string,
	settings?: CSpellUserSettings,
): Promise<{ checked: boolean; words: string[] }> {
	const result = await spellCheckDocument(
		{ uri: pathToFileURL(path.join(root, file)).href, text },
		{ generateSuggestions: false, noConfigSearch: settings !== undefined },
		settings ?? {},
	);
	return { checked: result.checked, words: result.issues.map((issue) => issue.text) };
}

// The words cspell rejects in each kind of file, under `settings`.
async function rejectedByKind(
	words: readonly string[],
	settings: CSpellUserSettings,
): Promise<Set<string>[]> {
	const text = `${words.join('\n')}\n`;
	return Promise.all(
		kinds.map(async (file) => {
			const { words: rejected } = await check(file, text, settings);
			return new Set(rejected);
		}),
	);
}

// The config with its word list read from this repository, as the settings for `check`.
function settingsWith(changes: CSpellUserSettings): CSpellUserSettings {
	const dictionaryDefinitions = (config.dictionaryDefinitions ?? []).map((definition) => {
		return {
			...definition,
			path: path.join(root, String(definition.path)),
		};
	});
	return { ...config, dictionaryDefinitions, ...changes };
}

describe('spelling', () => {
	it.each([
		[
			'Australian spellings in a comment',
			'src/fixture.ts',
			'// The colour, behaviour, organisation, enrolment and serialiser.\n',
		],
		[
			'Australian spellings in Markdown',
			'docs/fixture.md',
			'The colour, behaviour, organisation, enrolment and serialiser.\n',
		],
		[
			"a library's US names",
			'packages/api/src/fixture.ts',
			"const options = { buildSerializer: SerializerSelector() };\nnew errorCodes.FST_ERR_FAILED_ERROR_SERIALIZATION('a', 'b');\n",
		],
		["a built-in method's US name", 'eslint/fixture.ts', 'path.normalize(file);\n'],
		[
			"a US spelling in the glossary's words to avoid",
			'GLOSSARY.md',
			'**Organiser**:\nA person who runs polls.\n_Avoid_: Admin, organizer\n',
		],
	])('accepts %s', async (_description, file, text) => {
		const { words } = await check(file, text);
		expect(words).toEqual([]);
	});

	it.each([
		['a typo in a comment', 'src/fixture.ts', '// The tallly.\n', ['tallly']],
		['a typo in an identifier', 'src/fixture.ts', 'const tallyCuont = 1;\n', ['Cuont']],
		['a typo in Markdown', 'docs/fixture.md', 'The poll is clsoed.\n', ['clsoed']],
		['a typo in a code span', 'docs/fixture.md', 'Call `tallyCuont`.\n', ['Cuont']],
		[
			'a typo in a schema description',
			'packages/api/src/fixture.ts',
			"const Poll = Type.String({ description: 'The optoins.' });\n",
			['optoins'],
		],
		[
			'US spellings the code dictionaries hold, in a comment',
			'src/fixture.ts',
			'// The color, behavior, serializer and enroll.\n',
			['color', 'behavior', 'serializer', 'enroll'],
		],
		[
			'US spellings the code dictionaries hold, in Markdown',
			'docs/fixture.md',
			'The color, behavior, serializer and enroll.\n',
			['color', 'behavior', 'serializer', 'enroll'],
		],
		[
			'US spellings in no dictionary',
			'docs/fixture.md',
			'The organizer and the enrollment.\n',
			['organizer', 'enrollment'],
		],
		[
			'a US spelling in a name of ours',
			'packages/api/src/fixture.ts',
			'function serializerFactory() {}\n',
			['serializer'],
		],
		[
			'a US spelling in the glossary, outside the words to avoid',
			'GLOSSARY.md',
			'**Organiser**:\nNot an organizer.\n_Avoid_: Admin\n',
			['organizer'],
		],
	])('rejects %s', async (_description, file, text, expected) => {
		const { words } = await check(file, text);
		expect(words).toEqual(expected);
	});

	it.each(['pnpm-lock.yaml', 'packages/api/openapi.json'])("doesn't check %s", async (file) => {
		expect(await check(file, 'tallly\n')).toEqual({ checked: false, words: [] });
	});
});

describe('the word list', () => {
	const words = readText(path.join(root, 'cspell-words.txt'))
		.split(/\r?\n/v)
		.filter((line) => line !== '' && !line.startsWith('#'));

	it('is in order, with no word twice', () => {
		expect(words).toEqual([...new Set(words)].toSorted(order.compare));
	});

	it("holds only words cspell doesn't know without it", async () => {
		const rejected = await rejectedByKind(words, settingsWith({ dictionaries: [] }));
		expect(words.filter((word) => rejected.every((kind) => !kind.has(word)))).toEqual([]);
	});
});

describe('the flag list', () => {
	const words = config.flagWords ?? [];

	it('is in order, with no word twice', () => {
		expect(words).toEqual([...new Set(words)].toSorted(order.compare));
	});

	it('holds only words a dictionary accepts without it', async () => {
		const rejected = await rejectedByKind(words, settingsWith({ flagWords: [] }));
		expect(words.filter((word) => rejected.every((kind) => kind.has(word)))).toEqual([]);
	});
});
