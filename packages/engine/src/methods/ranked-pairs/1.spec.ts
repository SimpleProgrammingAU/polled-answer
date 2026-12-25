// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Ranked Pairs' spec version 1's worked examples (docs/methods/specs/ranked-pairs/1.md, "Worked examples"), each counted in full: its result and its trace, with its defeats in the order trace schema v1 fixes. Then polls that reach what the examples don't: a defeat set aside beside defeats of its margin that are kept, identifiers that UTF-8 and UTF-16 order differently, and a poll with one option. And what a count does only once, however many lot orders it's given.

import type { DefeatKept, DefeatSetAside, TieBroken } from '@polledanswer/schemas/trace/1';
import { describe, expect, it, vi } from 'vitest';

import {
	exampleLotOrder,
	exampleOptions,
	fullPreferences,
	rankedExampleCounter,
	repeated,
} from '../../../testing/counting.ts';
import { declared, elected, headToHead, tieForFirst } from '../../../testing/events.ts';
import type { RankedBallot } from '../../count.ts';
import { countOf } from '../../spec-versions.ts';

const counted = rankedExampleCounter({ method: 'ranked-pairs', specVersion: 1 });

// The events that only this voting method writes.

function kept(winner: string, loser: string, margin: number): DefeatKept {
	return { type: 'DefeatKept', winner, loser, margin: String(margin) };
}

function setAside(winner: string, loser: string, margin: number): DefeatSetAside {
	return { type: 'DefeatSetAside', winner, loser, margin: String(margin) };
}

function equallyStrong(margin: number, ...order: readonly string[]): TieBroken {
	return {
		type: 'TieBroken',
		tieBreakPoint: 'equally-strong-defeats',
		margin: String(margin),
		choosing: order.length,
		order: order.map((option) => ({ option, settledBy: 'lotOrder' })),
	};
}

// The ballots of the example whose equally strong defeats the lot order orders.
const lotOrderedBallots: RankedBallot[] = [
	['alice', 'bob', 'carol', 'dave'],
	['bob', 'carol', 'alice', 'dave'],
	['carol', 'alice', 'bob', 'dave'],
];

