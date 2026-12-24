// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { methodCatalogue, servedCatalogue } from './catalogue.ts';
import { filesFrom } from './methods-tree.ts';
import { servedFileViolations } from './served-files.ts';

const marked = { id: 'marked', name: 'Options marked', kind: 'count' };
const equalRankings = { id: 'equalRankings', name: 'Equal rankings', kind: 'boolean' };
const seats = { id: 'seats', name: 'Seats', kind: 'size' };

// The ballot types, whose ranked ballots have this name.
function ballotTypes(ranked: string): string {
	return JSON.stringify({
		parameters: [equalRankings, marked],
		ballotTypes: [
			{ id: 'single-choice', name: 'Single choice', parameters: [] },
			{ id: 'ranked', name: ranked, parameters: ['marked', 'equalRankings'] },
		],
	});
}

const plurality = {
	name: 'Plurality',
	family: 'plurality',
	ballotType: 'single-choice',
	elects: 'one',
	criteria: [
		{
			criterion: 'condorcet-winner-criterion',
			passes: false,
			sources: [{ reference: 'tideman-1995', at: 'p. 27' }, { reference: 'black-1958' }],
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
};
const firstVersion = {
	ballotTypesVersion: 1,
	tieBreaksVersion: 1,
	parameters: [seats],
	fixedParameters: { equalRankings: false },
	tieBreakPoints: [{ id: 'tie-for-exclusion' }],
};

const senateDirectory = 'docs/methods/specs/au-stv-senate';

// Where the catalogue's links lead, before each page's path from the repository's root.
const main = 'https://github.com/SimpleProgrammingAU/polled-answer/blob/main';

// A version of the ballot types' page, with a section for each of these.
function ballotTypesPageOf(version: number, ...names: string[]): string {
	const title = `# Ballot types, version ${String(version)}`;
	return [title, ...names.map((name) => `## ${name}`)].join('\n\n');
}

// A valid docs/methods/, with the voting methods' directories out of order.
const repo: Readonly<Record<string, string>> = {
	'docs/methods/ballot-types/1.json': ballotTypes('Ranked'),
	'docs/methods/ballot-types/1.md': ballotTypesPageOf(1, 'Single choice', 'Ranked'),
	'docs/methods/criteria.md':
		'# Voting criteria\n\n## Condorcet winner criterion\n\nText.\n\n### A part\n',
	'docs/methods/families/plurality.json': '{ "name": "Plurality voting" }',
	'docs/methods/families/plurality.md': '# Plurality voting\n',
	'docs/methods/families/stv.json': '{ "name": "Single transferable vote" }',
	'docs/methods/families/stv.md': '# Single transferable vote\n',
	'docs/methods/references.json': JSON.stringify({
		references: [
			{
				id: 'tideman-1995',
				type: 'article',
				authors: [{ family: 'Tideman', given: 'Nicolaus' }],
				year: 1995,
				title: 'The single transferable vote',
				containerTitle: 'Journal of Economic Perspectives',
				volume: '9',
				pages: '27–38',
				doi: '10.1257/jep.9.1.27',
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
	}),
	'docs/methods/specs/plurality/method.json': JSON.stringify(plurality),
	[`${senateDirectory}/method.json`]: JSON.stringify(senate),
	[`${senateDirectory}/1.json`]: JSON.stringify(firstVersion),
	[`${senateDirectory}/1.md`]: '# Australian Senate STV, spec version 1\n',
};

// The article, as a source that names no place in it.
const tideman = {
	id: 'tideman-1995',
	citation:
		'Tideman, N. (1995). The single transferable vote. Journal of Economic Perspectives, 9, 27–38. https://doi.org/10.1257/jep.9.1.27',
	url: 'https://doi.org/10.1257/jep.9.1.27',
};

describe('methodCatalogue', () => {
	it('writes out each voting method, by identifier', () => {
		expect(methodCatalogue(filesFrom(repo))).toStrictEqual([
			{
				id: 'au-stv-senate',
				name: 'Australian Senate STV',
				family: {
					id: 'stv',
					name: 'Single transferable vote',
					url: `${main}/docs/methods/families/stv.md`,
				},
				ballotType: {
					id: 'ranked',
					name: 'Ranked',
					url: `${main}/docs/methods/ballot-types/1.md#ranked`,
				},
				elects: 'several',
				proportional: { value: true, sources: [tideman] },
				criteria: [],
				specVersions: [
					{
						specVersion: 1,
						url: `${main}/docs/methods/specs/au-stv-senate/1.md`,
						parameters: [marked, seats],
						fixedParameters: { equalRankings: false },
					},
				],
			},
			{
				id: 'plurality',
				name: 'Plurality',
				family: {
					id: 'plurality',
					name: 'Plurality voting',
					url: `${main}/docs/methods/families/plurality.md`,
				},
				ballotType: {
					id: 'single-choice',
					name: 'Single choice',
					url: `${main}/docs/methods/ballot-types/1.md#single-choice`,
				},
				elects: 'one',
				criteria: [
					{
						criterion: {
							id: 'condorcet-winner-criterion',
							name: 'Condorcet winner criterion',
							url: `${main}/docs/methods/criteria.md#condorcet-winner-criterion`,
						},
						passes: false,
						sources: [
							{ ...tideman, at: 'p. 27' },
							{
								id: 'black-1958',
								citation:
									'Black, D. (1958). The theory of committees and elections. Cambridge University Press.',
							},
						],
					},
				],
				specVersions: [],
			},
		]);
	});

	it('lists spec versions by number', () => {
		// Ten of them, so that their order as text isn't their order by number.
		const text = JSON.stringify(firstVersion);
		const numbers = Array.from({ length: 10 }, (_, index) => String(index + 1));
		const versions: Record<string, string> = Object.fromEntries(
			numbers.flatMap((number) => {
				const file = `${senateDirectory}/${number}`;
				return [
					[`${file}.json`, text],
					[`${file}.md`, '# Australian Senate STV\n'],
				];
			}),
		);
		const [listed] = methodCatalogue(filesFrom({ ...repo, ...versions }));
		expect(listed?.specVersions.map(({ specVersion }) => specVersion)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
		]);
	});

	it('works out what a poll sets from the version of the ballot types that a spec version names', () => {
		const second = JSON.stringify({
			parameters: [marked],
			ballotTypes: [{ id: 'ranked', name: 'Ranked', parameters: ['marked'] }],
		});
		const { fixedParameters: _fixed, ...fixesNone } = firstVersion;
		const [listed] = methodCatalogue(
			filesFrom({
				...repo,
				'docs/methods/ballot-types/2.json': second,
				'docs/methods/ballot-types/2.md': ballotTypesPageOf(2, 'Ranked'),
				[`${senateDirectory}/1.json`]: JSON.stringify(fixesNone),
				[`${senateDirectory}/2.json`]: JSON.stringify({
					...fixesNone,
					ballotTypesVersion: 2,
				}),
				[`${senateDirectory}/2.md`]: '# Australian Senate STV, spec version 2\n',
			}),
		);
		expect(listed?.specVersions).toStrictEqual([
			{
				specVersion: 1,
				url: `${main}/${senateDirectory}/1.md`,
				parameters: [marked, equalRankings, seats],
			},
			{
				specVersion: 2,
				url: `${main}/${senateDirectory}/2.md`,
				parameters: [marked, seats],
			},
		]);
	});

	it("gives a ballot type's name and page from the newest version that defines it", () => {
		const files = {
			...repo,
			'docs/methods/ballot-types/2.json': ballotTypes('Ranked choice'),
			'docs/methods/ballot-types/2.md': ballotTypesPageOf(
				2,
				'Single choice',
				'Ranked choice',
			),
			'docs/methods/ballot-types/3.json': JSON.stringify({
				parameters: [],
				ballotTypes: [{ id: 'single-choice', name: 'Single choice', parameters: [] }],
			}),
			'docs/methods/ballot-types/3.md': ballotTypesPageOf(3, 'Single choice'),
		};
		const [listed] = methodCatalogue(filesFrom(files));
		expect(listed?.ballotType).toEqual({
			id: 'ranked',
			name: 'Ranked choice',
			url: `${main}/docs/methods/ballot-types/2.md#ranked-choice`,
		});
	});

	it.each([
		['a file is missing', 'docs/methods/criteria.md', undefined, 'criteria.md is missing.'],
		[
			"a family's page is missing",
			'docs/methods/families/stv.md',
			undefined,
			'docs/methods/families/stv.md is missing.',
		],
		[
			"a spec version's page is missing",
			`${senateDirectory}/1.md`,
			undefined,
			`${senateDirectory}/1.md is missing.`,
		],
		[
			"a version of the ballot types' page is missing",
			'docs/methods/ballot-types/1.md',
			undefined,
			'docs/methods/ballot-types/1.md is missing.',
		],
		[
			'a ballot type has no section',
			'docs/methods/ballot-types/1.md',
			ballotTypesPageOf(1, 'Single choice', 'Ranking'),
			'docs/methods/ballot-types/1.md has no ## heading "Ranked".',
		],
		[
			'a file has something wrong with it',
			'docs/methods/families/stv.json',
			'{}',
			'docs/methods/families/stv.json: file/name is missing.',
		],
		[
			'a voting criterion has no section',
			'docs/methods/criteria.md',
			'# Voting criteria\n',
			'Nothing in docs/methods/ is named "condorcet-winner-criterion".',
		],
		[
			'no version defines a ballot type',
			'docs/methods/specs/plurality/method.json',
			JSON.stringify({ ...plurality, ballotType: 'graded' }),
			'plurality/method.json names a ballot type nothing defines.',
		],
		[
			'a spec version names a version of the ballot types that is not there',
			`${senateDirectory}/1.json`,
			JSON.stringify({ ...firstVersion, ballotTypesVersion: 2 }),
			'au-stv-senate\'s spec version 1 names version 2 of the ballot types, which doesn\'t define "ranked".',
		],
	])('throws when %s', (_, file, text, message) => {
		expect(() => methodCatalogue(filesFrom({ ...repo, [file]: text }))).toThrow(message);
	});
});

describe('servedCatalogue', () => {
	it('is the catalogue, which packages/api/catalogue.json holds', () => {
		const made = methodCatalogue(filesFrom(repo));
		const violationsWith = (text: string) => {
			return servedFileViolations(
				filesFrom({ ...repo, [servedCatalogue.path]: text }),
				servedCatalogue,
				made,
			);
		};
		expect(violationsWith(JSON.stringify(made))).toEqual([]);
		expect(violationsWith('[]')).toEqual([
			"packages/api/catalogue.json isn't what docs/methods/ gives. Run pnpm gen:catalogue to write it again, and change the files in docs/methods/ rather than it.",
		]);
	});
});
