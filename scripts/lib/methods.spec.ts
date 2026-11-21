// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ReferencesFile } from '../../packages/api/src/method-files.ts';
import {
	ballotTypesDirectoryViolations,
	ballotTypesViolations,
	methodsViolations,
	type DirectoryEntry,
	type MethodsFiles,
} from './methods.ts';
import { referencesPage } from './references.ts';

const directory = 'docs/methods/ballot-types';

// The JSON for ballot types with these identifiers and names, which take no parameters.
function json(...ballotTypes: [id: string, name: string][]): string {
	return JSON.stringify({
		parameters: [],
		ballotTypes: ballotTypes.map(([id, name]) => ({ id, name, parameters: [] })),
	});
}

// A page with a title, then these lines.
function page(...lines: string[]): string {
	return ['# Ballot types, version 1', '', ...lines].join('\n');
}

// The violations in version 1 of the ballot types, with these files.
function violations(jsonText: string | undefined, pageText: string | undefined): string[] {
	return ballotTypesViolations(directory, '1', jsonText, pageText);
}

const missingJson =
	'docs/methods/ballot-types/1.json is missing. Each version of the ballot types lists its ballot types there, beside its page.';
const missingPage =
	'docs/methods/ballot-types/1.md is missing. Each version of the ballot types has a page beside its JSON.';
const schemaError =
	'docs/methods/ballot-types/1.json: file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"';

describe('ballotTypesViolations', () => {
	it.each([
		['a heading for each ballot type', page('## Ranked', '', '## Scored')],
		[
			'headings among others, in the same order',
			page('## About', '', '## Ranked', '', '## Ballots', '', '## Scored'),
		],
		['a heading underlined with dashes', page('Ranked', '------', '', '## Scored')],
	])('accepts %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked'], ['scored', 'Scored']), text)).toEqual([]);
	});

	it('rejects headings in another order from the JSON’s', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				page('## Scored', '', '## Ranked', '', '## Graded'),
			),
		).toEqual([
			'docs/methods/ballot-types/1.md has the ballot types\' headings in the order "Scored", "Ranked", "Graded", but docs/methods/ballot-types/1.json lists them as "Ranked", "Scored", "Graded". The page follows the JSON\'s order.',
		]);
	});

	it('rejects a file that isn’t JSON', () => {
		expect(violations('{ "ballotTypes": [', page())).toEqual([
			expect.stringMatching(
				/^docs\/methods\/ballot-types\/1\.json isn't valid JSON: SyntaxError: /v,
			),
		]);
	});

	it('rejects a file that breaks the schema, naming each problem', () => {
		expect(violations(json(['Ranked', 'Ranked']), page('## Ranked'))).toEqual([schemaError]);
	});

	it('rejects a repeated identifier', () => {
		expect(
			violations(json(['ranked', 'Ranked'], ['ranked', 'Ranked again']), page('## Ranked')),
		).toEqual([
			'docs/methods/ballot-types/1.json: file/ballotTypes/1/id repeats "ranked", from file/ballotTypes/0/id.',
		]);
	});

	it.each([
		['a missing JSON file', undefined, page('## Ranked'), [missingJson]],
		['a missing page', json(['ranked', 'Ranked']), undefined, [missingPage]],
		['both files missing', undefined, undefined, [missingJson, missingPage]],
		[
			'a file that breaks the schema, and a missing page',
			json(['Ranked', 'Ranked']),
			undefined,
			[schemaError, missingPage],
		],
	])('rejects %s, reporting every problem at once', (_, jsonText, pageText, expected) => {
		expect(violations(jsonText, pageText)).toEqual(expected);
	});

	it.each([
		['no heading', page('Ranked ballots are lists.')],
		['a heading in other words', page('## Ranked ballots')],
		['a heading in another case', page('## ranked')],
		['a heading at another level', page('### Ranked')],
		['a heading in a code span', page('## `Ranked`')],
		['a heading inside a code block', page('```md', '## Ranked', '```')],
	])('rejects %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked']), text)).toEqual([
			'docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.',
		]);
	});

	it('names each ballot type without a heading', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				page('## Scored'),
			),
		).toHaveLength(2);
	});
});

