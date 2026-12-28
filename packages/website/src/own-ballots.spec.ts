// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import catalogue from '@polledanswer/api/catalogue.json' with { type: 'json' };
import scenariosFile from '@polledanswer/api/scenarios.json' with { type: 'json' };
import type { CatalogueMethod } from '@polledanswer/api/src/catalogue.ts';
import type { StoredScenario } from '@polledanswer/api/src/scenario.ts';
import {
	addOption,
	removeOption,
	type EnteredBallots,
} from '@polledanswer/design-system/entered-ballots.ts';
import { describe, expect, it } from 'vitest';

import {
	ballotsFrom,
	canCopy,
	copyOf,
	firstChoicesOf,
	groupsFilledIn,
	issuesIn,
	keepBallots,
	keptBallots,
	mostEntered,
	noBallots,
	writtenOut,
	type MyBallots,
} from './own-ballots.ts';
import { pageScenarios } from './scenarios.ts';
import { messages } from './words.ts';

const sets = pageScenarios(
	scenariosFile as readonly StoredScenario[],
	catalogue as readonly CatalogueMethod[],
).flatMap(({ id, ballotSets }) => ballotSets.map((set) => ({ ...set, id: `${id}/${set.id}` })));

// Three options, and a ballot group for each list of marks, in the options' order.
function entered(
	...groups: readonly { count?: string; marks: readonly string[] }[]
): EnteredBallots {
	return {
		options: ['Beach', 'Forest', 'River'].map((name, index) => {
			return {
				id: String(index + 1),
				name,
			};
		}),
		groups: groups.map(({ count = '3', marks }, index) => {
			return {
				id: String(index + 1),
				count,
				marks: Object.fromEntries(marks.map((mark, option) => [String(option + 1), mark])),
			};
		}),
		lastId: Math.max(3, groups.length),
	};
}

function named(...names: readonly string[]): EnteredBallots {
	return {
		options: names.map((name, index) => ({ id: String(index + 1), name })),
		groups: [{ id: '1', count: '1', marks: { 1: '1' } }],
		lastId: names.length,
	};
}

function said(ballots: EnteredBallots): string[] {
	return issuesIn(ballots).map(({ place, message }) => `${place}: ${message}`);
}

describe('issuesIn', () => {
	it.each([
		['every option numbered', ['2', '1', '3']],
		['some left out', ['', '1', '2']],
		['spaces around a number', [' 1 ', '2', '']],
	])('finds nothing wrong with a ballot with %s', (_, marks) => {
		expect(issuesIn(entered({ marks }))).toEqual([]);
	});

	it('names the field, and the place in words', () => {
		expect(
			issuesIn(entered({ marks: ['1', '2', '3'] }, { count: 'four', marks: ['1', '4', ''] })),
		).toEqual([
			{
				field: 'ballots-2',
				place: 'Ballot group 2',
				message: messages.notACount,
				isUnfilled: false,
			},
			{
				field: 'ballots-2-option-2',
				place: 'Ballot group 2, Forest',
				message: messages.notAPlace(3),
				isUnfilled: false,
			},
		]);
	});

	it('asks for what an empty editor needs, as things not filled in yet', () => {
		const issues = issuesIn(noBallots().entered);
		expect(issues.every(({ isUnfilled }) => isUnfilled)).toBe(true);
		expect(said(noBallots().entered)).toEqual([
			`Option 1: ${messages.noName}`,
			`Option 2: ${messages.noName}`,
			`Option 3: ${messages.noName}`,
			`Ballot group 1: ${messages.notACount}`,
			`Ballot group 1, Option 1: ${messages.noPlaces}`,
		]);
	});

	it.each([
		['the same', 'Beach'],
		['the same but for capitals and spaces', '  beach '],
		['the same, with an accent written another way', 'BEACH'],
	])('refuses a name that is %s', (_, name) => {
		expect(said(named('Beach', 'Forest', name))).toEqual([`Option 3: ${messages.sameName}`]);
	});

	it('knows a name whose accents are written another way', () => {
		expect(said(named('Caf\u{E9}', 'Cafe\u{301}'))).toEqual([`Option 2: ${messages.sameName}`]);
	});

	it.each(['0', '-1', '1.5', 'four', '1e3', '1,00', '٣'])('refuses %s ballots', (count) => {
		expect(said(entered({ count, marks: ['1', '', ''] }))).toEqual([
			`Ballot group 1: ${messages.notACount}`,
		]);
	});

	it.each(['12', ' 12 ', '1,200', '007', '10000', '10,000'])('takes %s ballots', (count) => {
		expect(issuesIn(entered({ count, marks: ['1', '', ''] }))).toEqual([]);
	});

	it('refuses the group that takes the ballots past the most, and not the ones after it', () => {
		const marks = ['1', '', ''];
		const ballots = entered(
			{ count: '6000', marks },
			{ count: '4000', marks },
			{ count: '1', marks },
			{ count: '9', marks },
		);
		expect(said(ballots)).toEqual([
			`Ballot group 3: ${messages.tooManyBallots(mostEntered.ballots)}`,
		]);
	});

	it.each([
		['something that is no number', ['x', '1', '1'], { 1: messages.notAPlace(3) }],
		['nought', ['0', '1', '2'], { 1: messages.notAPlace(3) }],
		['a number past the last', ['1', '4', ''], { 2: messages.notAPlace(3) }],
		[
			'a number twice',
			['2', '2', '1'],
			{ 1: messages.repeated(2, 2), 2: messages.repeated(2, 2) },
		],
		[
			'a number three times',
			['1', '1', '1'],
			{ 1: messages.repeated(1, 3), 2: messages.repeated(1, 3), 3: messages.repeated(1, 3) },
		],
		['no first choice', ['', '2', '3'], { 2: messages.skipped(1) }],
		['a gap', ['3', '', '1'], { 1: messages.skipped(2) }],
	])('finds %s on a ballot, and says it beside the box', (_, marks, expected) => {
		const issues = issuesIn(entered({ marks }));
		expect(new Map(issues.map(({ field, message }) => [field, message]))).toEqual(
			new Map(
				Object.entries(expected).map(([box, message]) => {
					const field = `ballots-1-option-${box}`;
					return [field, message];
				}),
			),
		);
	});
});

