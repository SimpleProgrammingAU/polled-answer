// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import {
	normativeSections,
	unchangedViolations,
	versionedDirectoryCheck,
	versionFileName,
	versionTitleViolations,
	type DirectoryEntry,
	type VersionedLayout,
} from './versioned-pages.ts';

// No titles, so the layouts below leave them unchecked.
const noTitles = new Map<number, string>();

// Layouts whose titles these tests leave unchecked, apart from those that say otherwise.
const ballotTypes: VersionedLayout = {
	directory: 'docs/methods/ballot-types',
	kind: 'version of the ballot types',
	hasJson: true,
	others: [],
	title: (version) => noTitles.get(version),
};
const tieBreaks: VersionedLayout = {
	directory: 'docs/methods/tie-breaks',
	kind: 'version of the tie-break framework',
	hasJson: false,
	others: [],
	title: (version) => noTitles.get(version),
};
const specs: VersionedLayout = {
	directory: 'docs/methods/specs/plurality',
	kind: 'spec version',
	hasJson: true,
	others: ['method.json'],
	title: (version) => noTitles.get(version),
};

// No files: each one the check reads is missing.
const unreadable = new Map<string, string>();

// An entry in the directory: a file, unless it says otherwise.
function entry(name: string, isFile = true): DirectoryEntry {
	return { name, isFile: () => isFile };
}

// What the check finds in a directory holding files with these names, each holding its own name.
function checked(
	layout: VersionedLayout,
	...names: string[]
): ReturnType<typeof versionedDirectoryCheck> {
	return versionedDirectoryCheck(
		layout,
		names.map((name) => entry(name)),
		(name) => (names.includes(name) ? `Text of ${name}` : undefined),
	);
}

describe('versionedDirectoryCheck', () => {
	it('accepts versions with every file they need, giving them in order with their text', () => {
		expect(
			checked(ballotTypes, '2.md', '10.json', '1.json', '2.json', '1.md', '10.md'),
		).toEqual({
			violations: [
				'docs/methods/ballot-types has no version of the ballot types numbered 3 to 9, though it has 10. Versions are numbered from 1, with no gaps.',
			],
			versions: [1, 2, 10].map((version) => {
				const name = String(version);
				return {
					version,
					pageFile: `docs/methods/ballot-types/${name}.md`,
					page: `Text of ${name}.md`,
					json: {
						file: `docs/methods/ballot-types/${name}.json`,
						text: `Text of ${name}.json`,
					},
				};
			}),
			present: [1, 2, 10],
		});
	});

	it('accepts an empty directory, and a layout without JSON', () => {
		expect(checked(ballotTypes)).toEqual({ violations: [], versions: [], present: [] });
		expect(checked(tieBreaks, '1.md').versions).toEqual([
			{
				version: 1,
				pageFile: 'docs/methods/tie-breaks/1.md',
				page: 'Text of 1.md',
				json: undefined,
			},
		]);
	});

	it.each([
		['a README', entry('README.md')],
		['a merge tool’s leftover', entry('1_BASE_1234.md')],
		['a version with a leading zero', entry('01.md')],
		['a version that isn’t a number', entry('draft.json')],
		['a version 0', entry('0.json')],
		['another kind of file', entry('1.yaml')],
		['a directory named as a version’s file', entry('2.json', false)],
	])('reports %s', (_, stray) => {
		expect(
			versionedDirectoryCheck(ballotTypes, [stray], (name) => unreadable.get(name)),
		).toEqual({
			violations: [
				`docs/methods/ballot-types/${stray.name} isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1.`,
			],
			versions: [],
			present: [],
		});
	});

	it('reports JSON in a layout without it', () => {
		expect(checked(tieBreaks, '1.md', '1.json').violations).toEqual([
			"docs/methods/tie-breaks/1.json isn't a version's page. Each version of the tie-break framework is <n>.md, where n is a whole number from 1.",
		]);
	});

	it('accepts the layout’s other files, but not a directory named as one', () => {
		expect(checked(specs, 'method.json', '1.md', '1.json').violations).toEqual([]);
		const strays = [entry('notes.md'), entry('method.json', false)];
		expect(
			versionedDirectoryCheck(specs, strays, (name) => unreadable.get(name)).violations,
		).toEqual(
			['notes.md', 'method.json'].map(
				(name) =>
					`docs/methods/specs/plurality/${name} isn't method.json, or a version's page or JSON. Each spec version is <n>.md and <n>.json, where n is a whole number from 1.`,
			),
		);
	});

	it('reports a version without its page or its JSON, leaving it out', () => {
		expect(checked(ballotTypes, '1.md', '2.json')).toEqual({
			violations: [
				'docs/methods/ballot-types/1.json is missing. Each version of the ballot types has its JSON beside its page.',
				'docs/methods/ballot-types/2.md is missing. Each version of the ballot types has a page beside its JSON.',
			],
			versions: [],
			present: [1, 2],
		});
	});

	it('reports a file it lists but can’t read as missing', () => {
		const found = versionedDirectoryCheck(tieBreaks, [entry('1.md')], (name) =>
			unreadable.get(name),
		);
		expect(found).toEqual({
			violations: [
				'docs/methods/tie-breaks/1.md is missing. Each version of the tie-break framework has a page beside its JSON.',
			],
			versions: [],
			present: [1],
		});
	});

	it.each([
		[['2.md'], '1'],
		[['3.md'], '1 or 2'],
		[['1.md', '5.md'], '2 to 4'],
		[['1.md', '2.md', '4.md'], '3'],
		[['2.md', '4.md', '9.md'], '1, 3 or 5 to 8'],
		[['99999999999.md'], '1 to 99999999998'],
	])('reports the gaps among %j', (names, gaps) => {
		const highest = String(names.at(-1)).replace('.md', '');
		expect(checked(tieBreaks, ...names).violations).toEqual([
			`docs/methods/tie-breaks has no version of the tie-break framework numbered ${gaps}, though it has ${highest}. Versions are numbered from 1, with no gaps.`,
		]);
	});

	it('checks each complete version’s title, when the layout knows it', () => {
		const titled = {
			...tieBreaks,
			title: (version: number) => `Ties, version ${String(version)}`,
		};
		const pages = new Map([
			['1.md', '# Ties, version 1\n\n## About'],
			['2.md', '# Ties\n\n## About'],
		]);
		const entries = [entry('1.md'), entry('2.md')];
		expect(
			versionedDirectoryCheck(titled, entries, (name) => pages.get(name)).violations,
		).toEqual(['docs/methods/tie-breaks/2.md\'s title is "Ties", not "Ties, version 2".']);
	});

	it('reports strays, then missing files by version, then gaps', () => {
		expect(checked(ballotTypes, '3.md', 'notes.txt', '1.json').violations).toEqual([
			expect.stringMatching(/^docs\/methods\/ballot-types\/notes\.txt /v),
			expect.stringMatching(/^docs\/methods\/ballot-types\/1\.md is missing/v),
			expect.stringMatching(/^docs\/methods\/ballot-types\/3\.json is missing/v),
			expect.stringMatching(/^docs\/methods\/ballot-types has no version .* numbered 2,/v),
		]);
	});
});