// An entry in the directory: a file, unless it says otherwise.
function entry(name: string, isFile = true): DirectoryEntry {
	return { name, isFile: () => isFile };
}

// Reads files from a map of their names to their text.
function reader(files: Readonly<Record<string, string>>): (name: string) => string | undefined {
	return (name) => files[name];
}

describe('ballotTypesDirectoryViolations', () => {
	it('accepts a version with both its files', () => {
		const files = { '1.json': json(['ranked', 'Ranked']), '1.md': page('## Ranked') };
		expect(
			ballotTypesDirectoryViolations(
				directory,
				[entry('1.json'), entry('1.md')],
				reader(files),
			),
		).toEqual([]);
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
		expect(ballotTypesDirectoryViolations(directory, [stray], reader({}))).toEqual([
			`docs/methods/ballot-types/${stray.name} isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1.`,
		]);
	});

	it('reports a version with only its page', () => {
		const read = reader({ '1.md': page() });
		expect(ballotTypesDirectoryViolations(directory, [entry('1.md')], read)).toEqual([
			missingJson,
		]);
	});

	it('checks versions in order, after the files that aren’t a version’s', () => {
		const entries = [entry('10.md'), entry('notes.txt'), entry('2.md')];
		const read = reader({ '10.md': page(), '2.md': page() });
		expect(ballotTypesDirectoryViolations(directory, entries, read)).toEqual([
			expect.stringMatching(/^docs\/methods\/ballot-types\/notes\.txt /v),
			expect.stringMatching(/^docs\/methods\/ballot-types\/2\.json is missing/v),
			expect.stringMatching(/^docs\/methods\/ballot-types\/10\.json is missing/v),
		]);
	});
});

// The repository's root that the fake files sit in.
const root = path.resolve('/repo');

// Files by their paths from the repository's root, read as the check reads them. A path that ends in `/` is an empty directory.
function filesFrom(
	files: Readonly<Record<string, string | undefined>>,
	pages: readonly string[] = [],
): MethodsFiles {
	return {
		list: (directory) => {
			const prefix = `${directory}/`;
			const found = new Map<string, boolean>();
			const inside = Object.keys(files).filter((name) => name.startsWith(prefix));
			for (const file of inside) {
				const [name = '', ...rest] = file.slice(prefix.length).split('/');
				if (name !== '') {
					found.set(name, rest.length === 0);
				}
			}
			return [...found].map(([name, isFile]) => entry(name, isFile));
		},
		read: (file) => files[file],
		pages,
		root,
	};
}

const list: ReferencesFile = {
	references: [
		{
			id: 'felsenthal-2012',
			type: 'book',
			authors: [{ family: 'Felsenthal', given: 'Dan S.' }],
			year: 2012,
			title: 'Paradoxes',
			publisher: 'Springer',
		},
		{
			id: 'tideman-1995',
			type: 'article',
			authors: [{ family: 'Tideman', given: 'Nicolaus' }],
			year: 1995,
			title: 'The single transferable vote',
			containerTitle: 'Journal of Economic Perspectives',
			volume: '9',
			pages: '27–38',
		},
		{
			id: 'black-1958',
			type: 'book',
			authors: [{ family: 'Black', given: 'Duncan' }],
			year: 1958,
			title: 'The theory of committees and elections',
			publisher: 'Cambridge University Press',
		},
	],
};

const plurality = {
	name: 'Plurality',
	family: 'plurality',
	ballotType: 'single-choice',
	elects: 'one',
	criteria: [
		{
			criterion: 'condorcet-winner-criterion',
			passes: false,
			sources: [{ reference: 'felsenthal-2012', at: 'p. 52' }],
		},
	],
	expectedParameters: [],
};
const senate = {
	name: 'Australian Senate STV',
	family: 'stv',
	ballotType: 'ranked',
	elects: 'several',
	proportional: { value: true, sources: [{ reference: 'tideman-1995' }] },
	criteria: [],
	expectedParameters: [{ id: 'seats', name: 'Seats', kind: 'size' }],
};