describe("Ranked Pairs' spec version 1", () => {
	it('elects the Condorcet winner, keeping every defeat', () => {
		const ballots = [
			...repeated(['bob', 'alice', 'carol', 'dave'], 3),
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['carol', 'bob', 'alice', 'dave'], 5),
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 4, carol: 7, dave: 12 },
					bob: { alice: 8, carol: 7, dave: 12 },
					carol: { alice: 5, bob: 5, dave: 12 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				kept('alice', 'dave', 12),
				kept('bob', 'dave', 12),
				kept('carol', 'dave', 12),
				kept('bob', 'alice', 4),
				kept('alice', 'carol', 2),
				kept('bob', 'carol', 2),
				elected('bob'),
			]),
		);
	});

	it("sets aside a Condorcet cycle's narrowest defeat, which would close it", () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['bob', 'carol', 'alice', 'dave'], 3),
			...repeated(['carol', 'alice', 'bob', 'dave'], 2),
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('alice', [
				headToHead({
					alice: { bob: 6, carol: 4, dave: 9 },
					bob: { alice: 3, carol: 7, dave: 9 },
					carol: { alice: 5, bob: 2, dave: 9 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				kept('alice', 'dave', 9),
				kept('bob', 'dave', 9),
				kept('carol', 'dave', 9),
				kept('bob', 'carol', 5),
				kept('alice', 'bob', 3),
				setAside('carol', 'alice', 1),
				elected('alice'),
			]),
		);
	});

	it('measures a defeat by its margin, ranking each ranked option above each unranked one', () => {
		const ballots = [
			...repeated(['alice'], 3),
			...repeated(['bob', 'alice', 'carol'], 2),
			...repeated(['carol', 'bob'], 4),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('carol', [
				headToHead({
					alice: { bob: 3, carol: 5, dave: 5 },
					bob: { alice: 6, carol: 2, dave: 6 },
					carol: { alice: 4, bob: 4, dave: 6 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				kept('bob', 'dave', 6),
				kept('carol', 'dave', 6),
				kept('alice', 'dave', 5),
				kept('bob', 'alice', 3),
				kept('carol', 'bob', 2),
				setAside('alice', 'carol', 1),
				elected('carol'),
			]),
		);
	});

	it('ranks neither of two options ranked equally above the other', () => {
		const ballots = [
			...repeated(['alice', ['bob', 'carol']], 3),
			...repeated([['bob', 'dave'], 'alice'], 2),
			...repeated(['carol'], 2),
		];
		expect(counted(ballots, { canRankEqually: true })).toStrictEqual(
			declared('alice', [
				headToHead({
					alice: { bob: 3, carol: 5, dave: 3 },
					bob: { alice: 2, carol: 2, dave: 3 },
					carol: { alice: 2, bob: 2, dave: 5 },
					dave: { alice: 2, bob: 0, carol: 2 },
				}),
				kept('alice', 'carol', 3),
				kept('bob', 'dave', 3),
				kept('carol', 'dave', 3),
				kept('alice', 'bob', 1),
				kept('alice', 'dave', 1),
				elected('alice'),
			]),
		);
	});

	it("orders equally strong defeats that can't all be kept by the lot order", () => {
		expect(counted(lotOrderedBallots, { marked: fullPreferences })).toStrictEqual(
			declared('alice', [
				headToHead({
					alice: { bob: 2, carol: 1, dave: 3 },
					bob: { alice: 1, carol: 2, dave: 3 },
					carol: { alice: 2, bob: 1, dave: 3 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				kept('alice', 'dave', 3),
				kept('bob', 'dave', 3),
				kept('carol', 'dave', 3),
				equallyStrong(1, 'bob', 'alice', 'carol'),
				kept('alice', 'bob', 1),
				kept('bob', 'carol', 1),
				setAside('carol', 'alice', 1),
				elected('alice'),
			]),
		);
	});

	it("orders equally strong defeats by both their options' places in the lot order, whichever won", () => {
		const ballots: RankedBallot[] = [
			['alice', 'carol', 'bob', 'dave'],
			['bob', 'dave', 'alice', 'carol'],
			['dave', 'carol', 'bob', 'alice'],
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('carol', [
				headToHead({
					alice: { bob: 1, carol: 2, dave: 1 },
					bob: { alice: 2, carol: 1, dave: 2 },
					carol: { alice: 1, bob: 2, dave: 1 },
					dave: { alice: 2, bob: 1, carol: 2 },
				}),
				equallyStrong(1, 'bob', 'alice', 'carol', 'dave'),
				kept('bob', 'alice', 1),
				kept('carol', 'bob', 1),
				kept('bob', 'dave', 1),
				setAside('alice', 'carol', 1),
				kept('dave', 'alice', 1),
				setAside('dave', 'carol', 1),
				elected('carol'),
			]),
		);
	});

	it('breaks a tie for first between options that no kept defeat beats by the lot order', () => {
		const ballots: RankedBallot[] = [
			['alice', 'bob', 'carol', 'dave'],
			['bob', 'alice', 'carol', 'dave'],
		];
		expect(counted(ballots, { marked: fullPreferences })).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 1, carol: 2, dave: 2 },
					bob: { alice: 1, carol: 2, dave: 2 },
					carol: { alice: 0, bob: 0, dave: 2 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				kept('alice', 'carol', 2),
				kept('alice', 'dave', 2),
				kept('bob', 'carol', 2),
				kept('bob', 'dave', 2),
				kept('carol', 'dave', 2),
				tieForFirst('bob', 'alice'),
				elected('bob'),
			]),
		);
	});

	it('ties every option for first when there are no ballots, and so no defeats', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 0, carol: 0, dave: 0 },
					bob: { alice: 0, carol: 0, dave: 0 },
					carol: { alice: 0, bob: 0, dave: 0 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				tieForFirst('bob', 'alice', 'carol', 'dave'),
				elected('bob'),
			]),
		);
	});

	// alice's and bob's defeats with a margin of 3 are kept first, so carol's defeat of alice, with
	// a margin of 1, closes a cycle with them, and is set aside before the defeats of dave with the
	// same margin, though alice's comes before carol's by their winners.
	it('writes a defeat that closes a cycle with those kept before it ahead of the rest of its margin', () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 3),
			...repeated(['bob', 'carol', 'alice', 'dave'], 2),
			...repeated(['carol', 'alice', 'bob', 'dave'], 2),
			...repeated(['dave'], 6),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('alice', [
				headToHead({
					alice: { bob: 5, carol: 3, dave: 7 },
					bob: { alice: 2, carol: 5, dave: 7 },
					carol: { alice: 4, bob: 2, dave: 7 },
					dave: { alice: 6, bob: 6, carol: 6 },
				}),
				kept('alice', 'bob', 3),
				kept('bob', 'carol', 3),
				setAside('carol', 'alice', 1),
				kept('alice', 'dave', 1),
				kept('bob', 'dave', 1),
				kept('carol', 'dave', 1),
				elected('alice'),
			]),
		);
	});

	// U+FF61 is one UTF-16 code unit and three UTF-8 bytes; U+1F600 is two UTF-16 code units, the
	// first below U+E000, and four UTF-8 bytes. So UTF-16 puts U+1F600 first, and UTF-8 U+FF61.
	it.each([
		["the poll's order", ['a', 'ab', '\u{FF61}', '\u{1F600}']],
		['the reverse', ['\u{1F600}', '\u{FF61}', 'ab', 'a']],
	])(
		"orders defeats left in any order by their options' UTF-8 bytes, an identifier before a longer one it starts, with options in %s",
		(_, pollOptions) => {
			const { trace } = counted([['a', 'ab', '\u{FF61}', '\u{1F600}']], {
				options: pollOptions,
				lotOrder: pollOptions,
			});
			expect(trace.events.slice(1, -2)).toStrictEqual([
				kept('a', 'ab', 1),
				kept('a', '\u{FF61}', 1),
				kept('a', '\u{1F600}', 1),
				kept('ab', '\u{FF61}', 1),
				kept('ab', '\u{1F600}', 1),
				kept('\u{FF61}', '\u{1F600}', 1),
			]);
		},
	);

	it('orders a lone surrogate, which no valid UTF-8 holds, by its code unit, as WTF-8 writes it', () => {
		const identifiers = ['\u{D800}', '\u{E000}', '\u{10000}'];
		const { trace } = counted([identifiers], { options: identifiers, lotOrder: identifiers });
		expect(trace.events.slice(1, -2)).toStrictEqual([
			kept('\u{D800}', '\u{E000}', 1),
			kept('\u{D800}', '\u{10000}', 1),
			kept('\u{E000}', '\u{10000}', 1),
		]);
	});

	// dave beats erin and erin beats frank by 3, so frank's defeat of dave, by 1, closes a cycle with
	// them. alice, bob and carol go round in a cycle of their own, each defeat with a margin of 1, and
	// every option in one cycle and every option in the other each rank above the other on 7
	// ballots. So frank's defeat of dave is set aside first, and the rest of its margin, which can't
	// all be kept, are ordered by the lot order of their own options alone.
	it('sets aside a defeat that closes a cycle with those kept before it ahead of the tie-break that orders the rest of its margin, which ties only their options', () => {
		const ballots = [
			['alice', 'bob', 'carol'],
			['bob', 'carol', 'alice'],
			['carol', 'alice', 'bob'],
			...repeated(['alice', 'bob', 'carol'], 2),
			...repeated(['carol', 'bob', 'alice'], 2),
			...repeated(['dave', 'erin', 'frank'], 3),
			...repeated(['erin', 'frank', 'dave'], 2),
			...repeated(['frank', 'dave', 'erin'], 2),
		];
		const pollOptions = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank'];
		const pollLotOrder = ['frank', 'bob', 'dave', 'alice', 'erin', 'carol'];
		expect(counted(ballots, { options: pollOptions, lotOrder: pollLotOrder })).toStrictEqual(
			declared('dave', [
				headToHead({
					alice: { bob: 4, carol: 3, dave: 7, erin: 7, frank: 7 },
					bob: { alice: 3, carol: 4, dave: 7, erin: 7, frank: 7 },
					carol: { alice: 4, bob: 3, dave: 7, erin: 7, frank: 7 },
					dave: { alice: 7, bob: 7, carol: 7, erin: 5, frank: 3 },
					erin: { alice: 7, bob: 7, carol: 7, dave: 2, frank: 5 },
					frank: { alice: 7, bob: 7, carol: 7, dave: 4, erin: 2 },
				}),
				kept('dave', 'erin', 3),
				kept('erin', 'frank', 3),
				setAside('frank', 'dave', 1),
				equallyStrong(1, 'bob', 'alice', 'carol'),
				kept('alice', 'bob', 1),
				kept('bob', 'carol', 1),
				setAside('carol', 'alice', 1),
				tieForFirst('dave', 'alice'),
				elected('dave'),
			]),
		);
	});

	// Defeats go by their options' identifiers, compared a code point at a time, which is slow when
	// they're long and start alike. A poll's chances can take a count under each of many lot orders, so
	// a count has to do that once, before it's given one.
	it("steps through no option's identifier under a lot order, even one that orders equally strong defeats", () => {
		const countUnder = countOf({
			rules: {
				method: 'ranked-pairs',
				specVersion: 1,
				parameters: { marked: fullPreferences, equalRankings: false },
			},
			options: exampleOptions,
			ballots: lotOrderedBallots,
		});
		using stepping = vi.spyOn(String.prototype, Symbol.iterator);
		const { events } = countUnder(exampleLotOrder);
		const steps = stepping.mock.calls.length;
		expect(events).toContainEqual(equallyStrong(1, 'bob', 'alice', 'carol'));
		expect(steps).toBe(0);
	});

	it('elects the only option of a poll with one, which has no defeats', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [headToHead({ alice: {} }), elected('alice')]),
		);
	});
});
