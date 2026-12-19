// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable local/avoided-terms -- The references quote their works' titles, as published. */

import { format, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';

import type { Person, Reference } from '../../packages/api/src/method-files.ts';
import {
	apaReference,
	headingIds,
	narrativeCitation,
	plainReferences,
	referencesPage,
	referenceUrl,
	repeatedCitations,
} from './references.ts';

const felsenthal: Reference = {
	id: 'felsenthal-2012',
	type: 'chapter',
	authors: [{ family: 'Felsenthal', given: 'Dan S.' }],
	year: 2012,
	title: 'Review of paradoxes afflicting procedures for electing a single candidate',
	editors: [
		{ family: 'Felsenthal', given: 'Dan S.' },
		{ family: 'Machover', given: 'Moshé' },
	],
	containerTitle: 'Electoral systems: Paradoxes, assumptions, and procedures',
	pages: '19–91',
	publisher: 'Springer',
	doi: '10.1007/978-3-642-20441-8_3',
};
const schulze: Reference = {
	id: 'schulze-2011',
	type: 'article',
	authors: [{ family: 'Schulze', given: 'Markus' }],
	year: 2011,
	title: 'A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method',
	containerTitle: 'Social Choice and Welfare',
	volume: '36',
	issue: '2',
	pages: '267–303',
	doi: '10.1007/s00355-010-0475-4',
};
const pukelsheim: Reference = {
	id: 'pukelsheim-2017',
	type: 'book',
	authors: [{ family: 'Pukelsheim', given: 'Friedrich' }],
	year: 2017,
	title: 'Proportional representation: Apportionment methods and their applications',
	edition: 2,
	publisher: 'Springer',
	doi: '10.1007/978-3-319-64707-4',
};
const act: Reference = {
	id: 'electoral-act-1918',
	type: 'legislation',
	title: 'Commonwealth Electoral Act 1918',
	jurisdiction: 'Cth',
	version: 'Compilation No. 79',
	url: 'https://www.legislation.gov.au/C1918A00027/latest',
};
const aec: Reference = {
	id: 'aec-counting',
	type: 'webpage',
	title: 'Counting the votes',
	publisher: 'Australian Electoral Commission',
	url: 'https://www.aec.gov.au/',
};

// A reference with these fields left out.
function without(reference: Reference, ...fields: readonly string[]): Reference {
	return Object.fromEntries(
		Object.entries(reference).filter(([field]) => !fields.includes(field)),
	) as Reference;
}

// A person with the given name Ann.
function ann(family: string): Person {
	return { family, given: 'Ann' };
}

// People named A, B, C and so on, each with the given name Ann.
function people(count: number): Person[] {
	return Array.from('ABCDEFGHIJKLMNOPQRSTU'.slice(0, count), (letter) => ann(letter));
}

describe('apaReference', () => {
	it.each([
		[
			'a chapter in an edited book',
			felsenthal,
			'Felsenthal, D. S. (2012). Review of paradoxes afflicting procedures for electing a single candidate. In D. S. Felsenthal & M. Machover (Eds.), _Electoral systems: Paradoxes, assumptions, and procedures_ (pp. 19–91). Springer. <https://doi.org/10.1007/978-3-642-20441-8_3>',
		],
		[
			'a journal article',
			schulze,
			'Schulze, M. (2011). A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method. _Social Choice and Welfare_, _36_(2), 267–303. <https://doi.org/10.1007/s00355-010-0475-4>',
		],
		[
			'a book in its second edition',
			pukelsheim,
			'Pukelsheim, F. (2017). _Proportional representation: Apportionment methods and their applications_ (2nd ed.). Springer. <https://doi.org/10.1007/978-3-319-64707-4>',
		],
		[
			'an Act, in a version',
			act,
			'_Commonwealth Electoral Act 1918_ (Cth). Compilation No. 79. <https://www.legislation.gov.au/C1918A00027/latest>',
		],
		[
			'a webpage whose publisher is its author, with no date',
			aec,
			'Australian Electoral Commission. (n.d.). _Counting the votes_. <https://www.aec.gov.au/>',
		],
	])('writes %s', (_, reference, written) => {
		expect(apaReference(reference)).toBe(written);
	});

	it.each([
		[
			'an article with no issue, DOI or URL',
			without(schulze, 'issue', 'doi'),
			'Schulze, M. (2011). A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method. _Social Choice and Welfare_, _36_, 267–303.',
		],
		[
			'an article in a journal that numbers its issues but not its volumes, with a URL',
			{ ...without(schulze, 'volume', 'doi'), issue: '3', url: 'https://example.com/3' },
			'Schulze, M. (2011). A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method. _Social Choice and Welfare_, (3), 267–303. <https://example.com/3>',
		],
		[
			'an article with neither a volume nor an issue',
			without(schulze, 'volume', 'issue', 'doi'),
			'Schulze, M. (2011). A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method. _Social Choice and Welfare_, 267–303.',
		],
		[
			'a chapter in a later edition, with one editor and a URL',
			{
				...without(felsenthal, 'doi'),
				editors: [{ family: 'Machover', given: 'Moshé' }],
				edition: 3,
				url: 'https://example.com/chapter',
			} as Reference,
			'Felsenthal, D. S. (2012). Review of paradoxes afflicting procedures for electing a single candidate. In M. Machover (Ed.), _Electoral systems: Paradoxes, assumptions, and procedures_ (3rd ed., pp. 19–91). Springer. <https://example.com/chapter>',
		],
		[
			'a chapter whose title asks a question, with three editors, one known by one name',
			{
				...felsenthal,
				title: 'Which is fair?',
				editors: [...people(2), { family: 'Condorcet' }],
			},
			'Felsenthal, D. S. (2012). Which is fair? In A. A, A. B, & Condorcet (Eds.), _Electoral systems: Paradoxes, assumptions, and procedures_ (pp. 19–91). Springer. <https://doi.org/10.1007/978-3-642-20441-8_3>',
		],
		[
			'a first edition, with no DOI',
			without(pukelsheim, 'edition', 'doi'),
			'Pukelsheim, F. (2017). _Proportional representation: Apportionment methods and their applications_. Springer.',
		],
		[
			'a book whose title asks a question',
			{ ...without(pukelsheim, 'edition', 'doi'), title: 'Which is fair?' },
			'Pukelsheim, F. (2017). _Which is fair?_ Springer.',
		],
		[
			'a book in a later edition whose title asks a question',
			{ ...without(pukelsheim, 'doi'), title: 'Which is fair?' },
			'Pukelsheim, F. (2017). _Which is fair?_ (2nd ed.). Springer.',
		],
		[
			'a webpage whose title exclaims',
			{ ...aec, title: 'Count every ballot!' },
			'Australian Electoral Commission. (n.d.). _Count every ballot!_ <https://www.aec.gov.au/>',
		],
		[
			'an Act in no particular version',
			without(act, 'version'),
			'_Commonwealth Electoral Act 1918_ (Cth). <https://www.legislation.gov.au/C1918A00027/latest>',
		],
		[
			'a webpage with authors, a year and the date it was read',
			{
				...aec,
				authors: [{ family: 'Green', given: 'Antony' }],
				year: 2024,
				accessed: '2026-03-05',
			},
			'Green, A. (2024). _Counting the votes_. Australian Electoral Commission. Retrieved March 5, 2026, from <https://www.aec.gov.au/>',
		],
	])('writes %s', (_, reference, written) => {
		expect(apaReference(reference)).toBe(written);
	});

	it.each([
		['one author', people(1), 'A, A.'],
		['two authors', people(2), 'A, A., & B, A.'],
		['three authors', people(3), 'A, A., B, A., & C, A.'],
		[
			'20 authors',
			people(20),
			'A, A., B, A., C, A., D, A., E, A., F, A., G, A., H, A., I, A., J, A., K, A., L, A., M, A., N, A., O, A., P, A., Q, A., R, A., S, A., & T, A.',
		],
		[
			'21 authors, as the first 19, an ellipsis and the last',
			people(21),
			'A, A., B, A., C, A., D, A., E, A., F, A., G, A., H, A., I, A., J, A., K, A., L, A., M, A., N, A., O, A., P, A., Q, A., R, A., S, A., . . . U, A.',
		],
		['someone known by one name', [{ family: 'Condorcet' }], 'Condorcet.'],
		[
			'given names with hyphens, initials and a character outside the Basic Multilingual Plane',
			[{ family: 'Doe', given: 'Jean-Paul T. 𝒜da' }],
			'Doe, J.-P. T. 𝒜.',
		],
	])('lists %s', (_, authors, listed) => {
		expect(apaReference({ ...pukelsheim, authors })).toMatch(
			new RegExp(String.raw`^${RegExp.escape(listed)} \(2017\)`, 'v'),
		);
	});

	it.each([
		[2, '2nd'],
		[3, '3rd'],
		[4, '4th'],
		[11, '11th'],
		[12, '12th'],
		[13, '13th'],
		[21, '21st'],
		[22, '22nd'],
		[111, '111th'],
	])('writes edition %i as %s', (edition, ordinal) => {
		expect(apaReference({ ...pukelsheim, edition })).toContain(`(${ordinal} ed.)`);
	});

	it('adds no full stop after an italic title that ends with one', () => {
		expect(
			apaReference({ ...without(pukelsheim, 'edition', 'doi'), title: 'Rules, etc.' }),
		).toBe('Pukelsheim, F. (2017). _Rules, etc._ Springer.');
	});

	it('escapes what Markdown would read as formatting in authors’ and editors’ names', () => {
		const written = apaReference({
			...felsenthal,
			authors: [{ family: 'A*b', given: 'Ann' }],
			editors: [{ family: 'C_d' }],
		});
		expect(written).toMatch(/^A\\\*b, A\. \(2012\)\. .* In C\\_d \(Ed\.\)/v);
	});

	it('escapes what Markdown would read as formatting', () => {
		expect(
			apaReference({
				...pukelsheim,
				title: String.raw`A *b* _c_ [d] <e> \f ${'`g`'}`,
			}),
		).toContain(String.raw`_A \*b\* \_c\_ \[d\] \<e> \\f \`g\`_`);
	});

	it('gives the letter that tells a reference apart after its year', () => {
		expect(apaReference(schulze, 'b')).toMatch(/^Schulze, M\. \(2011b\)\./v);
		expect(apaReference(aec, 'a')).toContain('(n.d.-a).');
	});
});

describe('narrativeCitation', () => {
	it.each([
		['one author', felsenthal, '', 'Felsenthal (2012)'],
		['two authors', { ...felsenthal, authors: people(2) }, '', 'A and B (2012)'],
		['three authors', { ...felsenthal, authors: people(3) }, '', 'A et al. (2012)'],
		['an organisation, with a letter', aec, 'b', 'Australian Electoral Commission (n.d.-b)'],
		[
			'an Act, in a version',
			act,
			'',
			'_Commonwealth Electoral Act 1918_ (Cth), Compilation No. 79',
		],
		[
			'an Act in no particular version',
			without(act, 'version'),
			'',
			'_Commonwealth Electoral Act 1918_ (Cth)',
		],
	])('cites %s', (_, reference, letter, cited) => {
		expect(narrativeCitation(reference, letter)).toBe(cited);
	});
});

// The headings of the reference list's page, in order.
function headings(page: string): string[] {
	return page.split('\n').filter((line) => line.startsWith('## '));
}

describe('referencesPage', () => {
	it('lists references by first author, under headings that give no ids of their own', () => {
		expect(headings(referencesPage({ references: [schulze, act, felsenthal, aec] }))).toEqual([
			'## Australian Electoral Commission (n.d.)',
			'## _Commonwealth Electoral Act 1918_ (Cth), Compilation No. 79',
			'## Felsenthal (2012)',
			'## Schulze (2011)',
		]);
	});

	it('orders by name without accents or case, then by the other authors, then by year, with no year first, then by title', () => {
		const references = [
			{ ...schulze, id: 'b-2011', authors: [{ family: 'Éa', given: 'Ann' }] },
			{ ...schulze, id: 'a-2011-z', authors: [{ family: 'ea', given: 'Ann' }], title: 'Z' },
			{ ...schulze, id: 'a-2010', authors: [{ family: 'Ea', given: 'Ann' }], year: 2010 },
			{ ...schulze, id: 'a-and-z', authors: [ann('Ea'), ann('Zz'), ann('Yy')], year: 2000 },
			{ ...schulze, id: 'a-and-b', authors: [ann('Ea'), ann('Bb'), ann('Cc')], year: 2010 },
			{ ...aec, id: 'dated', year: 2024 },
			aec,
		] as Reference[];
		expect(headings(referencesPage({ references }))).toEqual([
			'## Australian Electoral Commission (n.d.)',
			'## Australian Electoral Commission (2024)',
			'## Ea (2010)',
			'## Éa (2011)',
			'## ea (2011)',
			'## Ea et al. (2010)',
			'## Ea et al. (2000)',
		]);
	});

	it('gives letters to references with the same authors and year, in title order', () => {
		const references = [
			{ ...schulze, id: 'later', title: 'Second' },
			{
				...schulze,
				id: 'earlier',
				title: 'First',
				authors: [{ given: 'Markus', family: 'Schulze' }],
			},
			{ ...felsenthal },
		] as Reference[];
		expect(headings(referencesPage({ references }))).toEqual([
			'## Felsenthal (2012)',
			'## Schulze (2011a)',
			'## Schulze (2011b)',
		]);
		expect(headingIds({ references })).toEqual(
			new Map([
				['felsenthal-2012', 'felsenthal-2012'],
				['earlier', 'schulze-2011a'],
				['later', 'schulze-2011b'],
			]),
		);
	});

	it('gives no letters to different authors with one family name, and reports them', () => {
		const references = [
			{ ...schulze, id: 'schulze-jo', authors: [ann('Schulze')] },
			{ ...schulze, id: 'schulze-markus' },
			{ ...act, id: 'act-79' },
			{ ...act, id: 'act-80', version: 'Compilation No. 80' },
		] as Reference[];
		expect(headings(referencesPage({ references }))).toEqual([
			'## _Commonwealth Electoral Act 1918_ (Cth), Compilation No. 79',
			'## _Commonwealth Electoral Act 1918_ (Cth), Compilation No. 80',
			'## Schulze (2011)',
			'## Schulze (2011)',
		]);
		expect(repeatedCitations({ references })).toEqual([
			['Schulze (2011)', ['schulze-jo', 'schulze-markus']],
		]);
		expect(headingIds({ references }).get('schulze-markus')).toBe('schulze-2011-1');
	});

	it('reports no repeated citations when letters tell the works apart', () => {
		const references = [
			{ ...schulze, id: 'later', title: 'Second' },
			{ ...schulze, id: 'earlier', title: 'First' },
		] as Reference[];
		expect(repeatedCitations({ references })).toEqual([]);
	});

	it('gives each heading the id GitHub would', () => {
		expect(
			headingIds({
				references: [act, aec, felsenthal, { ...schulze, authors: [ann('Ea'), ann('Bb')] }],
			}),
		).toEqual(
			new Map([
				['aec-counting', 'australian-electoral-commission-nd'],
				['electoral-act-1918', 'commonwealth-electoral-act-1918-cth-compilation-no-79'],
				['schulze-2011', 'ea-and-bb-2011'],
				['felsenthal-2012', 'felsenthal-2012'],
			]),
		);
	});

	it('writes a page that Prettier leaves as it is', async () => {
		const page = referencesPage({
			references: [
				felsenthal,
				schulze,
				pukelsheim,
				act,
				aec,
				{ ...aec, id: 'escaped', title: String.raw`A *b* [c] <d> \e` },
			],
		});
		const options = await resolveConfig('docs/methods/references.md');
		expect(await format(page, { ...options, filepath: 'docs/methods/references.md' })).toBe(
			page,
		);
	});
});

describe('plainReferences', () => {
	it('gives each reference as the list does, without Markdown’s formatting', () => {
		const actUrl = String(referenceUrl(act));
		const starred: Reference = { ...pukelsheim, id: 'starred', title: 'Votes [*not* _seats_]' };
		expect(plainReferences({ references: [schulze, act, starred] })).toEqual(
			new Map([
				[
					'schulze-2011',
					'Schulze, M. (2011). A new monotonic, clone-independent, reversal symmetric, and Condorcet-consistent single-winner election method. Social Choice and Welfare, 36(2), 267–303. https://doi.org/10.1007/s00355-010-0475-4',
				],
				[
					'electoral-act-1918',
					`Commonwealth Electoral Act 1918 (Cth). Compilation No. 79. ${actUrl}`,
				],
				[
					'starred',
					'Pukelsheim, F. (2017). Votes [*not* _seats_] (2nd ed.). Springer. https://doi.org/10.1007/978-3-319-64707-4',
				],
			]),
		);
	});

	it('gives the letters that tell works by the same authors in the same year apart', () => {
		const references = [
			{ ...pukelsheim, id: 'second', title: 'Seats' },
			{ ...pukelsheim, id: 'first', title: 'Ballots' },
		];
		const plain = plainReferences({ references });
		expect(plain.get('first')).toContain('(2017a). Ballots');
		expect(plain.get('second')).toContain('(2017b). Seats');
	});
});

describe('referenceUrl', () => {
	it.each([
		[
			'its DOI, as a URL',
			{ doi: '10.1000/1', url: 'https://example.invalid' },
			'https://doi.org/10.1000/1',
		],
		[
			'its URL when it has no DOI',
			{ url: 'https://example.invalid' },
			'https://example.invalid',
		],
		['nothing when it has neither', {}, undefined],
	])('gives %s', (_, work, url) => {
		expect(referenceUrl(work)).toBe(url);
	});
});