// A valid docs/methods/, whose criteria page links to the reference it alone cites.
const tree: Readonly<Record<string, string>> = {
	'docs/methods/ballot-types/1.json': JSON.stringify({
		parameters: [{ id: 'marked', name: 'Options marked', kind: 'count' }],
		ballotTypes: [
			{ id: 'single-choice', name: 'Single choice', parameters: [] },
			{ id: 'ranked', name: 'Ranked', parameters: ['marked'] },
		],
	}),
	'docs/methods/ballot-types/1.md': page('## Single choice', '', '## Ranked'),
	'docs/methods/families/plurality.json': '{ "name": "Plurality voting" }',
	'docs/methods/families/plurality.md': '# Plurality voting\n\nThe most marks win.',
	'docs/methods/families/stv.json': '{ "name": "Single transferable vote" }',
	'docs/methods/families/stv.md': '# Single transferable vote',
	'docs/methods/criteria.md':
		'# Voting criteria\n\n## Condorcet winner criterion\n\n_For voting methods that elect one._\n\nAs [Black (1958)](references.md#black-1958) put it.',
	'docs/methods/references.json': JSON.stringify(list),
	'docs/methods/references.md': referencesPage(list),
	'docs/methods/specs/plurality/method.json': JSON.stringify(plurality),
	'docs/methods/specs/au-stv-senate/method.json': JSON.stringify(senate),
};
const pages = ['docs/methods/criteria.md', 'docs/methods/references.md'];

// The violations in the valid tree, with these files changed. A file that's `undefined` is left out.
function changed(files: Readonly<Record<string, string | undefined>>, onPages = pages): string[] {
	const merged = Object.fromEntries(
		Object.entries({ ...tree, ...files }).filter(([, text]) => text !== undefined),
	);
	return methodsViolations(filesFrom(merged, onPages));
}

const entryFile = 'docs/methods/specs/au-stv-senate/method.json';

