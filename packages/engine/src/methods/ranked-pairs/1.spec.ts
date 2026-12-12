// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Ranked Pairs' spec version 1's worked examples (docs/methods/specs/ranked-pairs/1.md, "Worked examples"), each counted in full: its result and its trace, with its defeats in the order trace schema v1 fixes. Then polls that reach what the examples don't: a defeat set aside beside defeats of its margin that are kept, identifiers that UTF-8 and UTF-16 order differently, and a poll with one option.

import type {
	DefeatKept,
	DefeatSetAside,
	HeadToHeadCountsComputed,
	OptionElected,
	TieBroken,
} from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/ranked-pairs/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type CountValue, type RankedBallot } from '../../count.ts';
import { countRankedPairs } from './1.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

const options = ['alice', 'bob', 'carol', 'dave'];
// The lot order that each example's seed gives.
const lotOrder = ['bob', 'alice', 'carol', 'dave'];
// Full preferences: every ballot ranks every option.
const full: CountValue = { min: 'all', max: 'all' };
// Optional preferences: a ballot ranks as few options as its voter likes.
const optional: CountValue = { min: 1, max: 'all' };

// Counts a poll with the examples' options and lot order, with optional preferences and no equal
// rankings, unless it's given its own.
function counted(
	ballots: readonly RankedBallot[],
	poll: {
		readonly marked?: CountValue;
		readonly canRankEqually?: boolean;
		readonly options?: readonly string[];
		readonly lotOrder?: readonly string[];
	} = {},
): Count {
	const {
		marked = optional,
		canRankEqually = false,
		options: pollOptions = options,
		lotOrder: pollLotOrder = lotOrder.filter((option) => pollOptions.includes(option)),
	} = poll;
	const result = count({
		rules: {
			method: 'ranked-pairs',
			specVersion: 1,
			parameters: { marked, equalRankings: canRankEqually },
		},
		options: pollOptions,
		ballots,
		lotOrder: pollLotOrder,
	});
	expect(validTrace(result.trace), JSON.stringify(validTrace.errors)).toBe(true);
	return result;
}

function repeated(ballot: RankedBallot, times: number): RankedBallot[] {
	return Array.from({ length: times }, () => ballot);
}

// The trace's events, each built from what a worked example's tables and steps give it.

// A table of a worked example's head-to-head counts, which gives each row's count over each column.
type Table = Readonly<Record<string, Readonly<Record<string, number>>>>;

function headToHead(rows: Table): HeadToHeadCountsComputed {
	const built = new Map<string, Record<string, string>>();
	for (const [option, row] of Object.entries(rows)) {
		const cells = Object.entries(row).map(([other, cell]) => [other, String(cell)] as const);
		built.set(option, Object.fromEntries(cells));
	}
	return { type: 'HeadToHeadCountsComputed', headToHeadCounts: Object.fromEntries(built) };
}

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

function tieForFirst(...order: readonly string[]): TieBroken {
	return {
		type: 'TieBroken',
		tieBreakPoint: 'tie-for-first',
		choosing: 1,
		order: order.map((option) => ({ option, settledBy: 'lotOrder' })),
	};
}

function elected(option: string): OptionElected {
	return { type: 'OptionElected', option };
}

const engineVersion = manifest.version;

// A count's result and trace, which ends with its result.
function declared(winner: string, events: Count['trace']['events']): Count {
	const result = { engineVersion, elected: [winner] };
	return {
		result,
		trace: {
			schema: 'https://polledanswer.com/schemas/trace/1',
			events: [...events, { type: 'ResultDeclared', result }],
		},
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
		expect(counted(ballots, { marked: full })).toStrictEqual(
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
		expect(counted(ballots, { marked: full })).toStrictEqual(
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
		expect(counted(lotOrderedBallots, { marked: full })).toStrictEqual(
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
		expect(counted(ballots, { marked: full })).toStrictEqual(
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
		expect(counted(ballots, { marked: full })).toStrictEqual(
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

	it('breaks ties only at the tie-break points its 1.json declares', () => {
		const declaredPoints = specVersion.tieBreakPoints.map(({ id }) => id);
		for (const ballots of [lotOrderedBallots, []]) {
			const { trace } = counted(ballots);
			for (const event of trace.events) {
				if (event.type === 'TieBroken') {
					expect(declaredPoints).toContain(event.tieBreakPoint);
				}
			}
		}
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

	it('elects the only option of a poll with one, which has no defeats', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [headToHead({ alice: {} }), elected('alice')]),
		);
	});
});

describe('countRankedPairs', () => {
	const rules = {
		method: 'ranked-pairs',
		specVersion: 1,
		parameters: { marked: optional, equalRankings: true },
	} as const;

	it("refuses a ballot that ranks an option that isn't the poll's", () => {
		const ballots = [['alice'], ['bob', 'erin']];
		expect(() => countRankedPairs({ rules, options, ballots, lotOrder })).toThrow(
			`A ballot ranks "erin", which isn't one of the poll's options.`,
		);
	});

	it('refuses a poll with no options', () => {
		expect(() => countRankedPairs({ rules, options: [], ballots: [], lotOrder: [] })).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});
