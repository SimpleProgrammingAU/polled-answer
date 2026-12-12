// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Australian Senate STV's spec version 1's worked examples (docs/methods/specs/au-stv-senate/1.md, "Worked examples"), each counted in full: its result and its trace. Then the polls its "Voting criteria" section counts, and polls that reach what the examples don't: two surpluses from one round, seats filled part-way through an exclusion, an exclusion in three parcels with votes lost to rounding below 0, two groups tied in the order of election, a three-way tie for exclusion, and polls with no more options than seats.

import type {
	BallotsTransferred,
	OptionElected,
	OptionExcluded,
	QuotaComputed,
	RoundStarted,
	TieBreakPlace,
	TieBroken,
	TotalsComputed,
} from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/au-stv-senate/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type RankedBallot } from '../../count.ts';
import { countAustralianSenateStv } from './1.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

const options = ['alice', 'bob', 'carol', 'dave'];
// The lot order that each example's seed gives, then the options that only some polls here add.
const lotOrder = ['bob', 'alice', 'carol', 'dave', 'erin', 'frank'];

// Counts a poll that fills `seats`, with optional preferences, the examples' options unless it's
// given its own, and their lot order.
function counted(
	seats: number,
	ballots: readonly RankedBallot[],
	pollOptions: readonly string[] = options,
): Count {
	const result = count({
		rules: {
			method: 'au-stv-senate',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' }, seats },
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

function quota(votes: string): QuotaComputed {
	return { type: 'QuotaComputed', quota: votes };
}

function started(round: number): RoundStarted {
	return { type: 'RoundStarted', round };
}

function transferred(
	from: string,
	transferValue: string,
	received: Readonly<Record<string, string>>,
	exhausted: string,
): BallotsTransferred {
	return { type: 'BallotsTransferred', from, transferValue, received, exhausted };
}

function totalled(
	totals: Readonly<Record<string, string>>,
	exhaustedVotes: string,
	votesLostToRounding: string,
): TotalsComputed {
	return { type: 'TotalsComputed', totals, exhaustedVotes, votesLostToRounding };
}

function tie(
	tieBreakPoint: 'tie-for-exclusion' | 'tie-in-the-order-of-election' | 'tie-for-the-last-seat',
	round: number,
	order: readonly (readonly [string, TieBreakPlace['settledBy']])[],
): TieBroken {
	return {
		type: 'TieBroken',
		tieBreakPoint,
		round,
		choosing: tieBreakPoint === 'tie-in-the-order-of-election' ? order.length : 1,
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
function declared(winners: readonly string[], events: Count['trace']['events']): Count {
	const result = { engineVersion, elected: winners };
	return {
		result,
		trace: {
			schema: 'https://polledanswer.com/schemas/trace/1',
			events: [...events, { type: 'ResultDeclared', result }],
		},
	};
}

describe("Australian Senate STV's spec version 1", () => {
	it('transfers a surplus, then elects the option with more votes to the last seat', () => {
		const ballots = [
			...repeated(['alice', 'bob'], 7),
			...repeated(['alice', 'carol'], 5),
			...repeated(['alice'], 2),
			...repeated(['bob'], 6),
			...repeated(['carol'], 5),
			...repeated(['dave', 'carol'], 3),
			...repeated(['dave'], 2),
		];
		expect(counted(2, ballots)).toStrictEqual(
			declared(
				['alice', 'carol'],
				[
					quota('11'),
					started(1),
					totalled({ alice: '14', bob: '6', carol: '5', dave: '5' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '3/14', { bob: '7', carol: '5', dave: '0' }, '2'),
					totalled({ alice: '11', bob: '7', carol: '6', dave: '5' }, '0', '1'),
					excluded('dave'),
					started(3),
					transferred('dave', '1/1', { bob: '0', carol: '3' }, '2'),
					totalled({ alice: '11', bob: '7', carol: '9' }, '2', '1'),
					elected('carol'),
				],
			),
		);
	});

	it('transfers an exclusion in two parcels, and an option elected part-way gets none of the second', () => {
		const ballots = [
			...repeated(['alice', 'dave', 'bob', 'carol'], 3),
			...repeated(['alice', 'bob'], 5),
			...repeated(['alice'], 8),
			...repeated(['bob', 'carol'], 8),
			...repeated(['carol'], 7),
			...repeated(['dave', 'bob', 'carol'], 3),
			...repeated(['dave'], 2),
		];
		expect(counted(3, ballots)).toStrictEqual(
			declared(
				['alice', 'bob', 'carol'],
				[
					quota('10'),
					started(1),
					totalled({ alice: '16', bob: '8', carol: '7', dave: '5' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '3/8', { bob: '5', carol: '0', dave: '3' }, '8'),
					totalled({ alice: '10', bob: '9', carol: '7', dave: '6' }, '3', '1'),
					excluded('dave'),
					started(3),
					transferred('dave', '1/1', { bob: '3', carol: '0' }, '2'),
					totalled({ alice: '10', bob: '12', carol: '7', dave: '1' }, '5', '1'),
					elected('bob'),
					started(4),
					transferred('dave', '3/8', { carol: '3' }, '0'),
					totalled({ alice: '10', bob: '12', carol: '8' }, '5', '1'),
					started(5),
					transferred('bob', '1/8', { carol: '11' }, '5'),
					totalled({ alice: '10', bob: '10', carol: '9' }, '5', '2'),
					elected('carol'),
				],
			),
		);
	});

	it('breaks a tie for exclusion by an earlier round', () => {
		const ballots = [
			...repeated(['alice', 'bob'], 13),
			...repeated(['bob', 'carol'], 4),
			...repeated(['carol'], 6),
			...repeated(['dave'], 7),
		];
		expect(counted(2, ballots)).toStrictEqual(
			declared(
				['alice', 'carol'],
				[
					quota('11'),
					started(1),
					totalled({ alice: '13', bob: '4', carol: '6', dave: '7' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '2/13', { bob: '13', carol: '0', dave: '0' }, '0'),
					totalled({ alice: '11', bob: '6', carol: '6', dave: '7' }, '0', '0'),
					tie('tie-for-exclusion', 2, [
						['carol', 'rules'],
						['bob', 'rules'],
					]),
					excluded('bob'),
					started(3),
					transferred('bob', '1/1', { carol: '4', dave: '0' }, '0'),
					totalled({ alice: '11', bob: '2', carol: '10', dave: '7' }, '0', '0'),
					started(4),
					transferred('bob', '2/13', { carol: '0', dave: '0' }, '13'),
					totalled({ alice: '11', carol: '10', dave: '7' }, '2', '0'),
					elected('carol'),
				],
			),
		);
	});

	it('breaks a tie for exclusion and a tie for the last seat by the lot order', () => {
		const ballots = [
			...repeated(['alice', 'carol'], 11),
			...repeated(['bob'], 7),
			...repeated(['carol'], 6),
			['dave', 'carol'],
			...repeated(['dave'], 5),
		];
		expect(counted(2, ballots)).toStrictEqual(
			declared(
				['alice', 'bob'],
				[
					quota('11'),
					started(1),
					totalled({ alice: '11', bob: '7', carol: '6', dave: '6' }, '0', '0'),
					elected('alice'),
					tie('tie-for-exclusion', 1, [
						['carol', 'lotOrder'],
						['dave', 'lotOrder'],
					]),
					excluded('dave'),
					started(2),
					transferred('dave', '1/1', { bob: '0', carol: '1' }, '5'),
					totalled({ alice: '11', bob: '7', carol: '7' }, '5', '0'),
					tie('tie-for-the-last-seat', 2, [
						['bob', 'lotOrder'],
						['carol', 'lotOrder'],
					]),
					elected('bob'),
				],
			),
		);
	});

	it('breaks a tie in the order of election by an earlier round', () => {
		const ballots = [
			...repeated(['alice', 'bob'], 12),
			...repeated(['alice', 'carol'], 6),
			...repeated(['bob'], 7),
			...repeated(['carol'], 9),
			...repeated(['dave'], 6),
		];
		expect(counted(3, ballots)).toStrictEqual(
			declared(
				['alice', 'carol', 'bob'],
				[
					quota('11'),
					started(1),
					totalled({ alice: '18', bob: '7', carol: '9', dave: '6' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '7/18', { bob: '12', carol: '6', dave: '0' }, '0'),
					totalled({ alice: '11', bob: '11', carol: '11', dave: '6' }, '0', '1'),
					tie('tie-in-the-order-of-election', 2, [
						['carol', 'rules'],
						['bob', 'rules'],
					]),
					elected('carol'),
					elected('bob'),
				],
			),
		);
	});

	it('orders three options tied in the order of election two at a time', () => {
		const ballots = [
			...repeated(['alice', 'bob'], 5),
			...repeated(['alice', 'carol'], 5),
			...repeated(['alice', 'dave'], 3),
			...repeated(['alice'], 7),
			...repeated(['bob'], 8),
			...repeated(['carol'], 8),
			...repeated(['dave'], 9),
		];
		expect(counted(4, ballots)).toStrictEqual(
			declared(
				['alice', 'dave', 'bob', 'carol'],
				[
					quota('10'),
					started(1),
					totalled({ alice: '20', bob: '8', carol: '8', dave: '9' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '1/2', { bob: '5', carol: '5', dave: '3' }, '7'),
					totalled({ alice: '10', bob: '10', carol: '10', dave: '10' }, '3', '2'),
					tie('tie-in-the-order-of-election', 2, [
						['dave', 'rules'],
						['bob', 'lotOrder'],
						['carol', 'lotOrder'],
					]),
					elected('dave'),
					elected('bob'),
					elected('carol'),
				],
			),
		);
	});

	it('counts a poll with no ballots in round 1 alone, excluding and electing by the lot order', () => {
		expect(counted(2, [])).toStrictEqual(
			declared(
				['bob', 'alice'],
				[
					quota('1'),
					started(1),
					totalled({ alice: '0', bob: '0', carol: '0', dave: '0' }, '0', '0'),
					tie('tie-for-exclusion', 1, [
						['bob', 'lotOrder'],
						['alice', 'lotOrder'],
						['carol', 'lotOrder'],
						['dave', 'lotOrder'],
					]),
					excluded('dave'),
					tie('tie-for-exclusion', 1, [
						['bob', 'lotOrder'],
						['alice', 'lotOrder'],
						['carol', 'lotOrder'],
					]),
					excluded('carol'),
					tie('tie-in-the-order-of-election', 1, [
						['bob', 'lotOrder'],
						['alice', 'lotOrder'],
					]),
					elected('bob'),
					elected('alice'),
				],
			),
		);
	});

	describe('counts the polls of its "Voting criteria" section', () => {
		it('elects dave with the quota rounded, though four of five voters prefer carol', () => {
			const ballots = [
				...repeated(['alice', 'bob', 'carol', 'dave'], 4),
				['dave', 'alice', 'bob', 'carol'],
			];
			expect(counted(3, ballots).result.elected).toStrictEqual(['alice', 'bob', 'dave']);
		});

		it('elects bob, as a surplus moves every ballot at one transfer value', () => {
			const ballots = [
				...repeated(['alice', 'carol', 'bob', 'dave', 'erin'], 20),
				...repeated(['carol', 'dave', 'erin', 'alice', 'bob'], 15),
				...repeated(['erin', 'carol', 'dave', 'alice', 'bob'], 12),
				...repeated(['dave', 'carol', 'erin', 'alice', 'bob'], 10),
				...repeated(['bob', 'alice', 'carol', 'dave', 'erin'], 14),
			];
			const pollOptions = [...options, 'erin'];
			expect(counted(3, ballots, pollOptions).result.elected).toStrictEqual([
				'alice',
				'carol',
				'bob',
			]);
		});
	});

	it('transfers the larger of two surpluses from one round first, and ends once every seat is filled', () => {
		const ballots = [
			...repeated(['alice', 'dave'], 8),
			...repeated(['bob', 'carol'], 10),
			...repeated(['carol'], 2),
			...repeated(['dave'], 2),
		];
		expect(counted(3, ballots)).toStrictEqual(
			declared(
				['bob', 'alice', 'carol'],
				[
					quota('6'),
					started(1),
					totalled({ alice: '8', bob: '10', carol: '2', dave: '2' }, '0', '0'),
					elected('bob'),
					elected('alice'),
					started(2),
					transferred('bob', '2/5', { carol: '10', dave: '0' }, '0'),
					totalled({ alice: '8', bob: '6', carol: '6', dave: '2' }, '0', '0'),
					elected('carol'),
				],
			),
		);
	});

	it('ends part-way through an exclusion once every seat is filled', () => {
		const ballots = [
			...repeated(['alice', 'dave', 'bob'], 12),
			...repeated(['bob'], 7),
			...repeated(['carol'], 7),
			...repeated(['dave', 'carol'], 3),
		];
		expect(counted(2, ballots)).toStrictEqual(
			declared(
				['alice', 'carol'],
				[
					quota('10'),
					started(1),
					totalled({ alice: '12', bob: '7', carol: '7', dave: '3' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '1/6', { bob: '0', carol: '0', dave: '12' }, '0'),
					totalled({ alice: '10', bob: '7', carol: '7', dave: '5' }, '0', '0'),
					excluded('dave'),
					started(3),
					transferred('dave', '1/1', { bob: '0', carol: '3' }, '0'),
					totalled({ alice: '10', bob: '7', carol: '10', dave: '2' }, '0', '0'),
					elected('carol'),
				],
			),
		);
	});

	it('transfers an exclusion in three parcels, one of them winning back votes lost to rounding', () => {
		const ballots = [
			...repeated(['alice', 'erin', 'dave'], 3),
			...repeated(['alice', 'frank', 'erin', 'dave'], 3),
			...repeated(['alice'], 78),
			...repeated(['bob', 'erin'], 3),
			...repeated(['bob'], 60),
			...repeated(['carol'], 8),
			...repeated(['dave'], 6),
			...repeated(['erin', 'dave'], 2),
			['frank'],
		];
		const pollOptions = [...options, 'erin', 'frank'];
		expect(counted(3, ballots, pollOptions)).toStrictEqual(
			declared(
				['alice', 'bob', 'dave'],
				[
					quota('42'),
					started(1),
					totalled(
						{ alice: '84', bob: '63', carol: '8', dave: '6', erin: '2', frank: '1' },
						'0',
						'0',
					),
					elected('alice'),
					elected('bob'),
					started(2),
					transferred(
						'alice',
						'1/2',
						{ carol: '0', dave: '0', erin: '3', frank: '3' },
						'78',
					),
					totalled(
						{ alice: '42', bob: '63', carol: '8', dave: '6', erin: '3', frank: '2' },
						'39',
						'1',
					),
					started(3),
					transferred(
						'bob',
						'1/3',
						{ carol: '0', dave: '0', erin: '3', frank: '0' },
						'60',
					),
					totalled(
						{ alice: '42', bob: '42', carol: '8', dave: '6', erin: '4', frank: '2' },
						'59',
						'1',
					),
					excluded('frank'),
					started(4),
					transferred('frank', '1/1', { carol: '0', dave: '0', erin: '0' }, '1'),
					totalled(
						{ alice: '42', bob: '42', carol: '8', dave: '6', erin: '4', frank: '1' },
						'60',
						'1',
					),
					started(5),
					transferred('frank', '1/2', { carol: '0', dave: '0', erin: '3' }, '0'),
					totalled(
						{ alice: '42', bob: '42', carol: '8', dave: '6', erin: '5' },
						'60',
						'1',
					),
					excluded('erin'),
					started(6),
					transferred('erin', '1/1', { carol: '0', dave: '2' }, '0'),
					totalled(
						{ alice: '42', bob: '42', carol: '8', dave: '8', erin: '3' },
						'60',
						'1',
					),
					started(7),
					// Six ballots that brought erin 1 vote in each of two rounds now bring dave 3.
					transferred('erin', '1/2', { carol: '0', dave: '6' }, '0'),
					totalled(
						{ alice: '42', bob: '42', carol: '8', dave: '11', erin: '1' },
						'60',
						'0',
					),
					started(8),
					transferred('erin', '1/3', { carol: '0', dave: '0' }, '3'),
					totalled({ alice: '42', bob: '42', carol: '8', dave: '11' }, '61', '0'),
					elected('dave'),
				],
			),
		);
	});

	it('breaks a tie in the order of election for each group of options elected with equal votes', () => {
		const ballots = [
			...repeated(['alice'], 10),
			...repeated(['bob'], 10),
			...repeated(['carol'], 8),
			...repeated(['dave'], 8),
		];
		expect(counted(4, ballots)).toStrictEqual(
			declared(
				['bob', 'alice', 'carol', 'dave'],
				[
					quota('8'),
					started(1),
					totalled({ alice: '10', bob: '10', carol: '8', dave: '8' }, '0', '0'),
					tie('tie-in-the-order-of-election', 1, [
						['bob', 'lotOrder'],
						['alice', 'lotOrder'],
					]),
					elected('bob'),
					elected('alice'),
					tie('tie-in-the-order-of-election', 1, [
						['carol', 'lotOrder'],
						['dave', 'lotOrder'],
					]),
					elected('carol'),
					elected('dave'),
				],
			),
		);
	});

	it('breaks a three-way tie for exclusion by an earlier round for one option and the lot order for two', () => {
		const ballots = [
			...repeated(['alice', 'bob'], 13),
			['alice'],
			...repeated(['bob', 'carol'], 4),
			...repeated(['carol'], 6),
			...repeated(['dave'], 6),
		];
		expect(counted(2, ballots)).toStrictEqual(
			declared(
				['alice', 'carol'],
				[
					quota('11'),
					started(1),
					totalled({ alice: '14', bob: '4', carol: '6', dave: '6' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '3/14', { bob: '13', carol: '0', dave: '0' }, '1'),
					totalled({ alice: '11', bob: '6', carol: '6', dave: '6' }, '0', '1'),
					tie('tie-for-exclusion', 2, [
						['carol', 'lotOrder'],
						['dave', 'lotOrder'],
						['bob', 'rules'],
					]),
					excluded('bob'),
					started(3),
					transferred('bob', '1/1', { carol: '4', dave: '0' }, '0'),
					totalled({ alice: '11', bob: '2', carol: '10', dave: '6' }, '0', '1'),
					started(4),
					transferred('bob', '3/14', { carol: '0', dave: '0' }, '13'),
					totalled({ alice: '11', carol: '10', dave: '6' }, '2', '1'),
					elected('carol'),
				],
			),
		);
	});

	it('elects the only option of a poll with one', () => {
		expect(counted(1, repeated(['alice'], 3), ['alice'])).toStrictEqual(
			declared(
				['alice'],
				[quota('2'), started(1), totalled({ alice: '3' }, '0', '0'), elected('alice')],
			),
		);
	});

	it('elects every option of a poll with fewer options than seats, transferring each surplus first', () => {
		const ballots = [...repeated(['alice', 'bob'], 5), ['bob']];
		expect(counted(3, ballots, ['alice', 'bob'])).toStrictEqual(
			declared(
				['alice', 'bob'],
				[
					quota('2'),
					started(1),
					totalled({ alice: '5', bob: '1' }, '0', '0'),
					elected('alice'),
					started(2),
					transferred('alice', '3/5', { bob: '5' }, '0'),
					totalled({ alice: '2', bob: '4' }, '0', '0'),
					elected('bob'),
					started(3),
					transferred('bob', '1/3', {}, '6'),
					totalled({ alice: '2', bob: '2' }, '2', '0'),
				],
			),
		);
	});

	it('elects every option of a poll whose seats are the largest safe integer', () => {
		const { result } = counted(Number.MAX_SAFE_INTEGER, [['alice', 'bob']]);
		expect(result.elected).toStrictEqual(['alice', 'bob', 'carol', 'dave']);
	});

	it('refuses a poll whose seats are not a safe integer of at least 1', () => {
		for (const seats of [0, 1.5, NaN]) {
			expect(() => counted(seats, [['alice']])).toThrow(RangeError);
		}
	});

	it('breaks ties only at the tie-break points its 1.json declares, reaching each', () => {
		const declaredPoints = specVersion.tieBreakPoints.map(({ id }) => id);
		const lotOrderBreaks = [
			...repeated(['alice', 'carol'], 11),
			...repeated(['bob'], 7),
			...repeated(['carol'], 6),
			['dave', 'carol'],
			...repeated(['dave'], 5),
		];
		const reached = new Set<string>();
		for (const { trace } of [counted(2, []), counted(2, lotOrderBreaks)]) {
			for (const event of trace.events) {
				if (event.type !== 'TieBroken') {
					continue;
				}
				expect(declaredPoints).toContain(event.tieBreakPoint);
				reached.add(event.tieBreakPoint);
			}
		}
		expect(reached).toStrictEqual(new Set(declaredPoints));
	});

	describe('when called directly, without the checks count makes', () => {
		const rules = {
			method: 'au-stv-senate',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' }, seats: 1 },
		} as const;

		it.each([
			['ranks no option', []],
			['ranks options equally', [['alice', 'bob']]],
			['ranks an option that is not one of the poll’s', ['alice', 'erin']],
		])('refuses a ballot that %s, rather than counting it some other way', (_, ballot) => {
			const input = {
				rules,
				options,
				ballots: [['alice'], ballot as RankedBallot],
				lotOrder,
			};
			expect(() => countAustralianSenateStv(input)).toThrow(RangeError);
		});

		it.each([0, 1.5])('refuses seats of %s', (seats) => {
			const input = {
				rules: { ...rules, parameters: { ...rules.parameters, seats } },
				options,
				ballots: [['alice']],
				lotOrder,
			};
			expect(() => countAustralianSenateStv(input)).toThrow(RangeError);
		});

		it.each([
			['leaves out an option', ['bob', 'alice', 'carol']],
			['holds an option twice', ['bob', 'alice', 'carol', 'dave', 'alice']],
		])('refuses a lot order that %s, rather than breaking a tie without it', (_, order) => {
			const input = { rules, options, ballots: [['alice']], lotOrder: order };
			expect(() => countAustralianSenateStv(input)).toThrow(RangeError);
		});
	});
});
