// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The Borda count's spec version 1's worked examples (docs/methods/specs/borda/1.md, "Worked examples"), each counted in full: its result and its trace. Then each ballot in their tables, counted alone, which gives its points, and a poll with one option.

import type { OptionElected, TieBroken, TotalsComputed } from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/borda/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type CountValue, type RankedBallot } from '../../count.ts';
import { countBorda } from './1.ts';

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
	} = {},
): Count {
	const { marked = optional, canRankEqually = false, options: pollOptions = options } = poll;
	const result = count({
		rules: {
			method: 'borda',
			specVersion: 1,
			parameters: { marked, equalRankings: canRankEqually },
		},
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

function totalled(totals: Readonly<Record<string, string>>): TotalsComputed {
	return { type: 'TotalsComputed', totals };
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

describe("The Borda count's spec version 1", () => {
	it('elects the option with the highest Borda score over the Condorcet winner', () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 3),
			...repeated(['bob', 'carol', 'alice', 'dave'], 2),
		];
		expect(counted(ballots, { marked: full })).toStrictEqual(
			declared('bob', [
				totalled({ alice: '7', bob: '9', carol: '-1', dave: '-15' }),
				elected('bob'),
			]),
		);
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['bob', 'carol', 'alice', 'dave'], 3),
			...repeated(['carol', 'alice', 'bob', 'dave'], 2),
		];
		expect(counted(ballots, { marked: full })).toStrictEqual(
			declared('bob', [
				totalled({ alice: '11', bob: '11', carol: '5', dave: '-27' }),
				tieForFirst('bob', 'alice'),
				elected('bob'),
			]),
		);
	});

	it('ranks each option a ballot ranks above each it leaves unranked', () => {
		const ballots = [
			...repeated(['alice'], 2),
			...repeated(['alice', 'bob'], 3),
			...repeated(['carol', 'bob', 'dave'], 4),
		];
		expect(counted(ballots)).toStrictEqual(
			declared('bob', [
				totalled({ alice: '3', bob: '5', carol: '4', dave: '-12' }),
				elected('bob'),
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
				totalled({ alice: '5', bob: '2', carol: '0', dave: '-7' }),
				elected('alice'),
			]),
		);
	});

	it('ties every option for first when there are no ballots', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				totalled({ alice: '0', bob: '0', carol: '0', dave: '0' }),
				tieForFirst('bob', 'alice', 'carol', 'dave'),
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

	// Each ballot in the worked examples' tables, with the points the table gives each option.
	it.each<[string, RankedBallot, readonly number[]]>([
		['every option, one at a time', ['alice', 'bob', 'carol', 'dave'], [3, 1, -1, -3]],
		['every option, in another order', ['bob', 'carol', 'alice', 'dave'], [-1, 3, 1, -3]],
		['every option, in a third order', ['carol', 'alice', 'bob', 'dave'], [1, -1, 3, -3]],
		['one option', ['alice'], [3, -1, -1, -1]],
		['two options', ['alice', 'bob'], [3, 1, -2, -2]],
		['three options', ['carol', 'bob', 'dave'], [-3, 1, 3, -1]],
		['a group below an option', ['alice', ['bob', 'carol']], [3, 0, 0, -3]],
		['a group above an option', [['bob', 'dave'], 'alice'], [-1, 2, -3, 2]],
		['one option, below no other', ['carol'], [-1, -1, 3, -1]],
	])('gives a ballot that ranks %s the points its table gives', (_, ballot, points) => {
		const { trace } = counted([ballot], { canRankEqually: true });
		const written = options.map((option, at): [string, string] => [option, String(points[at])]);
		expect(trace.events[0]).toStrictEqual(totalled(Object.fromEntries(written)));
	});

	it('elects the only option of a poll with one, with a Borda score of 0', () => {
		expect(counted([['alice'], ['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [totalled({ alice: '0' }), elected('alice')]),
		);
	});
});

describe('countBorda', () => {
	const rules = {
		method: 'borda',
		specVersion: 1,
		parameters: { marked: optional, equalRankings: true },
	} as const;

	it("refuses a ballot that ranks an option that isn't the poll's", () => {
		const ballots = [['alice'], ['bob', 'erin']];
		expect(() => countBorda({ rules, options, ballots, lotOrder })).toThrow(
			`A ballot marks "erin", which isn't one of the poll's options.`,
		);
	});

	it.each([
		['one at a time', ['alice', 'bob', 'alice']],
		['in a group', ['alice', ['bob', 'alice']]],
	])(
		'refuses a ballot that ranks an option twice, %s, rather than count it twice or once',
		(_, ballot) => {
			expect(() => countBorda({ rules, options, ballots: [ballot], lotOrder })).toThrow(
				'A ballot marks "alice" twice.',
			);
		},
	);

	it('refuses a poll with no options', () => {
		expect(() => countBorda({ rules, options: [], ballots: [], lotOrder: [] })).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});
