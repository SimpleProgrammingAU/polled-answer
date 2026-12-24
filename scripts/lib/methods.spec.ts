// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { ReferencesFile } from '../../packages/api/src/method-files.ts';
import {
	ballotTypesPage,
	entryFile,
	filesFrom,
	linkedPages,
	plurality,
	referenceList,
	scenarioCiting,
	senate,
	tree,
	treeWith,
	type FileTexts,
} from './methods-tree.ts';
import { ballotTypesViolations, goldenDatasetsNamedIn, methodsViolations } from './methods.ts';
import { referencesPage } from './references.ts';

const directory = 'docs/methods/ballot-types';

// The JSON for ballot types with these identifiers and names, which take no parameters.
function json(...ballotTypes: [id: string, name: string][]): string {
	return JSON.stringify({
		parameters: [],
		ballotTypes: ballotTypes.map(([id, name]) => ({ id, name, parameters: [] })),
	});
}

// The violations in version 1 of the ballot types, with these files.
function violations(jsonText: string, pageText: string): string[] {
	return ballotTypesViolations(directory, 1, jsonText, pageText).violations;
}

const schemaError =
	'docs/methods/ballot-types/1.json: file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"';

describe('ballotTypesViolations', () => {
	it.each([
		['a heading for each ballot type', ballotTypesPage('## Ranked', '', '## Scored')],
		[
			'headings among others, in the same order',
			ballotTypesPage('## About', '', '## Ranked', '', '## Ballots', '', '## Scored'),
		],
		['a heading underlined with dashes', ballotTypesPage('Ranked', '------', '', '## Scored')],
	])('accepts %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked'], ['scored', 'Scored']), text)).toEqual([]);
	});

	it('rejects headings in another order from the JSON’s', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				ballotTypesPage('## Scored', '', '## Ranked', '', '## Graded'),
			),
		).toEqual([
			'docs/methods/ballot-types/1.md has the ballot types\' headings in the order "Scored", "Ranked", "Graded", but docs/methods/ballot-types/1.json lists them as "Ranked", "Scored", "Graded". The page follows the JSON\'s order.',
		]);
	});

	it('rejects a file that isn’t JSON', () => {
		expect(violations('{ "ballotTypes": [', ballotTypesPage())).toEqual([
			expect.stringMatching(
				/^docs\/methods\/ballot-types\/1\.json isn't valid JSON: SyntaxError: /v,
			),
		]);
	});

	it('rejects a file that breaks the schema, naming each problem', () => {
		expect(violations(json(['Ranked', 'Ranked']), ballotTypesPage('## Ranked'))).toEqual([
			schemaError,
		]);
	});

	it('rejects a repeated identifier', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['ranked', 'Ranked again']),
				ballotTypesPage('## Ranked'),
			),
		).toEqual([
			'docs/methods/ballot-types/1.json: file/ballotTypes/1/id repeats "ranked", from file/ballotTypes/0/id.',
		]);
	});

	it('gives what the JSON holds, or nothing when it has problems', () => {
		const text = json(['ranked', 'Ranked']);
		expect(
			ballotTypesViolations(directory, 1, text, ballotTypesPage('## Ranked')).parsed,
		).toEqual({
			parameters: [],
			ballotTypes: [{ id: 'ranked', name: 'Ranked', parameters: [] }],
		});
		expect(ballotTypesViolations(directory, 1, '[', ballotTypesPage()).parsed).toBeUndefined();
	});

	it.each([
		['no heading', ballotTypesPage('Ranked ballots are lists.')],
		['a heading in other words', ballotTypesPage('## Ranked ballots')],
		['a heading in another case', ballotTypesPage('## ranked')],
		['a heading at another level', ballotTypesPage('### Ranked')],
		['a heading in a code span', ballotTypesPage('## `Ranked`')],
		['a heading inside a code block', ballotTypesPage('```md', '## Ranked', '```')],
	])('rejects %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked']), text)).toEqual([
			'docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.',
		]);
	});

	it('names each ballot type without a heading', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				ballotTypesPage('## Scored'),
			),
		).toHaveLength(2);
	});
});

// The violations in the valid tree, with these files changed. A file that's `undefined` is left out.
function changed(files: FileTexts, onPages = linkedPages): string[] {
	return methodsViolations(filesFrom(treeWith(files), onPages));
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
				references: referenceList.references.map((reference) => {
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
				...referenceList,
				references: [
					...referenceList.references,
					{
						...referenceList.references[0],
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
				changed({
					'docs/methods/references.md': `${referencesPage(referenceList)}\nAn edit.\n`,
				}),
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
