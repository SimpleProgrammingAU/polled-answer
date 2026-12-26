// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Instant-runoff's spec version 1's worked examples (docs/methods/specs/instant-runoff/1.md, "Worked examples"), each counted in full: its result and its trace. Then polls that reach what the examples don't: a total of exactly half the continuing ballots, a three-way tie for last, a tie that looks back past an earlier tie, and a poll with one option. And how often a count adds a ballot up.

import type {
	BallotsTransferred,
	TieBreakPlace,
	TieBroken,
	TotalsComputed,
} from '@polledanswer/schemas/trace/1';
import { describe, expect, it, vi } from 'vitest';

import {
	countExample,
	exampleLotOrder,
	exampleOptions,
	fullPreferences,
	optionalPreferences,
	repeated,
	type ExamplePoll,
} from '../../../testing/counting.ts';
import { declared, elected, excluded, started } from '../../../testing/events.ts';
import type { Count, CountValue, RankedBallot } from '../../count.ts';
import { add } from '../../integer.ts';
import { countOf } from '../../spec-versions.ts';

vi.mock(import('../../integer.ts'), { spy: true });

// Counts a poll with the examples' options and lot order, and optional preferences, unless it's
// given its own.
function counted(
	ballots: readonly RankedBallot[],
	{ marked = optionalPreferences, ...poll }: ExamplePoll & { readonly marked?: CountValue } = {},
): Count {
	const rules = { method: 'instant-runoff', specVersion: 1, parameters: { marked } } as const;
	return countExample(rules, ballots, poll);
}

// The events that only this voting method writes, or writes in its own way.

function transferred(
	from: string,
	received: Readonly<Record<string, string>>,
	exhausted: string,
): BallotsTransferred {
	return { type: 'BallotsTransferred', from, received, exhausted };
}

function totalled(
	totals: Readonly<Record<string, string>>,
	exhaustedBallots: string,
): TotalsComputed {
	return { type: 'TotalsComputed', totals, exhaustedBallots };
}

function tieForLast(
	round: number,
	order: readonly (readonly [string, TieBreakPlace['settledBy']])[],
): TieBroken {
	return {
		type: 'TieBroken',
		tieBreakPoint: 'tie-for-last',
		round,
		choosing: 1,
		order: order.map(([option, settledBy]) => ({ option, settledBy })),
	};
}

// How many times a count under the examples' lot order adds, and the options it excludes, in order.
function additionsOf(ballots: readonly RankedBallot[]): {
	readonly additions: number;
	readonly excluded: readonly string[];
} {
	const countUnder = countOf({
		rules: {
			method: 'instant-runoff',
			specVersion: 1,
			parameters: { marked: optionalPreferences },
		},
		options: exampleOptions,
		ballots,
	});
	vi.mocked(add).mockClear();
	const { events } = countUnder(exampleLotOrder);
	return {
		additions: vi.mocked(add).mock.calls.length,
		excluded: events
			.filter((event) => event.type === 'OptionExcluded')
			.map(({ option }) => option),
	};
}