describe('ballotsFrom', () => {
	it('reads each ballot from its first choice', () => {
		const ballots = entered(
			{ count: '1,200', marks: ['2', '1', '3'] },
			{ marks: ['', ' 1', ''] },
		);
		expect(ballotsFrom(ballots)).toEqual({
			options: ['Beach', 'Forest', 'River'],
			ballots: [
				{ count: 1200, ballot: ['Forest', 'Beach', 'River'] },
				{ count: 3, ballot: ['Forest'] },
			],
		});
	});

	it('leaves the spaces around a name out', () => {
		expect(ballotsFrom(named(' Beach ', 'Forest')).ballots).toEqual([
			{ count: 1, ballot: ['Beach'] },
		]);
	});
});

describe('copying a ballot set', () => {
	it('is for ranked ballots with nothing ranked equally, and not too many of them', () => {
		expect(sets.filter((set) => canCopy(set)).map(({ id }) => id)).toEqual([
			'same-ballots-different-winners/ranked',
			'alaska-2022/one-in-a-thousand',
			'centre-squeeze/ranked',
			'condorcet-cycle/pizza-first',
			'condorcet-cycle/sushi-first',
			'monotonicity-failure/before',
			'monotonicity-failure/after',
			'spoiler-effect/ranked',
		]);
	});

	it.each([
		[
			'options',
			{ options: Array.from({ length: 11 }, (_, index) => String(index)), ballots: [] },
		],
		[
			'ballot groups',
			{
				options: ['A'],
				ballots: Array.from({ length: 31 }, () => ({ count: 1, ballot: ['A'] })),
			},
		],
		['ballots', { options: ['A'], ballots: [{ count: 10_001, ballot: ['A'] }] }],
	])('is not for too many %s', (_, tooMany) => {
		expect(canCopy(tooMany)).toBe(false);
	});

	it.each(sets.filter((set) => canCopy(set)).map((set) => [set.id, set] as const))(
		'gives back the same ballots, with nothing to fix: %s',
		(_, set) => {
			const { entered: copied, startedAs, lotOrder } = copyOf(set);
			expect(issuesIn(copied)).toEqual([]);
			expect(ballotsFrom(copied)).toEqual({ options: set.options, ballots: set.ballots });
			expect(lotOrder.map((id) => set.options[Number(id) - 1])).toEqual(set.lotOrder);
			expect(writtenOut(copied)).toBe(startedAs);
		},
	);
});

