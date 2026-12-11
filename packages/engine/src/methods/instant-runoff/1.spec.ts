// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Instant-runoff's spec version 1's worked examples (docs/methods/specs/instant-runoff/1.md, "Worked examples"), each counted in full: its result and its trace. Then polls that reach what the examples don't: a total of exactly half the continuing ballots, a three-way tie for last, a tie that looks back past an earlier tie, and a poll with one option.

import type {
	BallotsTransferred,
	OptionElected,
	OptionExcluded,
	RoundStarted,
	TieBreakPlace,
	TieBroken,
	TotalsComputed,
} from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/instant-runoff/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type CountValue, type RankedBallot } from '../../count.ts';
import { countInstantRunoff } from './1.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

const options = ['alice', 'bob', 'carol', 'dave'];
// The lot order that each example's seed gives.
const lotOrder = ['bob', 'alice', 'carol', 'dave'];
// Optional preferences: a ballot ranks as few options as its voter likes.
const optional: CountValue = { min: 1, max: 'all' };

// Counts a poll with the examples' options and lot order, and optional preferences, unless it's
// given its own.
function counted(
	ballots: readonly RankedBallot[],
	poll: { readonly marked?: CountValue; readonly options?: readonly string[] } = {},
): Count {
	const { marked = optional, options: pollOptions = options } = poll;
	const result = count({
		rules: { method: 'instant-runoff', specVersion: 1, parameters: { marked } },
		options: pollOptions,
		ballots,
		lotOrder: lotOrder.filter((option) => pollOptions.includes(option)),
	});
	expect(validTrace(result.trace), JSON.stringify(validTrace.errors)).toBe(true);
	return result;
}

function repeated(ballot: RankedBallot, times: number): RankedBallot[] {
	return Array.from({ length: times }, () => ballot);
}

// The trace's events, each built from what a worked example's tables and steps give it.

function started(round: number): RoundStarted {
	return { type: 'RoundStarted', round };
}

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

function excluded(option: string): OptionExcluded {
	return { type: 'OptionExcluded', option };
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

describe("Instant-runoff's spec version 1", () => {
	it('elects an option with a majority after transfers', () => {
		const ballots = [
			...repeated(['bob', 'alice', 'carol', 'dave'], 3),
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['carol', 'bob', 'alice', 'dave'], 5),
		];
		expect(counted(ballots, { marked: { min: 'all', max: 'all' } })).toStrictEqual(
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

	it('breaks ties only at the tie-break points its 1.json declares', () => {
		const declaredPoints = specVersion.tieBreakPoints.map(({ id }) => id);
		const { trace } = counted([]);
		for (const event of trace.events) {
			if (event.type === 'TieBroken') {
				expect(declaredPoints).toContain(event.tieBreakPoint);
			}
		}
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

	it('elects the only option of a poll with one, in round 1', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [started(1), totalled({ alice: '1' }, '0'), elected('alice')]),
		);
	});
});

describe('countInstantRunoff', () => {
	const rules = {
		method: 'instant-runoff',
		specVersion: 1,
		parameters: { marked: optional },
	} as const;

	// In each poll, `alice` has a majority in round 1, so a count that read only the rankings it
	// needed would elect her without reaching the ballot's second entry.
	it.each([
		['first', [['alice', 'bob'], 'carol']],
		['below an option it reaches', ['alice', ['bob', 'carol']]],
	])(
		'refuses a ballot that ranks options equally, %s, rather than counting it some other way',
		(_, ballot) => {
			const ballots = [ballot, ['alice'], ['bob']];
			expect(() => countInstantRunoff({ rules, options, ballots, lotOrder })).toThrow(
				"A ballot ranks options equally, which Instant-runoff's spec version 1 doesn't allow.",
			);
		},
	);

	it.each([
		['first', ['erin', 'alice']],
		['below an option it reaches', ['alice', 'erin']],
	])("refuses a ballot that ranks an option that isn't the poll's, %s", (_, ballot) => {
		const ballots = [ballot, ['alice'], ['bob']];
		expect(() => countInstantRunoff({ rules, options, ballots, lotOrder })).toThrow(
			`A ballot ranks "erin", which isn't one of the poll's options.`,
		);
	});

	it('refuses a poll with no options', () => {
		expect(() => countInstantRunoff({ rules, options: [], ballots: [], lotOrder: [] })).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});