describe('versionFileName', () => {
	it.each([
		['1.md', { version: 1, extension: 'md' }],
		['12.json', { version: 12, extension: 'json' }],
		['01.md', undefined],
		['0.json', undefined],
		['method.json', undefined],
		['1.yaml', undefined],
	])('reads %s', (name, expected) => {
		expect(versionFileName(name)).toEqual(expected);
	});
});

// The violations in version 1 of the tie-break framework, with this page.
function titleViolations(page: string): string[] {
	return versionTitleViolations(
		'docs/methods/tie-breaks/1.md',
		page,
		'Tie-break framework, version 1',
		'version of the tie-break framework',
	);
}

// The message for a # heading with this text after a page's title.
function second(text: string): string {
	return `docs/methods/tie-breaks/1.md has a # heading, "${text}", after its title. A versioned page has one title, and everything after it is in a ## section.`;
}

const notFollowed =
	"docs/methods/tie-breaks/1.md's title isn't followed directly by a ## section. Everything after the title is in a section, which is normative unless it says it's explanatory.";

describe('versionTitleViolations', () => {
	it.each([
		['a title and a section', '# Tie-break framework, version 1\n\n## About tie-breaks'],
		['a title underlined', 'Tie-break framework, version 1\n===\n\n## About\n\nText.'],
	])('accepts %s', (_, page) => {
		expect(titleViolations(page)).toEqual([]);
	});

	it.each([
		['no text', ''],
		['a section first', '## About tie-breaks'],
		['a paragraph first', 'Ties happen.\n\n# Tie-break framework, version 1'],
	])('reports a page with %s, which doesn’t start with its title', (_, page) => {
		expect(titleViolations(page)).toEqual([
			'docs/methods/tie-breaks/1.md doesn\'t start with its title, a # heading. A version of the tie-break framework starts with its title, "Tie-break framework, version 1".',
		]);
	});

	it.each([
		['another version', '# Tie-break framework, version 2', 'Tie-break framework, version 2'],
		['a code span', '# `Tie-break framework`, version 1', '`Tie-break framework`, version 1'],
	])('reports a title with %s', (_, title, written) => {
		expect(titleViolations(`${title}\n\n## About`)).toEqual([
			`docs/methods/tie-breaks/1.md's title is "${written}", not "Tie-break framework, version 1".`,
		]);
	});

	it.each([
		['a paragraph', '# Tie-break framework, version 1\n\nTies happen.\n\n## About'],
		['a ### section', '# Tie-break framework, version 1\n\n### About'],
		['nothing', '# Tie-break framework, version 1'],
	])('reports a title followed by %s', (_, page) => {
		expect(titleViolations(page)).toEqual([notFollowed]);
	});

	it('reports a # heading after the title, wherever it is', () => {
		expect(
			titleViolations('# Tie-break framework, version 1\n\n## About\n\n# Appendix\n\nText.'),
		).toEqual([second('Appendix')]);
		expect(titleViolations('# Tie-break framework, version 1\n\n# Again\n\n## About')).toEqual([
			notFollowed,
			second('Again'),
		]);
	});

	it('reports a wrong title and what follows it at once', () => {
		expect(titleViolations('# Ties\n\nText.')).toEqual([
			'docs/methods/tie-breaks/1.md\'s title is "Ties", not "Tie-break framework, version 1".',
			notFollowed,
		]);
	});
});

