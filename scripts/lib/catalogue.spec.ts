// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { catalogueFile, catalogueViolations, methodCatalogue } from './catalogue.ts';

type Files = Parameters<typeof methodCatalogue>[0];

// Files by their paths from the repository's root, read as the check reads them.
function filesFrom(files: Readonly<Record<string, string | undefined>>): Files {
	return {
		list: (directory) => {
			const inside = Object.keys(files).filter((file) => file.startsWith(`${directory}/`));
			const names = inside.map((file) =>
				String(file.slice(directory.length + 1).split('/', 1)[0]),
			);
			return [...new Set(names)].map((name) => ({ name, isFile: () => name.includes('.') }));
		},
		read: (file) => files[file],
	};
}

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

// A valid docs/methods/, with the voting methods' directories out of order.
const repo: Readonly<Record<string, string>> = {
	'docs/methods/ballot-types/1.json': ballotTypes('Ranked'),
	'docs/methods/ballot-types/1.md': '# Ballot types, version 1\n',
	'docs/methods/criteria.md':
		'# Voting criteria\n\n## Condorcet winner criterion\n\nText.\n\n### A part\n',
	'docs/methods/families/plurality.json': '{ "name": "Plurality voting" }',
	'docs/methods/families/stv.json': '{ "name": "Single transferable vote" }',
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
				family: { id: 'stv', name: 'Single transferable vote' },
				ballotType: { id: 'ranked', name: 'Ranked' },
				elects: 'several',
				proportional: { value: true, sources: [tideman] },
				criteria: [],
				specVersions: [
					{
						specVersion: 1,
						parameters: [marked, seats],
						fixedParameters: { equalRankings: false },
					},
				],
			},
			{
				id: 'plurality',
				name: 'Plurality',
				family: { id: 'plurality', name: 'Plurality voting' },
				ballotType: { id: 'single-choice', name: 'Single choice' },
				elects: 'one',
				criteria: [
					{
						criterion: {
							id: 'condorcet-winner-criterion',
							name: 'Condorcet winner criterion',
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
			numbers.map((number) => [`${senateDirectory}/${number}.json`, text]),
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
				[`${senateDirectory}/1.json`]: JSON.stringify(fixesNone),
				[`${senateDirectory}/2.json`]: JSON.stringify({
					...fixesNone,
					ballotTypesVersion: 2,
				}),
			}),
		);
		expect(listed?.specVersions).toStrictEqual([
			{ specVersion: 1, parameters: [marked, equalRankings, seats] },
			{ specVersion: 2, parameters: [marked, seats] },
		]);
	});

	it("gives a ballot type's name from the newest version that defines it", () => {
		const files = {
			...repo,
			'docs/methods/ballot-types/2.json': ballotTypes('Ranked choice'),
			'docs/methods/ballot-types/3.json': JSON.stringify({
				parameters: [],
				ballotTypes: [{ id: 'single-choice', name: 'Single choice', parameters: [] }],
			}),
		};
		const [listed] = methodCatalogue(filesFrom(files));
		expect(listed?.ballotType).toEqual({ id: 'ranked', name: 'Ranked choice' });
	});

	it.each([
		['a file is missing', 'docs/methods/criteria.md', undefined, 'criteria.md is missing.'],
		[
			'a file lacks its shape',
			'docs/methods/families/stv.json',
			'{}',
			"stv.json doesn't have its schema's shape.",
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

describe('catalogueViolations', () => {
	const current = JSON.stringify(methodCatalogue(filesFrom(repo)));

	it('accepts a file that holds the catalogue, however it is formatted', () => {
		const formatted = JSON.stringify(JSON.parse(current) as unknown, undefined, '\t');
		expect(catalogueViolations(filesFrom({ ...repo, [catalogueFile]: formatted }))).toEqual([]);
	});

	it.each([
		['a name has changed since', current.replace('"Plurality"', '"First past the post"')],
		['a voting method is missing', '[]'],
		['it is not JSON, as after a merge conflict', `<<<<<<< HEAD\n${current}`],
	])('rejects a file when %s', (_, text) => {
		expect(catalogueViolations(filesFrom({ ...repo, [catalogueFile]: text }))).toEqual([
			"packages/api/catalogue.json isn't the catalogue that docs/methods/ gives. Run pnpm gen:catalogue to write it again, and change the files in docs/methods/ rather than it.",
		]);
	});

	it('says when there is no file', () => {
		expect(catalogueViolations(filesFrom(repo))).toEqual([
			'packages/api/catalogue.json is missing. Run pnpm gen:catalogue to write it from docs/methods/.',
		]);
	});
});