describe("Instant-runoff's spec version 1", () => {
	it('elects an option with a majority after transfers', () => {
		const ballots = [
			...repeated(['bob', 'alice', 'carol', 'dave'], 3),
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['carol', 'bob', 'alice', 'dave'], 5),
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('alice', [
				started(1),
				totalled({ alice: '4', bob: '3', carol: '5', dave: '0' }, '0'),
				excluded('dave'),
				started(2),
				totalled({ alice: '4', bob: '3', carol: '5' }, '0'),
				excluded('bob'),
				started(3),
				transferred('bob', { alice: '3', carol: '0' }, '0'),
				totalled({ alice: '7', carol: '5' }, '0'),
				elected('alice'),
			]),
		);
	});

	it('elects an option with a majority of the continuing ballots, once some are exhausted', () => {
		const ballots = [
			...repeated(['alice'], 6),
			...repeated(['bob'], 4),
			...repeated(['carol', 'bob'], 3),
			...repeated(['dave', 'carol'], 2),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('alice', [
				started(1),
				totalled({ alice: '6', bob: '4', carol: '3', dave: '2' }, '0'),
				excluded('dave'),
				started(2),
				transferred('dave', { alice: '0', bob: '0', carol: '2' }, '0'),
				totalled({ alice: '6', bob: '4', carol: '5' }, '0'),
				excluded('bob'),
				started(3),
				transferred('bob', { alice: '0', carol: '0' }, '4'),
				totalled({ alice: '6', carol: '5' }, '4'),
				elected('alice'),
			]),
		);
	});

	it('breaks a tie for last by an earlier round', () => {
		const ballots = [
			...repeated(['alice'], 5),
			...repeated(['carol'], 4),
			...repeated(['bob', 'carol'], 3),
			['dave', 'bob', 'carol'],
		];
		expect(counted(ballots)).toStrictEqual(
			declared('carol', [
				started(1),
				totalled({ alice: '5', bob: '3', carol: '4', dave: '1' }, '0'),
				excluded('dave'),
				started(2),
				transferred('dave', { alice: '0', bob: '1', carol: '0' }, '0'),
				totalled({ alice: '5', bob: '4', carol: '4' }, '0'),
				tieForLast(2, [
					['carol', 'rules'],
					['bob', 'rules'],
				]),
				excluded('bob'),
				started(3),
				transferred('bob', { alice: '0', carol: '4' }, '0'),
				totalled({ alice: '5', carol: '8' }, '0'),
				elected('carol'),
			]),
		);
	});

	it('breaks a tie for last by the lot order when no earlier round does', () => {
		const ballots = [
			...repeated(['alice'], 5),
			...repeated(['bob'], 4),
			...repeated(['carol', 'bob'], 2),
			...repeated(['dave', 'alice'], 2),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('alice', [
				started(1),
				totalled({ alice: '5', bob: '4', carol: '2', dave: '2' }, '0'),
				tieForLast(1, [
					['carol', 'lotOrder'],
					['dave', 'lotOrder'],
				]),
				excluded('dave'),
				started(2),
				transferred('dave', { alice: '2', bob: '0', carol: '0' }, '0'),
				totalled({ alice: '7', bob: '4', carol: '2' }, '0'),
				elected('alice'),
			]),
		);
	});

	it('excludes options one a round by the lot order when there are no ballots', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				started(1),
				totalled({ alice: '0', bob: '0', carol: '0', dave: '0' }, '0'),
				tieForLast(1, [
					['bob', 'lotOrder'],
					['alice', 'lotOrder'],
					['carol', 'lotOrder'],
					['dave', 'lotOrder'],
				]),
				excluded('dave'),
				started(2),
				totalled({ alice: '0', bob: '0', carol: '0' }, '0'),
				tieForLast(2, [
					['bob', 'lotOrder'],
					['alice', 'lotOrder'],
					['carol', 'lotOrder'],
				]),
				excluded('carol'),
				started(3),
				totalled({ alice: '0', bob: '0' }, '0'),
				tieForLast(3, [
					['bob', 'lotOrder'],
					['alice', 'lotOrder'],
				]),
				excluded('alice'),
				started(4),
				totalled({ bob: '0' }, '0'),
				elected('bob'),
			]),
		);
	});

	it('elects no option with exactly half the continuing ballots, since twice its total is no greater than them', () => {
		const ballots = [['alice'], ['alice'], ['bob'], ['carol']];
		expect(counted(ballots, { options: ['alice', 'bob', 'carol'] })).toStrictEqual(
			declared('alice', [
				started(1),
				totalled({ alice: '2', bob: '1', carol: '1' }, '0'),
				tieForLast(1, [
					['bob', 'lotOrder'],
					['carol', 'lotOrder'],
				]),
				excluded('carol'),
				started(2),
				transferred('carol', { alice: '0', bob: '0' }, '1'),
				totalled({ alice: '2', bob: '1' }, '1'),
				elected('alice'),
			]),
		);
	});

	it('breaks a three-way tie for last by an earlier round, and puts the others in the lot order', () => {
		const ballots = [
			...repeated(['alice', 'bob'], 2),
			...repeated(['bob'], 3),
			...repeated(['carol'], 3),
			['dave', 'alice'],
		];
		expect(counted(ballots)).toStrictEqual(
			declared('bob', [
				started(1),
				totalled({ alice: '2', bob: '3', carol: '3', dave: '1' }, '0'),
				excluded('dave'),
				started(2),
				transferred('dave', { alice: '1', bob: '0', carol: '0' }, '0'),
				totalled({ alice: '3', bob: '3', carol: '3' }, '0'),
				tieForLast(2, [
					['bob', 'lotOrder'],
					['carol', 'lotOrder'],
					['alice', 'rules'],
				]),
				excluded('alice'),
				started(3),
				transferred('alice', { bob: '2', carol: '0' }, '1'),
				totalled({ bob: '5', carol: '3' }, '1'),
				elected('bob'),
			]),
		);
	});

	it('looks back past an earlier round in which the tied options had equal totals', () => {
		const ballots = [
			...repeated(['alice'], 2),
			...repeated(['bob'], 2),
			['dave', 'bob'],
			...repeated(['carol'], 3),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('carol', [
				started(1),
				totalled({ alice: '2', bob: '2', carol: '3', dave: '1' }, '0'),
				excluded('dave'),
				started(2),
				transferred('dave', { alice: '0', bob: '1', carol: '0' }, '0'),
				totalled({ alice: '2', bob: '3', carol: '3' }, '0'),
				excluded('alice'),
				started(3),
				transferred('alice', { bob: '0', carol: '0' }, '2'),
				totalled({ bob: '3', carol: '3' }, '2'),
				tieForLast(3, [
					['carol', 'rules'],
					['bob', 'rules'],
				]),
				excluded('bob'),
				started(4),
				transferred('bob', { carol: '0' }, '3'),
				totalled({ carol: '3' }, '5'),
				elected('carol'),
			]),
		);
	});

	it('transfers a ballot past an option excluded in an earlier round, to the next continuing option it ranks', () => {
		const ballots = [
			...repeated(['alice'], 4),
			...repeated(['carol'], 3),
			...repeated(['bob', 'dave', 'carol'], 2),
			['dave'],
		];
		expect(counted(ballots)).toStrictEqual(
			declared('carol', [
				started(1),
				totalled({ alice: '4', bob: '2', carol: '3', dave: '1' }, '0'),
				excluded('dave'),
				started(2),
				transferred('dave', { alice: '0', bob: '0', carol: '0' }, '1'),
				totalled({ alice: '4', bob: '2', carol: '3' }, '1'),
				excluded('bob'),
				started(3),
				transferred('bob', { alice: '0', carol: '2' }, '0'),
				totalled({ alice: '4', carol: '5' }, '1'),
				elected('carol'),
			]),
		);
	});

	// A poll's chances can take a count under each of many lot orders, so a count has to stay quick when
	// a poll has many ballots that rank different options.
	it('adds up only once a ballot that never moves, however many rounds follow', () => {
		// Dave is excluded, then carol, with or without the ballots that stay with alice and bob.
		const ballots: RankedBallot[] = [
			...repeated(['alice'], 3),
			...repeated(['bob'], 3),
			['carol'],
			['carol', 'alice'],
			['dave'],
		];
		// Each means something different, so the count can't handle any two of them as one.
		const staying: RankedBallot[] = [
			['alice', 'bob'],
			['alice', 'carol'],
			['alice', 'dave'],
			['bob', 'alice'],
			['bob', 'carol'],
			['bob', 'dave'],
		];
		const fewer = additionsOf(ballots);
		const more = additionsOf([...ballots, ...staying]);
		expect(fewer.excluded).toStrictEqual(['dave', 'carol']);
		expect(more.excluded).toStrictEqual(fewer.excluded);
		expect(more.additions - fewer.additions).toBe(staying.length);
	});

	it('elects the only option of a poll with one, in round 1', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [started(1), totalled({ alice: '1' }, '0'), elected('alice')]),
		);
	});
});