it('tells changed ballots from the same ones, whatever was typed and taken out again', () => {
	const before = entered({ marks: ['1', '2', '3'] }, { marks: ['1'] });
	expect(writtenOut(entered({ marks: ['1', '2', '3'] }, { marks: ['1', '', ''] }))).toBe(
		writtenOut(before),
	);
	expect(writtenOut(entered({ marks: ['1', '2', '3'] }, { marks: ['1', '2', ''] }))).not.toBe(
		writtenOut(before),
	);
});

it('takes an option that was removed and entered again as no change', () => {
	const before = writtenOut(named('Beach', 'Forest'));
	const ballots = named('Beach', 'Forest');
	removeOption(ballots, '2');
	addOption(ballots);
	expect(writtenOut(ballots)).not.toBe(before);
	const [, added] = ballots.options;
	expect(added).toEqual({ id: '3', name: '' });
	expect(writtenOut({ ...ballots, options: named('Beach', 'Forest').options })).toBe(before);
});

it('counts the ballot groups that have anything in them', () => {
	expect(
		groupsFilledIn(
			entered(
				{ count: '', marks: ['', ' '] },
				{ marks: [] },
				{ count: '', marks: ['', '1'] },
			),
		),
	).toBe(2);
});

it("marks only each voter's first choice", () => {
	expect(
		firstChoicesOf([
			{ count: 3, ballot: ['Forest', 'Beach'] },
			{ count: 1, ballot: [['River', 'Beach']] },
			{ count: 1, ballot: [] },
		]),
	).toEqual([
		{ count: 3, ballot: 'Forest' },
		{ count: 1, ballot: 'River' },
		{ count: 1, ballot: '' },
	]);
});

function tab(initial: Readonly<Record<string, string>> = {}): {
	kept: Map<string, string>;
	storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
} {
	const kept = new Map(Object.entries(initial));
	const storage = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => {
			kept.set(key, value);
		},
		removeItem: (key: string) => {
			kept.delete(key);
		},
	};
	return { kept, storage: () => storage };
}

function refuse(): never {
	throw new Error('The operation is insecure.');
}

describe('keeping the ballots', () => {
	const mine: MyBallots = {
		entered: entered({ count: 'x', marks: ['1', '', ''] }),
		startedAs: '',
		lotOrder: ['2', '1', '3'],
	};

	it('gives back what was entered, mistakes and all', () => {
		const { storage } = tab();
		expect(keptBallots(storage)).toBeUndefined();
		keepBallots(mine, storage);
		expect(keptBallots(storage)).toEqual(mine);
	});

	it('keeps nothing once nothing is entered', () => {
		const { kept, storage } = tab();
		keepBallots(mine, storage);
		keepBallots(noBallots(), storage);
		expect(kept.size).toBe(0);
	});

	it.each([
		['no JSON', '{'],
		['a number', '1'],
		[
			'another shape',
			'{"entered":{"options":[],"groups":[{"id":1}]},"startedAs":"","lotOrder":[]}',
		],
	])('ignores %s in its place', (_, text) => {
		expect(keptBallots(tab({ 'my-ballots': text }).storage)).toBeUndefined();
	});

	it.each<[string, Partial<EnteredBallots>]>([
		['two options with the same id', { options: ['1', '1'].map((id) => ({ id, name: '' })) }],
		['an id that the next option could get', { lastId: 2 }],
		["an id that isn't a number", { options: [{ id: 'one', name: '' }] }],
		['a last id that is no whole number', { lastId: 3.5 }],
		['more options than there can be', named(...Array.from({ length: 11 }, String))],
		[
			'more ballot groups than there can be',
			entered(...Array.from({ length: 31 }, () => ({ marks: [] }))),
		],
	])('ignores %s', (_, changes) => {
		const { storage } = tab();
		keepBallots({ ...mine, entered: { ...mine.entered, ...changes } }, storage);
		expect(keptBallots(storage)).toBeUndefined();
	});

	it('ignores a lot order that has an option twice', () => {
		const { storage } = tab();
		keepBallots({ ...mine, lotOrder: ['1', '1', '2'] }, storage);
		expect(keptBallots(storage)).toBeUndefined();
	});

	it('goes on without when the browser refuses it storage', () => {
		expect(() => {
			keepBallots(mine, refuse);
		}).not.toThrow();
		expect(keptBallots(refuse)).toBeUndefined();
	});
});