describe('normativeSections', () => {
	it('lists the sections that aren’t explanatory, by their headings', () => {
		const page = [
			'# Tie-break framework, version 1',
			'',
			'## About',
			'',
			'_This section is explanatory._',
			'',
			'### History',
			'',
			'## The seed',
			'',
			'### Why',
			'',
			'_This section is explanatory._',
			'',
			'### `Bytes`',
		].join('\n');
		expect(
			normativeSections('docs/methods/tie-breaks/1.md', page).map(({ heading }) => heading),
		).toEqual(['The seed', 'Bytes']);
	});
});

const pageFile = 'docs/methods/tie-breaks/1.md';
const merged =
	'# Tie-break framework, version 1\n\n## The seed\n\n32 bytes.\n\n## The lot order\n\nBy hash.';
const rule =
	'A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").';

describe('unchangedViolations', () => {
	it.each([
		['the same page', merged],
		['a new title', merged.replace('# Tie-break framework', '# Ties')],
		['an explanatory section added', `${merged}\n\n## About\n\n_This section is explanatory._`],
	])('accepts %s', (_, page) => {
		expect(unchangedViolations(pageFile, merged, page)).toEqual([]);
	});

	it.each([
		[
			'a changed section',
			merged.replace('By hash', 'By name'),
			`${pageFile}'s normative section "The lot order" has changed since it was merged.`,
		],
		[
			'a section marked explanatory',
			merged.replace('32 bytes.', '_This section is explanatory._\n\n32 bytes.'),
			`${pageFile} no longer has the normative section "The seed", which it had when it was merged.`,
		],
		[
			'a section removed',
			merged.replace('\n\n## The lot order\n\nBy hash.', ''),
			`${pageFile} no longer has the normative section "The lot order", which it had when it was merged.`,
		],
		[
			'a section added',
			`${merged}\n\n## The engine\n\nIt gets the order.`,
			`${pageFile} has a normative section, "The engine", that it didn't have when it was merged.`,
		],
	])('reports %s, once', (_, page, change) => {
		expect(unchangedViolations(pageFile, merged, page)).toEqual([`${change} ${rule}`]);
	});

	it.each([
		[
			'a section added between two',
			merged.replace(
				'## The lot order',
				'## The engine\n\nIt gets the order.\n\n## The lot order',
			),
			`${pageFile} has a normative section, "The engine", that it didn't have when it was merged.`,
		],
		[
			'the first of two sections removed',
			merged.replace('## The seed\n\n32 bytes.\n\n', ''),
			`${pageFile} no longer has the normative section "The seed", which it had when it was merged.`,
		],
	])('names the right section for %s', (_, page, change) => {
		expect(unchangedViolations(pageFile, merged, page)).toEqual([`${change} ${rule}`]);
	});

	it('reads CRLF line endings as LF, and leaves HTML comments out', () => {
		const coded = `${merged}\n\n\`\`\`text\none\ntwo\n\`\`\``;
		expect(unchangedViolations(pageFile, coded, coded.replaceAll('\n', '\r\n'))).toEqual([]);
		const commented = merged
			.replace('32 bytes.', '<!-- cspell:ignore foo -->\n\n32 bytes.')
			.replace('By hash.', 'By <!-- a note --> hash.');
		expect(unchangedViolations(pageFile, merged, commented)).toEqual([]);
	});

	it('reports a file that’s gone', () => {
		expect(unchangedViolations(pageFile, merged, undefined)).toEqual([
			`${pageFile} is gone, though it was merged. A version's files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").`,
		]);
	});

	it.each([
		['the same values', '{ "a": [1, 2] }', '{\n\t"a": [1, 2]\n}', []],
		['other values', '{ "a": [1, 2] }', '{ "a": [2, 1] }', ['changed']],
		['the same text that isn’t JSON', '{', '{', []],
		['JSON where there wasn’t', '{', '{}', ['changed']],
		['text that isn’t JSON where there was', '{}', '{', ['changed']],
	])('compares JSON by its values: %s', (_, before, after, expected) => {
		expect(unchangedViolations('docs/methods/ballot-types/1.json', before, after)).toEqual(
			expected.map(
				() =>
					'docs/methods/ballot-types/1.json has changed since it was merged. A version\'s JSON never changes: a change is a new version (docs/methods/README.md, "What never changes").',
			),
		);
	});
});
