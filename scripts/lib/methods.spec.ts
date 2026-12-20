// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Reference, ReferencesFile } from '../../packages/api/src/method-files.ts';
import {
	ballotTypesViolations,
	goldenDatasetsNamedIn,
	methodsViolations,
	type BaseFiles,
	type MethodsFiles,
} from './methods.ts';
import { referencesPage } from './references.ts';
import type { DirectoryEntry } from './versioned-pages.ts';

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

// A scenario that cites this reference, with nothing else.
function scenarioCiting(reference: string): string {
	return JSON.stringify({ sources: [{ reference }] });
}

// The violations in version 1 of the ballot types, with these files.
function violations(jsonText: string, pageText: string): string[] {
	return ballotTypesViolations(directory, 1, jsonText, pageText).violations;
}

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

	it('gives what the JSON holds, or nothing when it has problems', () => {
		const text = json(['ranked', 'Ranked']);
		expect(ballotTypesViolations(directory, 1, text, page('## Ranked')).parsed).toEqual({
			parameters: [],
			ballotTypes: [{ id: 'ranked', name: 'Ranked', parameters: [] }],
		});
		expect(ballotTypesViolations(directory, 1, '[', page()).parsed).toBeUndefined();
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

// The repository's root that the fake files sit in.
const root = path.resolve('/repo');

// Files where the branch left the main branch, by their paths from the repository's root.
function baseFrom(files: Readonly<Record<string, string | undefined>>): BaseFiles {
	return { files: Object.keys(files), read: (file) => files[file] };
}

// A main branch with nothing in docs/methods/.
const emptyBase = baseFrom({});

// Files by their paths from the repository's root, read as the check reads them. A path that ends in `/` is an empty directory.
function filesFrom(
	files: Readonly<Record<string, string | undefined>>,
	pages: readonly string[] = [],
	base: BaseFiles | string = emptyBase,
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
		base,
	};
}

// Felsenthal (2012), the reference list's first, which Plurality's catalogue entry cites.
const felsenthal = {
	id: 'felsenthal-2012',
	type: 'book',
	authors: [{ family: 'Felsenthal', given: 'Dan S.' }],
	year: 2012,
	title: 'Paradoxes',
	publisher: 'Springer',
} satisfies Reference;

const list: ReferencesFile = {
	references: [
		felsenthal,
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
	'docs/methods/datasets.md':
		'# Golden datasets\n\n## Burlington mayoral election, 2009\n\nIts ballots have a Condorcet winner.',
	'docs/methods/references.json': JSON.stringify(list),
	'docs/methods/references.md': referencesPage(list),
	'docs/methods/specs/plurality/method.json': JSON.stringify(plurality),
	'docs/methods/specs/au-stv-senate/method.json': JSON.stringify(senate),
};
const pages = ['docs/methods/criteria.md', 'docs/methods/references.md'];

// The tree with these files changed. A file that's `undefined` is left out.
function treeWith(
	files: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string>> {
	return Object.fromEntries(
		Object.entries({ ...tree, ...files }).filter(
			(each): each is [string, string] => each[1] !== undefined,
		),
	);
}

// The violations in the valid tree, with these files changed, against this main branch. A file that's `undefined` is left out.
function changed(
	files: Readonly<Record<string, string | undefined>>,
	onPages = pages,
	base: BaseFiles | string = emptyBase,
): string[] {
	return methodsViolations(filesFrom(treeWith(files), onPages, base));
}

const entryFile = 'docs/methods/specs/au-stv-senate/method.json';

// A catalogue entry's sources, citing these references.
function sourcesCiting(ids: readonly string[]): { reference: string }[] {
	return ids.map((reference) => ({ reference }));
}

// Web pages by the Australian Electoral Commission with no date and these titles, in order, each with the letter APA gives it.
function letteredPages(...titles: string[]): Reference[] {
	return titles.map((title, index) => {
		return {
			id: `australian-electoral-commission-nd-${String.fromCodePoint(97 + index)}`,
			type: 'webpage',
			title,
			publisher: 'Australian Electoral Commission',
			url: 'https://www.aec.gov.au/',
		};
	});
}

// A page with this title that links to a reference, by its identifier, from the repository's root.
function linking(title: string, id: string): string {
	return `# ${title}\n\nSee [Felsenthal (2012)](/docs/methods/references.md#${id}).`;
}

// Plurality's spec version 1, with these lines after its sections.
function specPage(...lines: string[]): string {
	return [
		'# Plurality, spec version 1',
		'',
		'## Counting',
		'',
		'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion).',
		'',
		'## Tie-break points',
		'',
		'### Tie for first',
		'',
		'The lot order breaks it.',
		...lines,
	].join('\n');
}

describe('methodsViolations', () => {
	it('accepts docs/methods/ with every kind of file, and with none', () => {
		expect(changed({})).toEqual([]);
		expect(methodsViolations(filesFrom({}))).toEqual([]);
	});

	it('checks the ballot types too', () => {
		expect(changed({ 'docs/methods/ballot-types/notes.txt': 'Notes.' })).toEqual([
			"docs/methods/ballot-types/notes.txt isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1.",
		]);
		expect(
			changed({
				'docs/methods/ballot-types/1.md': '# Ballot types\n\n## Single choice\n\n## Ranked',
			}),
		).toEqual([
			'docs/methods/ballot-types/1.md\'s title is "Ballot types", not "Ballot types, version 1".',
		]);
	});

	it('checks the tie-break framework', () => {
		const framework = '# Tie-break framework, version 1\n\n## About tie-breaks';
		expect(changed({ 'docs/methods/tie-breaks/1.md': framework })).toEqual([]);
		expect(
			changed({
				'docs/methods/tie-breaks/2.md': framework,
				'docs/methods/tie-breaks/1.json': '{}',
			}),
		).toEqual([
			"docs/methods/tie-breaks/1.json isn't a version's page. Each version of the tie-break framework is <n>.md, where n is a whole number from 1.",
			'docs/methods/tie-breaks has no version of the tie-break framework numbered 1, though it has 2. Versions are numbered from 1, with no gaps.',
			'docs/methods/tie-breaks/2.md\'s title is "Tie-break framework, version 1", not "Tie-break framework, version 2".',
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
				'docs/methods/references.json lists "tideman-1995", which nothing cites. A catalogue entry or a scenario cites it, or a page in docs/ links to docs/methods/references.md#tideman-1995.',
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
				'docs/methods/criteria.md has the ## heading "Condorcet winner criterion", whose words give the id "condorcet-winner-criterion", as an earlier heading\'s do, so GitHub gives it "condorcet-winner-criterion-1". Each voting criterion has one section, whose heading\'s words give an id that no other heading\'s do.',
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
				'docs/methods/references.json lists "black-1958", which nothing cites. A catalogue entry or a scenario cites it, or a page in docs/ links to docs/methods/references.md#black-1958.',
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
			['after a comment', '<!-- A note. -->\n\n_For voting methods that elect several._', 1],
			['after other HTML', '<br>\n\n_For voting methods that elect several._', 0],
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

	describe('golden datasets', () => {
		const datasets = String(tree['docs/methods/datasets.md']);

		it.each([
			[
				'an id it gives itself',
				'## Alaska special general election, 2022 {#alaska}',
				"docs/methods/datasets.md has the ## heading \"Alaska special general election, 2022 {#alaska}\", which gives itself an id with {#…}. GitHub doesn't honour that, so a golden dataset's identifier is the id GitHub gives its heading's words.",
			],
			[
				'an id that isn’t kebab-case',
				'## Alaska_2022',
				'docs/methods/datasets.md has the ## heading "Alaska_2022", whose id, "alaska_2022", isn\'t lowercase kebab-case. A golden dataset\'s identifier is the id GitHub gives its heading, so word the heading to give one.',
			],
			[
				'the same words as an earlier one',
				'## Burlington mayoral election, 2009',
				'docs/methods/datasets.md has the ## heading "Burlington mayoral election, 2009", whose words give the id "burlington-mayoral-election-2009", as an earlier heading\'s do, so GitHub gives it "burlington-mayoral-election-2009-1". Each golden dataset has one section, whose heading\'s words give an id that no other heading\'s do.',
			],
			[
				'other words that give an earlier heading’s id',
				'## Burlington mayoral election (2009)',
				'docs/methods/datasets.md has the ## heading "Burlington mayoral election (2009)", whose words give the id "burlington-mayoral-election-2009", as an earlier heading\'s do, so GitHub gives it "burlington-mayoral-election-2009-1". Each golden dataset has one section, whose heading\'s words give an id that no other heading\'s do.',
			],
			[
				'the id of the page’s title, an earlier heading at another level',
				'## Golden datasets',
				'docs/methods/datasets.md has the ## heading "Golden datasets", whose words give the id "golden-datasets", as an earlier heading\'s do, so GitHub gives it "golden-datasets-1". Each golden dataset has one section, whose heading\'s words give an id that no other heading\'s do.',
			],
		])('reports a heading with %s', (_, heading, violation) => {
			expect(changed({ 'docs/methods/datasets.md': `${datasets}\n\n${heading}` })).toEqual([
				violation,
			]);
		});

		it('reads only the page’s own ## headings as golden datasets, and accepts no page', () => {
			expect(
				changed({
					'docs/methods/datasets.md': `${datasets}\n\n### Its files\n\n> ## Quoted {#quoted}`,
				}),
			).toEqual([]);
			expect(changed({ 'docs/methods/datasets.md': undefined })).toEqual([]);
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
				'docs/methods/references.json lists "black-1958", which nothing cites. A catalogue entry or a scenario cites it, or a page in docs/ links to docs/methods/references.md#black-1958.',
			]);
		});

		it.each([
			['from the repository’s root', '[C](/docs/methods/references.md#black-1958)'],
			['with a query', '[C](references.md?plain=1#black-1958)'],
			['percent-encoded', '[C](references.md#black%2D1958)'],
		])('counts a link %s, as the link rules read it', (_, links) => {
			expect(changed({ 'docs/methods/criteria.md': `${criterion}\n\n${links}` })).toEqual([]);
		});

		it('counts a citation in a scenario', () => {
			const files = {
				'docs/methods/criteria.md': criterion,
				'docs/methods/scenarios/spoiler-effect.json': scenarioCiting('black-1958'),
				// A directory, which scripts/lib/scenarios.ts reports.
				'docs/methods/scenarios/notes/spoiler-effect.json': '{}',
			};
			expect(changed(files)).toEqual([]);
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

		it('reports a file beside the catalogue entry that isn’t a spec version’s', () => {
			expect(changed({ 'docs/methods/specs/plurality/notes.md': '# Notes' })).toEqual([
				"docs/methods/specs/plurality/notes.md isn't method.json, or a version's page or JSON. Each spec version is <n>.md and <n>.json, where n is a whole number from 1.",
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
					'docs/methods/ballot-types/2.md': '# Ballot types, version 2\n\n## Ranked',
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
	describe('the templates', () => {
		it('accepts the two templates, and reports anything else', () => {
			expect(
				changed({
					'docs/methods/templates/family-page.md': '# {Family name}',
					'docs/methods/templates/spec-version.md': '# {Name}, spec version {n}',
				}),
			).toEqual([]);
			expect(
				changed({
					'docs/methods/templates/method.md': '# Method',
					'docs/methods/templates/family-page.md/': '',
				}),
			).toEqual(
				['method.md', 'family-page.md'].map(
					(name) =>
						`docs/methods/templates/${name} isn't a template. The directory holds only family-page.md and spec-version.md.`,
				),
			);
		});
	});

	describe('spec versions', () => {
		const specFile = 'docs/methods/specs/plurality/1.json';
		const pageFile = 'docs/methods/specs/plurality/1.md';
		const spec = {
			ballotTypesVersion: 1,
			tieBreaksVersion: 1,
			parameters: [],
			tieBreakPoints: [{ id: 'tie-for-first' }],
		};

		// The tree with Plurality's spec version 1, and these files changed.
		const withSpec = {
			'docs/methods/tie-breaks/1.md': '# Tie-break framework, version 1\n\n## About',
			'docs/methods/specs/plurality/method.json': JSON.stringify({
				...plurality,
				expectedParameters: undefined,
			}),
			[pageFile]: specPage(),
			[specFile]: JSON.stringify(spec),
		};

		// The violations with Plurality's spec version 1, and these files changed.
		function specChanged(files: Readonly<Record<string, string | undefined>>): string[] {
			return changed({ ...withSpec, ...files });
		}

		// Australian Senate STV's entry, with a spec version 1 that adds the number of seats and fixes these parameters.
		function senateFixing(fixedParameters: Readonly<Record<string, unknown>>) {
			return {
				[entryFile]: JSON.stringify({ ...senate, expectedParameters: undefined }),
				'docs/methods/specs/au-stv-senate/1.md':
					'# Australian Senate STV, spec version 1\n\n## Counting',
				'docs/methods/specs/au-stv-senate/1.json': JSON.stringify({
					...spec,
					parameters: [{ id: 'seats', name: 'Seats', kind: 'size' }],
					fixedParameters,
					tieBreakPoints: [],
				}),
			};
		}

		it('accepts a spec version', () => {
			expect(specChanged({})).toEqual([]);
		});

		it('takes a spec version without its JSON as a spec version, not asking for expected parameters', () => {
			expect(specChanged({ [specFile]: undefined })).toEqual([
				'docs/methods/specs/plurality/1.json is missing. Each spec version has its JSON beside its page.',
			]);
		});

		it('reports a spec version without its JSON, a gap, and a title without its number', () => {
			expect(
				specChanged({
					[specFile]: undefined,
					'docs/methods/specs/plurality/3.md': specPage(),
					'docs/methods/specs/plurality/3.json': JSON.stringify(spec),
				}),
			).toEqual([
				'docs/methods/specs/plurality/1.json is missing. Each spec version has its JSON beside its page.',
				'docs/methods/specs/plurality has no spec version numbered 2, though it has 3. Versions are numbered from 1, with no gaps.',
				'docs/methods/specs/plurality/3.md\'s title is "Plurality, spec version 1", not "Plurality, spec version 3".',
			]);
		});

		it('reports JSON that breaks its schema, and checks the title anyway', () => {
			expect(
				specChanged({
					[pageFile]: specPage().replace('# Plurality,', '# First past the post,'),
					[specFile]: JSON.stringify({ ...spec, ballotType: 'single-choice' }),
				}),
			).toEqual([
				'docs/methods/specs/plurality/1.md\'s title is "First past the post, spec version 1", not "Plurality, spec version 1".',
				"docs/methods/specs/plurality/1.json: file/ballotType isn't a field the schema allows.",
			]);
		});

		it('reports versions of the ballot types and the tie-break framework that don’t exist', () => {
			expect(
				specChanged({
					[specFile]: JSON.stringify({
						...spec,
						ballotTypesVersion: 2,
						tieBreaksVersion: 2,
					}),
				}),
			).toEqual([
				`${specFile}: file/ballotTypesVersion is 2, but docs/methods/ballot-types has no version 2.`,
				`${specFile}: file/tieBreaksVersion is 2, but docs/methods/tie-breaks has no version 2.`,
			]);
		});

		it('reports a version of the ballot types without its ballot type', () => {
			const version2 = JSON.stringify({
				parameters: [],
				ballotTypes: [{ id: 'graded', name: 'Graded', parameters: [] }],
			});
			expect(
				specChanged({
					'docs/methods/ballot-types/2.json': version2,
					'docs/methods/ballot-types/2.md': '# Ballot types, version 2\n\n## Graded',
					[specFile]: JSON.stringify({ ...spec, ballotTypesVersion: 2 }),
				}),
			).toEqual([
				`${specFile}: file/ballotTypesVersion is 2, which doesn't define "single-choice", the ballot type its catalogue entry names.`,
			]);
		});

		it('says nothing more of a version of the ballot types with problems of its own', () => {
			expect(
				specChanged({
					'docs/methods/ballot-types/2.json': '[',
					'docs/methods/ballot-types/2.md': '# Ballot types, version 2\n\n## Graded',
					[specFile]: JSON.stringify({ ...spec, ballotTypesVersion: 2 }),
				}),
			).toEqual([
				expect.stringMatching(/^docs\/methods\/ballot-types\/2\.json isn't valid JSON/v),
			]);
		});

		it('reports a parameter that its ballot type takes already', () => {
			const senateSpec = {
				...spec,
				parameters: [
					{ id: 'seats', name: 'Seats', kind: 'size' },
					{ id: 'marked', name: 'Marked', kind: 'count' },
				],
				tieBreakPoints: [],
			};
			expect(
				specChanged({
					[entryFile]: JSON.stringify({ ...senate, expectedParameters: undefined }),
					'docs/methods/specs/au-stv-senate/1.md':
						'# Australian Senate STV, spec version 1\n\n## Counting',
					'docs/methods/specs/au-stv-senate/1.json': JSON.stringify(senateSpec),
				}),
			).toEqual([
				'docs/methods/specs/au-stv-senate/1.json: file/parameters/1/id is "marked", which its ballot type, "ranked", takes already. A spec version\'s parameters are those it adds to its ballot type\'s.',
			]);
		});

		it('accepts a parameter its ballot type takes, fixed at a value of its kind, and reports others', () => {
			expect(specChanged(senateFixing({ marked: { min: 1, max: 'all' } }))).toEqual([]);
			expect(
				specChanged(senateFixing({ marked: { min: 'all', max: 3 }, equalRankings: false })),
			).toEqual([
				'docs/methods/specs/au-stv-senate/1.json: file/fixedParameters/marked has a min of "all" and a max of 3, so in a poll with more than 3 options its min would be greater than its max. A value a spec version fixes suits every poll.',
				'docs/methods/specs/au-stv-senate/1.json: file/fixedParameters/equalRankings fixes "equalRankings", which its ballot type, "ranked", doesn\'t take in version 1 of the ballot types.',
			]);
		});

		it.each([
			['no section for them', specPage().replace('## Tie-break points', '## Ties')],
			['another heading', specPage().replace('### Tie for first', '### Tie for the most')],
			['a deeper heading', specPage().replace('### Tie for first', '#### Tie for first')],
			[
				'a heading in the next section',
				specPage().replace('### Tie for first', '## Examples\n\n### Tie for first'),
			],
		])('reports a tie-break point with %s', (_, text) => {
			expect(specChanged({ [pageFile]: text }).at(0)).toBe(
				`${specFile}: file/tieBreakPoints/0/id is "tie-for-first", but ${pageFile} has no ### heading under ## Tie-break points whose id is "tie-for-first". Each tie-break point is defined under its own heading.`,
			);
		});

		it('reports a heading under the tie-break points that isn’t one', () => {
			expect(
				specChanged({ [pageFile]: specPage('', '### Tie for first', '', 'Again.') }),
			).toEqual([
				`${pageFile} has the ### heading "Tie for first" under ## Tie-break points, but ${specFile} doesn't declare a tie-break point "tie-for-first-1". Each heading there defines one that the JSON declares.`,
			]);
		});

		it('reports a heading under the tie-break points that gives itself an id', () => {
			const page = specPage().replace('### Tie for first', '### Tie {#tie-for-first}');
			expect(specChanged({ [pageFile]: page })).toEqual([
				`${pageFile} has the ### heading "Tie {#tie-for-first}" under ## Tie-break points, which gives itself an id with {#…}. GitHub doesn't honour that, so a tie-break point's identifier is the id GitHub gives its heading's words.`,
				`${specFile}: file/tieBreakPoints/0/id is "tie-for-first", but ${pageFile} has no ### heading under ## Tie-break points whose id is "tie-for-first". Each tie-break point is defined under its own heading.`,
			]);
		});

		it('checks the directory of a voting method whose entry has problems, but not its titles', () => {
			expect(
				specChanged({
					'docs/methods/specs/plurality/method.json': '{}',
					'docs/methods/specs/plurality/3.md': '# Anything',
				}),
			).toEqual([
				'docs/methods/specs/plurality/3.json is missing. Each spec version has its JSON beside its page.',
				'docs/methods/specs/plurality has no spec version numbered 2, though it has 3. Versions are numbered from 1, with no gaps.',
				'docs/methods/specs/plurality/method.json: file/name is missing.',
				'docs/methods/specs/plurality/method.json: file/family is missing.',
				'docs/methods/specs/plurality/method.json: file/ballotType is missing.',
				'docs/methods/specs/plurality/method.json: file/elects is missing.',
				'docs/methods/specs/plurality/method.json: file/criteria is missing.',
			]);
		});

		it('reports a tie-break point in an explanatory section', () => {
			const page = specPage().replace(
				'## Tie-break points',
				'## Tie-break points\n\n_This section is explanatory._',
			);
			expect(specChanged({ [pageFile]: page })).toEqual([
				`${pageFile} defines the tie-break point "Tie for first" in an explanatory section. A count depends on its tie-break points, so they're normative.`,
			]);
		});

		it('reports a footnote that a normative section cites, but not one an explanatory section cites', () => {
			const page = specPage(
				'',
				'Or a coin is tossed.[^coin]',
				'',
				'## Voting criteria',
				'',
				'_This section is explanatory._',
				'',
				'See Black.[^black]',
				'',
				'[^coin]: As [Black (1958)](../../references.md#black-1958) has it.',
				'[^black]: [Black (1958)](../../references.md#black-1958).',
			);
			expect(specChanged({ [pageFile]: page })).toEqual([
				`${pageFile}'s normative section "Tie for first" cites a footnote. A footnote's text sits outside the section, where nothing checks that it never changes, so a normative section says what it means in its own text.`,
			]);
		});

		it('reports a voting criterion that the newest spec version doesn’t link', () => {
			const unlinked = specPage().replace('#condorcet-winner-criterion', '#voting-criteria');
			const criterion =
				"docs/methods/specs/plurality/2.md doesn't link docs/methods/criteria.md#condorcet-winner-criterion, though its catalogue entry lists that voting criterion. The newest spec version explains each verdict its catalogue entry records.";
			const version2 = {
				'docs/methods/specs/plurality/2.md': unlinked.replace('version 1', 'version 2'),
				'docs/methods/specs/plurality/2.json': JSON.stringify(spec),
			};
			expect(specChanged(version2)).toEqual([criterion]);
			expect(specChanged({ ...version2, [pageFile]: unlinked })).toEqual([criterion]);
			expect(
				specChanged({
					[pageFile]: unlinked,
					'docs/methods/specs/plurality/2.md': specPage().replace(
						'version 1',
						'version 2',
					),
					'docs/methods/specs/plurality/2.json': JSON.stringify(spec),
				}),
			).toEqual([]);
		});

		it('reports expected parameters left beside a spec version', () => {
			expect(
				specChanged({
					'docs/methods/specs/plurality/method.json': JSON.stringify(plurality),
				}),
			).toEqual([
				'docs/methods/specs/plurality/method.json: file/expectedParameters is still here, though the voting method has a spec version. The change that adds its first spec version moves its expected parameters into 1.json, and removes them here.',
			]);
		});
	});

	describe('what never changes', () => {
		const framework = '# Tie-break framework, version 1\n\n## The seed\n\nIt has 32 bytes.';
		const frameworkFile = 'docs/methods/tie-breaks/1.md';
		const merged = treeWith({ [frameworkFile]: framework });

		// The violations with the merged tree as the main branch, and these files changed since.
		function since(files: Readonly<Record<string, string | undefined>>): string[] {
			return changed({ [frameworkFile]: framework, ...files }, pages, baseFrom(merged));
		}

		const method = 'docs/methods/specs/plurality/method.json';
		const specFile = 'docs/methods/specs/plurality/1.md';

		// The tie-break framework, and Plurality's spec version 1 with this page, as merged.
		function mergedSpec(page: string): Record<string, string> {
			return {
				[frameworkFile]: framework,
				[method]: JSON.stringify({ ...plurality, expectedParameters: undefined }),
				[specFile]: page,
				'docs/methods/specs/plurality/1.json': JSON.stringify({
					ballotTypesVersion: 1,
					tieBreaksVersion: 1,
					parameters: [],
					tieBreakPoints: [],
				}),
			};
		}

		// Catalogue entries citing these references: Plurality's in its one voting criterion, and Australian Senate STV's for being proportional.
		function entries(
			pluralityCites: readonly string[],
			senateCites: readonly string[] = ['tideman-1995'],
		): Record<string, string> {
			const criterion = { ...plurality.criteria[0], sources: sourcesCiting(pluralityCites) };
			return {
				[method]: JSON.stringify({
					...plurality,
					criteria: [criterion],
					expectedParameters: undefined,
				}),
				[entryFile]: JSON.stringify({
					...senate,
					proportional: { value: true, sources: sourcesCiting(senateCites) },
				}),
			};
		}

		it('accepts merged versions that haven’t changed, or changed only where they may', () => {
			const values: unknown = JSON.parse(String(tree['docs/methods/ballot-types/1.json']));
			const reformatted = JSON.stringify(values, undefined, '\t');
			expect(since({})).toEqual([]);
			expect(
				since({
					[frameworkFile]: `${framework}\n\n## About\n\n_This section is explanatory._\n\nNew.`,
					'docs/methods/ballot-types/1.json': reformatted,
					'docs/methods/criteria.md': `${String(tree['docs/methods/criteria.md'])}\n\nMore.`,
				}),
			).toEqual([]);
		});

		it('reports a changed normative section', () => {
			expect(since({ [frameworkFile]: framework.replace('32', '64') })).toEqual([
				'docs/methods/tie-breaks/1.md\'s normative section "The seed" has changed since it was merged. A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").',
			]);
		});

		it('reports changed JSON, and a merged file that’s gone', () => {
			expect(
				since({
					'docs/methods/ballot-types/1.json': JSON.stringify({
						parameters: [],
						ballotTypes: [
							{ id: 'single-choice', name: 'Single choice', parameters: [] },
						],
					}),
					'docs/methods/ballot-types/1.md':
						'# Ballot types, version 1\n\n## Single choice',
					[frameworkFile]: undefined,
				}),
			).toEqual([
				'docs/methods/specs/au-stv-senate/method.json: file/ballotType names "ranked", which no version of the ballot types lists.',
				'docs/methods/ballot-types/1.json has changed since it was merged. A version\'s JSON never changes: a change is a new version (docs/methods/README.md, "What never changes").',
				'docs/methods/ballot-types/1.md no longer has the normative section "Ranked", which it had when it was merged. A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").',
				'docs/methods/tie-breaks/1.md is gone, though it was merged. A version\'s files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").',
			]);
		});

		it('reports a file the main branch lists but can’t read, and skips files that aren’t a version’s', () => {
			const unread = new Map<string, string>();
			const files = [
				frameworkFile,
				'docs/methods/criteria.md',
				'docs/methods/specs/plurality/method.json',
				'docs/methods/templates/1.md',
			];
			const base = { files, read: (file: string) => unread.get(file) };
			expect(changed({}, pages, base)).toEqual([
				`${frameworkFile} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
			]);
		});

		it('says why there’s nothing to compare with', () => {
			const why = "there's no origin/main or main. Fetch origin/main, or create main.";
			expect(changed({}, pages, why)).toEqual([
				`Nothing checks that a merged version in docs/methods hasn't changed, since the files where the branch left the main branch can't be read: ${why}`,
			]);
		});

		describe('a catalogue entry with a spec version', () => {
			const entry = JSON.stringify({ ...plurality, expectedParameters: undefined });
			const withSpec = {
				[method]: entry,
				'docs/methods/specs/plurality/1.md':
					'# Plurality, spec version 1\n\n## Counting\n\nSee [it](../../criteria.md#condorcet-winner-criterion).',
				'docs/methods/specs/plurality/1.json': JSON.stringify({
					ballotTypesVersion: 1,
					tieBreaksVersion: 1,
					parameters: [],
					tieBreakPoints: [],
				}),
			};
			const ranked = JSON.stringify({
				...plurality,
				ballotType: 'ranked',
				elects: 'several',
				proportional: { value: false, sources: [{ reference: 'felsenthal-2012' }] },
				criteria: [],
				expectedParameters: undefined,
			});

			it('compares the two fields even when today’s schema rejects the main branch’s entry', () => {
				const old = JSON.stringify({ ...JSON.parse(entry), condorcetConsistent: false });
				const base = baseFrom(
					treeWith({ [frameworkFile]: framework, ...withSpec, [method]: old }),
				);
				const now = JSON.stringify({ ...JSON.parse(entry), ballotType: 'ranked' });
				expect(
					changed(
						{ [frameworkFile]: framework, ...withSpec, [method]: now },
						pages,
						base,
					),
				).toEqual([
					`${method}: file/ballotType is "ranked", but was "single-choice" once the voting method had a spec version. Its ballot type never changes from its first spec version: counting another makes a separate voting method.`,
				]);
			});

			it('accepts an entry that hasn’t changed since', () => {
				const base = baseFrom(treeWith({ [frameworkFile]: framework, ...withSpec }));
				expect(changed({ [frameworkFile]: framework, ...withSpec }, pages, base)).toEqual(
					[],
				);
			});

			it('reports a ballot type, or a number elected, that changed since', () => {
				const base = baseFrom(treeWith({ [frameworkFile]: framework, ...withSpec }));
				expect(
					changed(
						{ [frameworkFile]: framework, ...withSpec, [method]: ranked },
						pages,
						base,
					),
				).toEqual([
					`${method}: file/ballotType is "ranked", but was "single-choice" once the voting method had a spec version. Its ballot type never changes from its first spec version: counting another makes a separate voting method.`,
					`${method}: file/elects is "several", but was "one" once the voting method had a spec version. Whether it elects one or several never changes from its first spec version: the other makes a separate voting method.`,
				]);
			});

			it.each([
				['had no spec version', treeWith({ [frameworkFile]: framework })],
				[
					'had an entry with neither field',
					treeWith({ [frameworkFile]: framework, ...withSpec, [method]: '{}' }),
				],
				[
					'had an entry that isn’t JSON',
					treeWith({ [frameworkFile]: framework, ...withSpec, [method]: '{' }),
				],
				[
					'had an entry that’s JSON null',
					treeWith({ [frameworkFile]: framework, ...withSpec, [method]: 'null' }),
				],
				[
					'had an entry that’s a JSON number',
					treeWith({ [frameworkFile]: framework, ...withSpec, [method]: '1' }),
				],
				[
					'had no entry',
					treeWith({ [frameworkFile]: framework, ...withSpec, [method]: undefined }),
				],
			])('says nothing of a voting method that %s on the main branch', (_, base) => {
				expect(
					changed(
						{ [frameworkFile]: framework, ...withSpec, [method]: ranked },
						pages,
						baseFrom(base),
					),
				).toEqual([]);
			});
		});

		describe('a golden dataset that a merged spec version names', () => {
			const datasetsFile = 'docs/methods/datasets.md';
			const datasets = [
				'# Golden datasets',
				'',
				'## Burlington mayoral election, 2009',
				'',
				'Its ballots have a Condorcet winner.',
				'',
				'**Source.** PrefLib.',
				'',
				'**Files.**',
				'',
				'| File | Bytes | SHA-256 |',
				'| --- | --: | --- |',
				'| [`b.toi`](https://example.com/b.toi) | 4,997 | `e229` |',
				'',
				'**Ballots.** 8,976 count.',
				'',
				'**Conversion.** Each line gives ballots,',
				'in order.',
				'',
				'1. A group ends the ballot.',
				'',
				'**Expected result.** Kiss is elected.',
				'',
				'**Notes.** More prefer Montroll.',
				'',
				'## Alaska special general election, 2022',
				'',
				'**Files.** None yet.',
				'',
				'## Glasgow City Council election, Govan, 2007',
				'',
				'**Expected result.** Five are elected.',
				'',
				'## Debian Project Leader election, 2006',
				'',
				'**Expected result.** None.',
			].join('\n');
			// The spec version's page, which names two golden datasets, and a third only in an explanatory section.
			const namingPage = [
				'# Plurality, spec version 1',
				'',
				'## Golden datasets',
				'',
				'[Burlington](../../datasets.md#burlington-mayoral-election-2009) and [Glasgow](../../datasets.md#glasgow-city-council-election-govan-2007) check it.',
				'',
				'## Voting criteria',
				'',
				'_This section is explanatory._',
				'',
				'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion), as [Alaska](../../datasets.md#alaska-special-general-election-2022) shows.',
			].join('\n');
			const merged = { ...mergedSpec(namingPage), [datasetsFile]: datasets };
			const rule = `What a golden dataset holds never changes once a spec version names it: a change is a new golden dataset, with a heading of its own (${datasetsFile}).`;
			const named = `${datasetsFile}'s golden dataset "burlington-mayoral-election-2009", which ${specFile} names,`;
			const mergedBase = baseFrom(treeWith(merged));

			// The violations with the spec version and the golden datasets merged, and the golden datasets' page now this, against this main branch.
			function datasetsNow(page: string | undefined, base: BaseFiles = mergedBase): string[] {
				return changed({ ...merged, [datasetsFile]: page }, pages, base);
			}

			it('accepts a golden dataset that holds what it did, and changes where they may be made', () => {
				const corrected = datasets
					.replace('Its ballots have', 'Its ballots, in PrefLib, have')
					.replace('PrefLib.', 'PrefLib, from the city.')
					.replace('example.com', 'example.org')
					.replace('ballots,\nin order.', 'ballots, in order.')
					.replace('8,976 count.', '8,976 ballots count.')
					.replace('None yet.', 'Two.')
					.replace('None.', 'Unknown.')
					.replace('More prefer', 'More voters prefer');
				expect(datasetsNow(datasets)).toEqual([]);
				expect(datasetsNow(corrected)).toEqual([]);
			});

			it.each([
				['Files', datasets.replace('`e229`', '`e230`')],
				['Conversion', datasets.replace('ends the ballot', 'is skipped')],
				['Expected result', datasets.replace('Kiss is', 'Wright is')],
			])('reports a changed %s part', (part, page) => {
				expect(datasetsNow(page)).toEqual([
					`${named} has changed its ${part} part since it was merged. ${rule}`,
				]);
			});

			it('reports a part given twice, though its last copy is what the part was', () => {
				const files = datasets.slice(
					datasets.indexOf('**Files.**'),
					datasets.indexOf('**Ballots.**'),
				);
				const page = datasets
					.replace('`e229`', '`e230`')
					.replace('**Conversion.**', (label) => `${files}${label}`);
				expect(datasetsNow(page)).toEqual([
					`${named} has changed its Files part since it was merged. ${rule}`,
				]);
			});

			it('reports a heading whose formatting alone has changed, as it’s written', () => {
				expect(datasetsNow(datasets.replace('## Burlington', '## _Burlington_'))).toEqual([
					`${named} has the heading "_Burlington_ mayoral election, 2009", not "Burlington mayoral election, 2009". ${rule}`,
				]);
			});

			it('reports a changed heading, and a part that’s gone, which leaves its text in the part before it', () => {
				const page = datasets
					.replace('mayoral election, 2009', 'Mayoral Election, 2009')
					.replace('**Expected result.** Kiss is elected.', 'Kiss is elected.');
				expect(datasetsNow(page)).toEqual([
					`${named} has the heading "Burlington Mayoral Election, 2009", not "Burlington mayoral election, 2009". ${rule}`,
					`${named} has changed its Conversion part since it was merged. ${rule}`,
					`${named} has changed its Expected result part since it was merged. ${rule}`,
				]);
			});

			// The message for a named golden dataset that's gone.
			const gone = (id: string) =>
				`${datasetsFile} no longer has the golden dataset "${id}", which ${specFile} names. ${rule}`;

			it.each([
				[
					'under a heading whose id differs',
					datasets.replace(', 2009', ' in 2009, Vermont'),
					[gone('burlington-mayoral-election-2009')],
				],
				[
					'with the page it was on',
					undefined,
					[
						gone('burlington-mayoral-election-2009'),
						gone('glasgow-city-council-election-govan-2007'),
					],
				],
			])('reports a golden dataset that’s gone, %s', (_, page, messages) => {
				expect(datasetsNow(page)).toEqual(messages);
			});

			it.each([
				[
					'no spec version',
					treeWith({ [frameworkFile]: framework, [datasetsFile]: datasets }),
				],
				[
					'no such golden dataset',
					treeWith({
						...merged,
						[datasetsFile]: datasets.replace('## Burlington', '## Boston'),
					}),
				],
				['no golden datasets', treeWith({ ...merged, [datasetsFile]: undefined })],
			])('says nothing of a golden dataset when the main branch had %s', (_, base) => {
				expect(
					datasetsNow(datasets.replace('Kiss is', 'Wright is'), baseFrom(base)),
				).toEqual([]);
			});

			it('reports a golden datasets page the main branch lists but can’t read', () => {
				const files = treeWith(merged);
				const base = {
					files: Object.keys(files),
					read: (file: string) => (file === datasetsFile ? undefined : files[file]),
				};
				expect(datasetsNow(datasets, base)).toEqual([
					`${datasetsFile} can't be read where the branch left the main branch, so nothing checks that a golden dataset a merged spec version names hasn't changed since.`,
				]);
			});

			// The rule a merged spec version breaks when what it names changes.
			const namingRule = `The golden datasets a merged spec version names never change (docs/methods/README.md, "What never changes").`;

			it('reports a merged spec version whose link now leads to another golden dataset', () => {
				const page = namingPage.replace(
					'#burlington-mayoral-election-2009',
					'#debian-project-leader-election-2006',
				);
				expect(changed({ ...merged, [specFile]: page }, pages, mergedBase)).toEqual([
					`${specFile} no longer names the golden dataset "burlington-mayoral-election-2009", which it named when it was merged. ${namingRule}`,
					`${specFile} names the golden dataset "debian-project-leader-election-2006", which it didn't name when it was merged. ${namingRule}`,
				]);
			});

			it('follows a reference link in a normative section to its first definition, wherever that is', () => {
				const page = [
					'# Plurality, spec version 1',
					'',
					'## Golden datasets',
					'',
					'[Burlington] checks it.',
					'',
					'[glasgow]: ../../datasets.md#glasgow-city-council-election-govan-2007',
					'',
					'## Voting criteria',
					'',
					'_This section is explanatory._',
					'',
					'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion), as [Glasgow][glasgow] shows.',
					'',
					'[burlington]: ../../datasets.md#burlington-mayoral-election-2009',
					'[burlington]: ../../datasets.md#debian-project-leader-election-2006',
				].join('\n');
				const withPage = { ...merged, [specFile]: page };
				const base = baseFrom(treeWith(withPage));
				const results = datasets
					.replace('Kiss is', 'Wright is')
					.replace('Five are', 'Four are')
					.replace('None.', 'Towns.');
				expect(changed({ ...withPage, [datasetsFile]: results }, pages, base)).toEqual([
					`${named} has changed its Expected result part since it was merged. ${rule}`,
				]);
			});

			it('says no more than that a merged spec version is gone', () => {
				expect(changed({ ...merged, [specFile]: undefined }, pages, mergedBase)).toEqual([
					`${specFile} is missing. Each spec version has a page beside its JSON.`,
					`${specFile} is gone, though it was merged. A version's files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").`,
				]);
			});

			it('names nothing from a spec version the main branch lists but can’t read', () => {
				const files = treeWith(merged);
				const base = {
					files: Object.keys(files),
					read: (file: string) => (file === specFile ? undefined : files[file]),
				};
				expect(datasetsNow(datasets.replace('Kiss is', 'Wright is'), base)).toEqual([
					`${specFile} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
				]);
			});
		});

		describe('a reference that a merged spec version cites', () => {
			const referencesFile = 'docs/methods/references.json';
			// The spec version's page, which cites Felsenthal (2012) in a normative section, and Tideman (1995) only in an explanatory one.
			const citingPage = [
				'# Plurality, spec version 1',
				'',
				'## Official rules',
				'',
				'It follows [Felsenthal (2012)][rules].',
				'',
				'## Voting criteria',
				'',
				'_This section is explanatory._',
				'',
				'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion) ([Tideman, 1995](../../references.md#tideman-1995)).',
				'',
				'[rules]: ../../references.md#felsenthal-2012',
			].join('\n');
			const merged = mergedSpec(citingPage);
			const mergedBase = baseFrom(treeWith(merged));
			const others = list.references.slice(1);
			// A second work by Felsenthal in 2012, whose title comes after the first's.
			const second = { ...felsenthal, id: 'felsenthal-2012b', title: 'Voting procedures' };
			// The spec version's page with a link that gives its target in place of its reference link.
			const inline = citingPage
				.replace(
					'[Felsenthal (2012)][rules]',
					'[Felsenthal (2012)](../../references.md#felsenthal-2012)',
				)
				.replace('\n\n[rules]: ../../references.md#felsenthal-2012', '');

			// The reference list and its page, with these references.
			function withList(...references: ReferencesFile['references']): Record<string, string> {
				const file = { references };
				return {
					[referencesFile]: JSON.stringify(file),
					'docs/methods/references.md': referencesPage(file),
				};
			}

			// The merged files, with these works by Felsenthal in 2012 in the reference list, each cited by Plurality's catalogue entry, and its spec version's page this.
			function withWorks(works: readonly Reference[], page: string): Record<string, string> {
				return {
					...merged,
					...withList(...works, ...others),
					[method]: JSON.stringify({
						...plurality,
						criteria: [
							{
								...plurality.criteria[0],
								sources: works.map(({ id }) => ({ reference: id })),
							},
						],
						expectedParameters: undefined,
					}),
					[specFile]: page,
				};
			}

			// The merged files, with Felsenthal (2012) renamed `felsenthal-2012a` beside a second work, and its entry this.
			function renamed(entry: typeof felsenthal): Record<string, string> {
				const page = citingPage.replace('#felsenthal-2012', () => `#${entry.id}`);
				return withWorks([entry, second], page);
			}

			// Works by Felsenthal in 2012 with these titles, in order, each with the letter APA gives it.
			function lettered(...titles: string[]): (typeof felsenthal)[] {
				return titles.map((title, index) => {
					return {
						...felsenthal,
						id: `felsenthal-2012${String.fromCodePoint(97 + index)}`,
						title,
					};
				});
			}

			// The spec version's page, citing these references in its normative section by links that give their targets.
			function citing(...ids: string[]): string {
				const links = ids.map((id) => `[Felsenthal (2012)](../../references.md#${id})`);
				return inline.replace(
					'[Felsenthal (2012)](../../references.md#felsenthal-2012)',
					() => links.join(' and '),
				);
			}

			// The rule a merged spec version breaks when what it cites changes.
			const rule = `A merged spec version's normative sections always cite the same references (docs/methods/README.md, "References").`;
			// The rule a reference breaks when nothing holds what a merged spec version cited.
			const identityRule = `A reference that a merged spec version cites from a normative section keeps its identifier, apart from the letter after its year, which its citation follows only while its entry is unchanged (docs/methods/README.md, "References").`;

			// The messages for a merged spec version that no longer cites one reference, and cites another.
			function recited(was: string, is: string): string[] {
				return [
					`${specFile} no longer cites the reference "${was}", which it cited when it was merged. ${rule}`,
					`${specFile} cites the reference "${is}", which it didn't cite when it was merged. ${rule}`,
				];
			}

			it('accepts a citation that leads where it did, a correction in place, and a changed explanatory citation', () => {
				const corrected = withList(
					{ ...felsenthal, title: 'Paradoxes of voting' },
					...others,
				);
				const explanatory = citingPage.replace('#tideman-1995', '#black-1958');
				expect(changed(merged, pages, mergedBase)).toEqual([]);
				expect(changed({ ...merged, ...corrected }, pages, mergedBase)).toEqual([]);
				expect(changed({ ...merged, [specFile]: explanatory }, pages, mergedBase)).toEqual(
					[],
				);
			});

			it('follows a reference renamed beside a second work by the same authors in the same year', () => {
				expect(
					changed(renamed({ ...felsenthal, id: 'felsenthal-2012a' }), pages, mergedBase),
				).toEqual([]);
			});

			it('reports a reference renamed with an entry that changed too, saying why', () => {
				const entry = { ...felsenthal, id: 'felsenthal-2012a', publisher: 'Springer Cham' };
				expect(changed(renamed(entry), pages, mergedBase)).toEqual([
					`${specFile} cited the reference "felsenthal-2012" when it was merged. ${referencesFile} no longer lists "felsenthal-2012", and no reference there has the entry it had. ${identityRule}`,
					`${specFile} cites the reference "felsenthal-2012a", which it didn't cite when it was merged. ${rule}`,
					`${referencesFile} has changed an entry among "felsenthal-2012a", "felsenthal-2012b", the works by the same authors in the same year, while adding or removing one of them, so their citations can't follow them by their entries. Change a reference's entry in one branch, and add or remove another work by the same authors in the same year in another (docs/methods/README.md, "References").`,
				]);
			});

			it('reports a citation whose identifier passed to another work, once a third one moved the letters on', () => {
				const base = treeWith(
					withWorks(lettered('Alpha', 'Charlie'), citing('felsenthal-2012b')),
				);
				const files = withWorks(
					lettered('Alpha', 'Bravo', 'Charlie'),
					citing('felsenthal-2012b'),
				);
				expect(changed(files, pages, baseFrom(base))).toEqual([
					`${specFile} doesn't cite the reference "felsenthal-2012c", which it cited as "felsenthal-2012b" when it was merged. ${rule}`,
					`${specFile} cites the reference "felsenthal-2012b", which it didn't cite when it was merged. ${rule}`,
				]);
			});

			it('follows two citations whose letters both moved on', () => {
				const was = citing('felsenthal-2012a', 'felsenthal-2012b');
				const base = treeWith(withWorks(lettered('Alpha', 'Charlie'), was));
				const is = citing('felsenthal-2012b', 'felsenthal-2012c');
				const files = withWorks(lettered('Aardvark', 'Alpha', 'Charlie'), is);
				expect(changed(files, pages, baseFrom(base))).toEqual([]);
			});

			it('reports a citation whose identifier now has another reference’s entry from then, though the page and the catalogue entry still cite it', () => {
				const base = treeWith(
					withWorks(lettered('Bravo', 'Charlie'), citing('felsenthal-2012a')),
				);
				const files = withWorks(lettered('Charlie', 'Delta'), citing('felsenthal-2012a'));
				expect(changed(files, pages, baseFrom(base))).toEqual([
					`${specFile} cited the reference "felsenthal-2012a" when it was merged. "felsenthal-2012a" now has the entry another reference had then, and no reference has the entry it had. ${identityRule}`,
					`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
				]);
			});

			it.each([
				['its link definition', citingPage],
				['a link that gives its target', inline],
			])(
				'reports a normative citation that now leads to another reference, by %s',
				(_, page) => {
					const base = baseFrom(treeWith({ ...merged, [specFile]: page }));
					const elsewhere = page.replace('#felsenthal-2012', '#black-1958');
					expect(changed({ ...merged, [specFile]: elsewhere }, pages, base)).toEqual(
						recited('felsenthal-2012', 'black-1958'),
					);
				},
			);

			it('says nothing of a spec version the main branch didn’t have', () => {
				const page = citingPage.replace('#felsenthal-2012', '#black-1958');
				const base = baseFrom(treeWith({ [frameworkFile]: framework }));
				expect(changed({ ...merged, [specFile]: page }, pages, base)).toEqual([]);
			});

			const files = treeWith(merged);

			it('follows a rename against a main-branch list that today’s schema rejects', () => {
				const older = {
					references: [felsenthal, { ...others[0], volume: 9 }, ...others.slice(1)],
				};
				const base = baseFrom({ ...files, [referencesFile]: JSON.stringify(older) });
				expect(
					changed(renamed({ ...felsenthal, id: 'felsenthal-2012a' }), pages, base),
				).toEqual([]);
			});

			it.each([
				[
					'can’t read',
					{
						files: Object.keys(files),
						read: (file: string) => (file === referencesFile ? undefined : files[file]),
					},
				],
				['reads as no list', baseFrom({ ...files, [referencesFile]: '{}' })],
				[
					'reads as a list of things without identifiers',
					baseFrom({ ...files, [referencesFile]: '{ "references": [1] }' }),
				],
			])('reports a reference list the main branch %s, and follows no rename', (_, base) => {
				expect(
					changed(renamed({ ...felsenthal, id: 'felsenthal-2012a' }), pages, base),
				).toEqual([
					...recited('felsenthal-2012', 'felsenthal-2012a'),
					`${referencesFile} can't be read as a list of references where the branch left the main branch, so a reference whose identifier has passed to another work since can't be told from it.`,
				]);
			});

			// The renamed files, with this reference list in place of theirs.
			function renamedWith(json: string): Record<string, string> {
				return {
					...renamed({ ...felsenthal, id: 'felsenthal-2012a' }),
					[referencesFile]: json,
				};
			}

			it.each([
				['that isn’t JSON, comparing nothing', renamedWith('{')],
				[
					'that today’s schema rejects, still following a rename',
					renamedWith(
						JSON.stringify({
							references: [
								{ ...felsenthal, id: 'felsenthal-2012a' },
								{ ...second, pages: '1–9' },
								...others,
							],
						}),
					),
				],
			])('adds nothing to what’s reported of a reference list %s', (_, tree) => {
				const reported = changed(tree, pages, emptyBase);
				expect(reported).not.toEqual([]);
				expect(changed(tree, pages, mergedBase)).toEqual(reported);
			});

			describe('a reference whose identifier passes to another work', () => {
				// Alpha and Charlie, `felsenthal-2012a` and `felsenthal-2012b` on the main branch.
				const alphaAndCharlie = lettered('Alpha', 'Charlie');
				const guide = 'docs/guide.md';

				// The main branch, where Plurality's catalogue entry cites Alpha and Charlie. Its spec version's page cites Alpha from its normative section, and these files are there too.
				function mainWith(files: Readonly<Record<string, string>> = {}): BaseFiles {
					const works = withWorks(alphaAndCharlie, citing('felsenthal-2012a'));
					return baseFrom(
						treeWith({
							...works,
							...entries(['felsenthal-2012a', 'felsenthal-2012b']),
							...files,
						}),
					);
				}

				// The violations once Bravo, added between them, moves Charlie's letter on, so that `felsenthal-2012b` passes from Charlie to Bravo, with Plurality's catalogue entry citing these references and these files changed. Australian Senate STV's entry cites Bravo and Charlie, which are new to it, so that every reference is cited whatever Plurality's entry cites.
				function moved(
					pluralityCites: readonly string[],
					files: Readonly<Record<string, string | undefined>> = {},
					base = mainWith(),
				): string[] {
					const works = withWorks(
						lettered('Alpha', 'Bravo', 'Charlie'),
						citing('felsenthal-2012a'),
					);
					const senateCites = ['tideman-1995', 'felsenthal-2012b', 'felsenthal-2012c'];
					return changed(
						{ ...works, ...entries(pluralityCites, senateCites), ...files },
						pages,
						base,
					);
				}

				// What the check says of a citation still of `felsenthal-2012b`, which named Charlie, now `felsenthal-2012c`.
				const advice = `That work is "felsenthal-2012c" now, since the letter after its year moved, so cite "felsenthal-2012c" instead. To cite the work that's "felsenthal-2012b" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`;

				it('reports a catalogue entry that still cites the identifier, at the citation', () => {
					expect(moved(['felsenthal-2012a', 'felsenthal-2012b'])).toEqual([
						`${method}: file/criteria/0/sources/1/reference cites the reference "felsenthal-2012b", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
					]);
				});

				it('reports a scenario that still cites the identifier, and accepts one that follows the work', () => {
					const file = 'docs/methods/scenarios/spoiler-effect.json';
					const base = mainWith({ [file]: scenarioCiting('felsenthal-2012b') });
					const followed = ['felsenthal-2012a', 'felsenthal-2012c'];
					expect(
						moved(followed, { [file]: scenarioCiting('felsenthal-2012b') }, base),
					).toEqual([
						`${file}: file/sources/0/reference cites the reference "felsenthal-2012b", as the scenario did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
					]);
					expect(
						moved(followed, { [file]: scenarioCiting('felsenthal-2012c') }, base),
					).toEqual([]);
				});

				it('accepts a catalogue entry that follows the work, or that cites the new work as well', () => {
					expect(moved(['felsenthal-2012a', 'felsenthal-2012c'])).toEqual([]);
					expect(
						moved(['felsenthal-2012a', 'felsenthal-2012b', 'felsenthal-2012c']),
					).toEqual([]);
				});

				it('reports an entry left as it was when a new first work moves every letter on, one identifier at a time', () => {
					// Aardvark comes first, so Alpha is `felsenthal-2012b` and Charlie `felsenthal-2012c`. Australian Senate STV's entry cites all three, which are new to it, so that every reference is cited.
					const works = withWorks(
						lettered('Aardvark', 'Alpha', 'Charlie'),
						citing('felsenthal-2012b'),
					);
					const senateCites = [
						'tideman-1995',
						'felsenthal-2012a',
						'felsenthal-2012b',
						'felsenthal-2012c',
					];
					const citing2012 = (...ids: string[]): string[] =>
						changed({ ...works, ...entries(ids, senateCites) }, pages, mainWith());
					// Left as it was, it reports `felsenthal-2012b`, whose work is Charlie's, since `felsenthal-2012a` seems to cite Aardvark beside Alpha's new identifier.
					expect(citing2012('felsenthal-2012a', 'felsenthal-2012b')).toEqual([
						`${method}: file/criteria/0/sources/1/reference cites the reference "felsenthal-2012b", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
					]);
					// Once Charlie is followed, it reports `felsenthal-2012a`, whose work is Alpha's.
					expect(citing2012('felsenthal-2012a', 'felsenthal-2012c')).toEqual([
						`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. That work is "felsenthal-2012b" now, since the letter after its year moved, so cite "felsenthal-2012b" instead. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
					]);
					expect(citing2012('felsenthal-2012b', 'felsenthal-2012c')).toEqual([]);
				});

				it.each([
					['in docs/', guide, 'Guide'],
					['in docs/methods/', 'docs/methods/families/plurality.md', 'Plurality voting'],
				])('reports a page %s that still links to the identifier', (_, file, title) => {
					const page = linking(title, 'felsenthal-2012b');
					const base = mainWith({ [file]: page });
					expect(
						moved(['felsenthal-2012a', 'felsenthal-2012c'], { [file]: page }, base),
					).toEqual([
						`${file} links to the reference "felsenthal-2012b", as it did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
					]);
					const followed = { [file]: linking(title, 'felsenthal-2012c') };
					expect(moved(['felsenthal-2012a', 'felsenthal-2012c'], followed, base)).toEqual(
						[],
					);
				});

				it('reports an explanatory section of a merged spec version that still links to the identifier', () => {
					const page = citingPage
						.replace('#felsenthal-2012', '#felsenthal-2012a')
						.replace('#tideman-1995', '#felsenthal-2012b');
					const base = mainWith({ [specFile]: page });
					expect(
						moved(['felsenthal-2012a', 'felsenthal-2012c'], { [specFile]: page }, base),
					).toEqual([
						`${specFile} links to the reference "felsenthal-2012b", as it did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
					]);
				});

				it('accepts a page the main branch didn’t have that links to the identifier, for the new work', () => {
					const files = { [guide]: linking('Guide', 'felsenthal-2012b') };
					expect(moved(['felsenthal-2012a', 'felsenthal-2012c'], files)).toEqual([]);
				});

				it('reads a catalogue entry on the main branch whatever its shape', () => {
					const older = JSON.stringify({
						...plurality,
						proportional: 'none',
						criteria: [
							{ sources: [{ reference: 7 }, { reference: 'felsenthal-2012b' }] },
							'none',
						],
					});
					const base = mainWith({ [method]: older });
					expect(moved(['felsenthal-2012a', 'felsenthal-2012b'], {}, base)).toEqual([
						`${method}: file/criteria/0/sources/1/reference cites the reference "felsenthal-2012b", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
					]);
				});

				it('leaves an identifier that’s no longer listed to the check that what an entry cites exists', () => {
					// Charlie is removed, so Alpha needs no letter, and neither identifier is listed.
					const works = withWorks(
						[{ ...felsenthal, title: 'Alpha' }],
						citing('felsenthal-2012'),
					);
					const files = { ...works, ...entries(['felsenthal-2012', 'felsenthal-2012b']) };
					expect(changed(files, pages, mainWith())).toEqual([
						`${method}: file/criteria/0/sources/1/reference names "felsenthal-2012b", which ${referencesFile} doesn't list.`,
					]);
				});

				it('compares no place that’s gone, or that the main branch lists but can’t read', () => {
					const page = linking('Gone', 'felsenthal-2012b');
					const criterion = {
						...plurality.criteria[0],
						sources: sourcesCiting(['felsenthal-2012b']),
					};
					const gone = {
						'docs/gone.md': page,
						'docs/methods/specs/gone/method.json': JSON.stringify({
							...plurality,
							criteria: [criterion],
						}),
					};
					const main = mainWith(gone);
					const unread = ['docs/unread.md', 'docs/methods/specs/unread/method.json'];
					const base = {
						files: [...main.files, ...unread],
						read: (file: string) => main.read(file),
					};
					expect(moved(['felsenthal-2012a', 'felsenthal-2012c'], {}, base)).toEqual([]);
				});

				describe('a reference whose entry changes as the letters move', () => {
					// The URL a corrected work has.
					const correction = { url: 'https://example.invalid/corrected' };
					// What the check says after the works it lists.
					const rule = `the works by the same authors in the same year, while adding or removing one of them, so their citations can't follow them by their entries. Change a reference's entry in one branch, and add or remove another work by the same authors in the same year in another (docs/methods/README.md, "References").`;

					// The violations once works with the titles `after` replace those with the titles `then` on the main branch, each lettered by `works`, with the one titled `corrected` corrected. Plurality's catalogue entry cites each of them, and its spec version's page cites the first from its normative section.
					function replaced(
						works: (...titles: string[]) => readonly Reference[],
						then: readonly string[],
						after: readonly string[],
						corrected?: string,
					): string[] {
						const before = works(...then);
						const now = works(...after).map((work) =>
							work.title === corrected ? { ...work, ...correction } : work,
						);
						const page = citing(String(before[0]?.id));
						const base = treeWith({
							...withWorks(before, page),
							...entries(before.map(({ id }) => id)),
						});
						const files = {
							...withWorks(now, page),
							...entries(now.map(({ id }) => id)),
						};
						return changed(files, pages, baseFrom(base));
					}

					it.each([
						['a year', lettered, 'felsenthal-2012'],
						['no date', letteredPages, 'australian-electoral-commission-nd-'],
					])(
						'reports an entry changed as another work by the same authors with %s is added, and not one or the other alone',
						(_, works, stem) => {
							const three = ['a', 'b', 'c']
								.map((letter) => `"${stem}${letter}"`)
								.join(', ');
							const corrected = replaced(
								works,
								['Alpha', 'Charlie'],
								['Alpha', 'Bravo', 'Charlie'],
								'Charlie',
							);
							expect(corrected).toEqual([
								`${referencesFile} has changed an entry among ${three}, ${rule}`,
							]);
							expect(
								replaced(
									works,
									['Alpha', 'Charlie'],
									['Alpha', 'Charlie'],
									'Charlie',
								),
							).toEqual([]);
							expect(
								replaced(
									works,
									['Alpha', 'Charlie'],
									['Alpha', 'Bravo', 'Charlie'],
								),
							).toEqual([]);
						},
					);

					it('reports an entry changed as a work is added after it, though its letter stays', () => {
						const three = '"felsenthal-2012a", "felsenthal-2012b", "felsenthal-2012c"';
						expect(
							replaced(
								lettered,
								['Alpha', 'Charlie'],
								['Alpha', 'Charlie', 'Delta'],
								'Alpha',
							),
						).toEqual([
							`${referencesFile} has changed an entry among ${three}, ${rule}`,
						]);
					});
				});

				describe('once a work is removed, moving the letters back', () => {
					// Alpha, Bravo and Charlie on the main branch, and once Alpha is removed, when Bravo is `felsenthal-2012a` and Charlie `felsenthal-2012b`.
					const then = lettered('Alpha', 'Bravo', 'Charlie');
					const after = lettered('Bravo', 'Charlie');

					// The main branch, with Plurality's catalogue entry citing these references, and its spec version's page citing Charlie from its normative section.
					function mainCiting(...ids: string[]): BaseFiles {
						const works = withWorks(then, citing('felsenthal-2012c'));
						return baseFrom(treeWith({ ...works, ...entries(ids) }));
					}

					// The violations once Alpha is removed, with Plurality's catalogue entry citing these references, and its spec version's page following Charlie.
					function removed(base: BaseFiles, ...ids: string[]): string[] {
						const works = withWorks(after, citing('felsenthal-2012b'));
						const senateCites = [
							'tideman-1995',
							'felsenthal-2012a',
							'felsenthal-2012b',
						];
						return changed({ ...works, ...entries(ids, senateCites) }, pages, base);
					}

					it('reports an entry that still cites the removed work’s identifier, which no reference has the entry of', () => {
						expect(removed(mainCiting('felsenthal-2012a'), 'felsenthal-2012a')).toEqual(
							[
								`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
							],
						);
					});

					it('accepts an entry whose citation of the identifier follows another work to it', () => {
						const base = mainCiting('felsenthal-2012a', 'felsenthal-2012b');
						expect(removed(base, 'felsenthal-2012a')).toEqual([]);
					});

					it('reports an entry left as it was, at the removed work’s identifier', () => {
						const base = mainCiting('felsenthal-2012a', 'felsenthal-2012b');
						expect(removed(base, 'felsenthal-2012a', 'felsenthal-2012b')).toEqual([
							`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
						]);
					});
				});
			});
		});
	});
});

describe('goldenDatasetsNamedIn', () => {
	const root = path.resolve(import.meta.dirname, '..', '..');
	const pageFile = 'docs/methods/specs/schulze/1.md';

	it('names each golden dataset a normative section links, and none that an explanatory one does', () => {
		const text = [
			'# Schulze, version 1',
			'',
			'## Golden datasets',
			'',
			'The [Debian election](../../datasets.md#debian-project-leader-election-2006) and [Glasgow][govan] check it.',
			'',
			'[govan]: ../../datasets.md#glasgow-city-council-election-govan-2007',
			'',
			'## Where its rules come from',
			'',
			'_This section is explanatory._',
			'',
			'[Burlington](../../datasets.md#burlington-mayoral-election-2009) and [the references](../../references.md#tideman-1987) are cited.',
		].join('\n');
		expect([...goldenDatasetsNamedIn(root, pageFile, text)]).toStrictEqual([
			'debian-project-leader-election-2006',
			'glasgow-city-council-election-govan-2007',
		]);
	});
});