describe('methodsViolations', () => {
	it('accepts docs/methods/ with every kind of file, and with none', () => {
		expect(changed({})).toEqual([]);
		expect(methodsViolations(filesFrom({}))).toEqual([]);
	});

	it('checks the ballot types too', () => {
		expect(changed({ 'docs/methods/ballot-types/notes.txt': 'Notes.' })).toEqual([
			"docs/methods/ballot-types/notes.txt isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1.",
		]);
	});

	describe('families', () => {
		it.each([
			['a file of another kind', 'docs/methods/families/notes.txt', 'Notes.'],
			[
				'an identifier that isn’t kebab-case',
				'docs/methods/families/Party_list.md',
				'# Party list',
			],
			['a directory', 'docs/methods/families/stv/', ''],
		])('reports %s', (_, file, text) => {
			expect(changed({ [file]: text })).toEqual([
				`${file.replace(/\/$/v, '')} isn't a family's page or JSON. Each family is <family>.md and <family>.json, where <family> is its identifier in lowercase kebab-case.`,
			]);
		});

		it('reports a family with only its JSON, or only its page', () => {
			expect(changed({ 'docs/methods/families/stv.md': undefined })).toEqual([
				'docs/methods/families/stv.md is missing. Each family has a page beside its JSON.',
			]);
			expect(
				changed({ 'docs/methods/families/stv.json': undefined, [entryFile]: undefined }),
			).toEqual([
				"docs/methods/families/stv.json is missing. Each family's name is there, beside its page.",
				'docs/methods/references.json lists "tideman-1995", which nothing cites. A catalogue entry cites it, or a page in docs/ links to docs/methods/references.md#tideman-1995.',
			]);
		});

		it('reports a family file that isn’t JSON, or breaks its schema', () => {
			expect(changed({ 'docs/methods/families/stv.json': '{' })).toEqual([
				expect.stringMatching(/^docs\/methods\/families\/stv\.json isn't valid JSON: /v),
			]);
			expect(changed({ 'docs/methods/families/stv.json': '{ "title": "STV" }' })).toEqual([
				'docs/methods/families/stv.json: file/name is missing.',
				"docs/methods/families/stv.json: file/title isn't a field the schema allows.",
			]);
		});

		it.each([
			['no heading', 'The most marks win.'],
			['a ## heading first', '## Plurality voting\n\n# Plurality voting'],
		])('reports a page with %s for its title', (_, text) => {
			expect(changed({ 'docs/methods/families/plurality.md': text })).toEqual([
				'docs/methods/families/plurality.md has no # title. Its first heading is a # heading whose text is the name docs/methods/families/plurality.json gives, "Plurality voting".',
			]);
		});

		it('reports a title that isn’t the family’s name', () => {
			expect(changed({ 'docs/methods/families/stv.md': '# STV' })).toEqual([
				'docs/methods/families/stv.md\'s title is "STV", but docs/methods/families/stv.json gives the name "Single transferable vote". The title is the name.',
			]);
		});

		it('reports two families with one name, and a family with no voting method', () => {
			expect(
				changed({
					'docs/methods/families/stv-2.json': '{ "name": "Single transferable vote" }',
					'docs/methods/families/stv-2.md': '# Single transferable vote',
				}),
			).toEqual([
				'docs/methods/families/stv-2.json gives the name "Single transferable vote", as docs/methods/families/stv.json does. No two families share a name.',
				'docs/methods/families/stv-2.json is a family with no voting method. Each family has at least one, whose catalogue entry names it.',
			]);
		});
	});

	describe('voting criteria', () => {
		const criteria = String(tree['docs/methods/criteria.md']);

		it.each([
			[
				'an id it gives itself',
				'## Majority criterion {#majority}',
				"docs/methods/criteria.md has the ## heading \"Majority criterion {#majority}\", which gives itself an id with {#…}. GitHub doesn't honour that, so a voting criterion's identifier is the id GitHub gives its heading's words.",
			],
			[
				'an id that isn’t kebab-case',
				'## Majority_criterion',
				'docs/methods/criteria.md has the ## heading "Majority_criterion", whose id, "majority_criterion", isn\'t lowercase kebab-case. A voting criterion\'s identifier is the id GitHub gives its heading, so word the heading to give one.',
			],
			[
				'the same words as an earlier one',
				'## Condorcet winner criterion',
				'docs/methods/criteria.md has the ## heading "Condorcet winner criterion" twice. Each voting criterion has one section.',
			],
		])('reports a heading with %s', (_, heading, violation) => {
			expect(changed({ 'docs/methods/criteria.md': `${criteria}\n\n${heading}` })).toEqual([
				violation,
			]);
		});

		it('reads only the page’s own ## headings as criteria', () => {
			expect(
				changed({
					'docs/methods/criteria.md': `${criteria}\n\n### About it\n\n> ## Quoted {#quoted}`,
				}),
			).toEqual([]);
		});

		it('reports a criterion that a catalogue entry names, when there’s no criteria page', () => {
			expect(changed({ 'docs/methods/criteria.md': undefined }, [])).toEqual([
				'docs/methods/references.json lists "black-1958", which nothing cites. A catalogue entry cites it, or a page in docs/ links to docs/methods/references.md#black-1958.',
				'docs/methods/specs/plurality/method.json: file/criteria/0/criterion names "condorcet-winner-criterion", which docs/methods/criteria.md doesn\'t define.',
			]);
		});

		it('reports a criterion for voting methods that elect one, in an entry that elects several', () => {
			const verdict = {
				criterion: 'condorcet-winner-criterion',
				passes: false,
				sources: [{ reference: 'tideman-1995' }],
			};
			expect(
				changed({ [entryFile]: JSON.stringify({ ...senate, criteria: [verdict] }) }),
			).toEqual([
				`${entryFile}: file/criteria/0/criterion names "condorcet-winner-criterion", which docs/methods/criteria.md keeps for voting methods that elect one, but this one elects several.`,
			]);
		});

		it.each([
			[
				'for voting methods that elect several',
				'_For voting methods that elect several._',
				1,
			],
			['last on the page, with nothing after it', '', 0],
			['followed by a list', '- For voting methods that elect several.', 0],
			[
				'followed by more than its emphasis',
				'_For voting methods that elect several._ Mostly.',
				0,
			],
			['followed by plain words', 'For voting methods that elect several.', 0],
			['followed by other emphasis', '_For every voting method._', 0],
		])('limits a criterion %s, as its first paragraph says', (_, paragraph, count) => {
			const verdict = {
				criterion: 'proportionality',
				passes: true,
				sources: [{ reference: 'black-1958' }],
			};
			const violations = changed({
				'docs/methods/criteria.md': `${criteria}\n\n## Proportionality\n\n${paragraph}`,
				'docs/methods/specs/plurality/method.json': JSON.stringify({
					...plurality,
					criteria: [...plurality.criteria, verdict],
				}),
			});
			expect(violations).toHaveLength(count);
			expect(violations.join('')).toContain(
				count === 0
					? ''
					: 'keeps for voting methods that elect several, but this one elects one.',
			);
		});
	});

	describe('references', () => {
		it('reports a page without its list, and every citation with no list to name', () => {
			expect(changed({ 'docs/methods/references.json': undefined })).toEqual([
				'docs/methods/references.md has no docs/methods/references.json to be written from. pnpm gen:references writes the page from the list.',
				'docs/methods/specs/plurality/method.json: file/criteria/0/sources/0/reference names "felsenthal-2012", which docs/methods/references.json doesn\'t list.',
				`${entryFile}: file/proportional/sources/0/reference names "tideman-1995", which docs/methods/references.json doesn't list.`,
			]);
		});

		it('reports a list that breaks its schema, and then checks no citation against it', () => {
			expect(changed({ 'docs/methods/references.json': '{ "references": [] }' })).toEqual([
				'docs/methods/references.json: file/references must NOT have fewer than 1 items',
			]);
		});

		it('reports a reference whose identifier isn’t its heading’s id', () => {
			const renamed = {
				references: list.references.map((reference) => {
					return reference.id === 'black-1958'
						? { ...reference, id: 'black-book' }
						: reference;
				}),
			};
			expect(
				changed({
					'docs/methods/references.json': JSON.stringify(renamed),
					'docs/methods/references.md': referencesPage(renamed),
					'docs/methods/criteria.md': String(tree['docs/methods/criteria.md']).replace(
						'#black-1958',
						'#black-book',
					),
				}),
			).toEqual([
				'docs/methods/references.json: file/references/2/id is "black-book", but GitHub gives its heading on docs/methods/references.md the id "black-1958". A reference\'s identifier is its heading\'s id, so that a page can link to it: rename it "black-1958", in every citation too.',
			]);
		});

		it('reports two references that a heading would cite the same way, but not their ids', () => {
			const twin = {
				...list,
				references: [
					...list.references,
					{
						...list.references[0],
						id: 'felsenthal-other',
						authors: [{ family: 'Felsenthal', given: 'Ann' }],
					},
				],
			} as ReferencesFile;
			expect(
				changed({
					'docs/methods/references.json': JSON.stringify(twin),
					'docs/methods/references.md': referencesPage(twin),
					'docs/methods/criteria.md': `${String(tree['docs/methods/criteria.md'])} See [F](references.md#felsenthal-other).`,
				}),
			).toEqual([
				'docs/methods/references.json has "felsenthal-other", "felsenthal-2012", which a heading would each cite as "Felsenthal (2012)". APA tells different authors apart with initials or more of their names, which pnpm gen:references doesn\'t write yet: add that to scripts/lib/references.ts first.',
			]);
		});

		it('reports a missing page, and a page that isn’t what the list gives', () => {
			expect(changed({ 'docs/methods/references.md': undefined })).toEqual([
				'docs/methods/references.md is missing. Run pnpm gen:references to write it from docs/methods/references.json.',
			]);
			expect(
				changed({ 'docs/methods/references.md': `${referencesPage(list)}\nAn edit.\n` }),
			).toEqual([
				"docs/methods/references.md isn't the page that docs/methods/references.json gives. Run pnpm gen:references to write it again, and change the list rather than the page.",
			]);
		});

		const criterion =
			'# Voting criteria\n\n## Condorcet winner criterion\n\n_For voting methods that elect one._';

		it.each([
			['no page linking to it', 'No links.'],
			[
				'a link to another site’s page of that name',
				'[C](https://example.com/docs/methods/references.md#black-1958)',
			],
			['a link to another page of that name', '[C](../references.md#black-1958)'],
			['a link to the page as a whole', '[C](references.md)'],
			['a link within the page', '[C](#black-1958)'],
		])('reports a reference with %s', (_, links) => {
			expect(changed({ 'docs/methods/criteria.md': `${criterion}\n\n${links}` })).toEqual([
				'docs/methods/references.json lists "black-1958", which nothing cites. A catalogue entry cites it, or a page in docs/ links to docs/methods/references.md#black-1958.',
			]);
		});

		it.each([
			['from the repository’s root', '[C](/docs/methods/references.md#black-1958)'],
			['with a query', '[C](references.md?plain=1#black-1958)'],
			['percent-encoded', '[C](references.md#black%2D1958)'],
		])('counts a link %s, as the link rules read it', (_, links) => {
			expect(changed({ 'docs/methods/criteria.md': `${criterion}\n\n${links}` })).toEqual([]);
		});

		it('counts a link from a page elsewhere in docs/, and a link definition', () => {
			const roadmap =
				'# Roadmap\n\nSee [Condorcet][c].\n\n[c]: methods/references.md#black-1958';
			expect(
				methodsViolations(
					filesFrom(
						{
							...tree,
							'docs/methods/criteria.md': criterion,
							'docs/roadmap.md': roadmap,
						},
						['docs/gone.md', 'docs/roadmap.md'],
					),
				),
			).toEqual([]);
		});
	});

	describe('the catalogue', () => {
		it.each([
			['a file', 'docs/methods/specs/plurality.json', '{}'],
			[
				'a directory whose name isn’t kebab-case',
				'docs/methods/specs/Plurality/method.json',
				'{}',
			],
		])('reports %s in docs/methods/specs/', (_, file, text) => {
			const name = file.split('/').slice(0, 4).join('/');
			expect(changed({ [file]: text })).toEqual([
				`${name} isn't a voting method's directory. Each voting method has a directory in docs/methods/specs, named for its identifier in lowercase kebab-case.`,
			]);
		});

		it('reports nothing else about what a misnamed directory’s entry names or cites', () => {
			expect(
				changed({
					[entryFile]: undefined,
					'docs/methods/specs/AU_STV_Senate/method.json': JSON.stringify(senate),
				}),
			).toEqual([
				"docs/methods/specs/AU_STV_Senate isn't a voting method's directory. Each voting method has a directory in docs/methods/specs, named for its identifier in lowercase kebab-case.",
			]);
		});

		it('reports a file beside the catalogue entry', () => {
			expect(changed({ 'docs/methods/specs/plurality/1.md': '# Plurality' })).toEqual([
				"docs/methods/specs/plurality/1.md isn't the voting method's catalogue entry, method.json, which is all its directory holds so far.",
			]);
		});

		it('reports a directory without its catalogue entry', () => {
			expect(changed({ 'docs/methods/specs/borda/': '' })).toEqual([
				"docs/methods/specs/borda/method.json is missing. Each voting method's directory holds its catalogue entry.",
			]);
		});

		it('reports an entry that isn’t JSON, or breaks its schema', () => {
			expect(changed({ [entryFile]: '[' })).toEqual([
				expect.stringMatching(
					/^docs\/methods\/specs\/au-stv-senate\/method\.json isn't valid JSON: /v,
				),
			]);
			expect(
				changed({ [entryFile]: JSON.stringify({ ...senate, proportional: undefined }) }),
			).toEqual([
				"docs/methods/specs/au-stv-senate/method.json: file/proportional is missing. A voting method that elects several says whether it's proportional.",
			]);
		});

		it('reports what an entry names that doesn’t exist', () => {
			const entry = {
				...senate,
				family: 'transferable',
				ballotType: 'preferential',
				proportional: {
					value: true,
					sources: [{ reference: 'tideman-1995' }, { reference: 'hill-1987' }],
				},
				criteria: [
					{
						criterion: 'condorcet-winner-criterion',
						passes: false,
						sources: [{ reference: 'felsenthal-2012' }],
					},
					{
						criterion: 'condorcet-loser',
						passes: true,
						sources: [{ reference: 'smith-1973' }],
					},
				],
			};
			expect(changed({ [entryFile]: JSON.stringify(entry) })).toEqual([
				'docs/methods/families/stv.json is a family with no voting method. Each family has at least one, whose catalogue entry names it.',
				`${entryFile}: file/family names "transferable", which docs/methods/families has no family for.`,
				`${entryFile}: file/ballotType names "preferential", which no version of the ballot types lists.`,
				`${entryFile}: file/criteria/0/criterion names "condorcet-winner-criterion", which docs/methods/criteria.md keeps for voting methods that elect one, but this one elects several.`,
				`${entryFile}: file/criteria/1/criterion names "condorcet-loser", which docs/methods/criteria.md doesn't define.`,
				`${entryFile}: file/proportional/sources/1/reference names "hill-1987", which docs/methods/references.json doesn't list.`,
				`${entryFile}: file/criteria/1/sources/0/reference names "smith-1973", which docs/methods/references.json doesn't list.`,
			]);
		});

		it('reports an entry without expected parameters, or with one its ballot type takes', () => {
			expect(
				changed({
					[entryFile]: JSON.stringify({ ...senate, expectedParameters: undefined }),
				}),
			).toEqual([
				`${entryFile}: file/expectedParameters is missing. Until its first spec version, a catalogue entry lists the parameters it's expected to add to its ballot type's, even when there are none.`,
			]);
			expect(
				changed({
					[entryFile]: JSON.stringify({
						...senate,
						expectedParameters: [
							...senate.expectedParameters,
							{ id: 'marked', name: 'Marked', kind: 'count' },
						],
					}),
				}),
			).toEqual([
				`${entryFile}: file/expectedParameters/1/id is "marked", which its ballot type, "ranked", takes already. Expected parameters are those it adds to its ballot type's.`,
			]);
		});

		it('takes a ballot type’s parameters from every version that lists it, and none from one with problems', () => {
			const version2 = JSON.stringify({
				parameters: [{ id: 'equalRankings', name: 'Equal rankings', kind: 'boolean' }],
				ballotTypes: [{ id: 'ranked', name: 'Ranked', parameters: ['equalRankings'] }],
			});
			const expected = [
				...senate.expectedParameters,
				{ id: 'equalRankings', name: 'Equal', kind: 'boolean' },
			];
			expect(
				changed({
					'docs/methods/ballot-types/2.json': version2,
					'docs/methods/ballot-types/2.md': page('## Ranked'),
					[entryFile]: JSON.stringify({ ...senate, expectedParameters: expected }),
				}),
			).toEqual([
				`${entryFile}: file/expectedParameters/1/id is "equalRankings", which its ballot type, "ranked", takes already. Expected parameters are those it adds to its ballot type's.`,
			]);
			expect(changed({ 'docs/methods/ballot-types/1.json': '{' })).toEqual([
				expect.stringMatching(/^docs\/methods\/ballot-types\/1\.json isn't valid JSON: /v),
				'docs/methods/specs/plurality/method.json: file/ballotType names "single-choice", which no version of the ballot types lists.',
				`${entryFile}: file/ballotType names "ranked", which no version of the ballot types lists.`,
			]);
		});

		it('reports two voting methods with one name', () => {
			expect(
				changed({ 'docs/methods/specs/stv-senate/method.json': JSON.stringify(senate) }),
			).toEqual([
				'docs/methods/specs/stv-senate/method.json gives the name "Australian Senate STV", as docs/methods/specs/au-stv-senate/method.json does. No two voting methods share a name.',
			]);
		});
	});
});
