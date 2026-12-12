// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Copeland's spec version 1's worked examples (docs/methods/specs/copeland/1.md, "Worked examples"), each counted in full: its result and its trace, whose `TotalsComputed` gives each option's Copeland score. Then a poll with one option.

import type {
	HeadToHeadCountsComputed,
	OptionElected,
	TieBroken,
	TotalsComputed,
} from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/copeland/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type CountValue, type RankedBallot } from '../../count.ts';
import { countCopeland } from './1.ts';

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
			method: 'copeland',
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

// Each option's Copeland score, as the table of scores gives it.
function scored(scores: Readonly<Record<string, number>>): TotalsComputed {
	const written = Object.entries(scores).map(
		([option, score]) => [option, String(score)] as const,
	);
	return { type: 'TotalsComputed', totals: Object.fromEntries(written) };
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

describe("Copeland's spec version 1", () => {
	it('elects the Condorcet winner, with the highest Copeland score', () => {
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
				scored({ alice: 1, bob: 3, carol: -1, dave: -3 }),
				elected('bob'),
			]),
		);
	});

	it('breaks the tie a Condorcet cycle leaves by the lot order, whichever of the tied options beats which', () => {
		const ballots = [
			...repeated(['alice', 'bob', 'carol', 'dave'], 4),
			...repeated(['bob', 'carol', 'alice', 'dave'], 3),
			...repeated(['carol', 'alice', 'bob', 'dave'], 2),
		];
		expect(counted(ballots, { marked: full })).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 6, carol: 4, dave: 9 },
					bob: { alice: 3, carol: 7, dave: 9 },
					carol: { alice: 5, bob: 2, dave: 9 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				scored({ alice: 1, bob: 1, carol: 1, dave: -3 }),
				tieForFirst('bob', 'alice', 'carol'),
				elected('bob'),
			]),
		);
	});

	it('adds nothing to either score for two options of which neither beats the other', () => {
		const ballots: RankedBallot[] = [['alice'], ['bob', 'dave'], ['carol', 'dave', 'alice']];
		expect(counted(ballots)).toStrictEqual(
			declared('dave', [
				headToHead({
					alice: { bob: 2, carol: 1, dave: 1 },
					bob: { alice: 1, carol: 1, dave: 1 },
					carol: { alice: 1, bob: 1, dave: 1 },
					dave: { alice: 2, bob: 1, carol: 1 },
				}),
				scored({ alice: 0, bob: -1, carol: 0, dave: 1 }),
				elected('dave'),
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
				scored({ alice: 3, bob: 0, carol: 0, dave: -3 }),
				elected('alice'),
			]),
		);
	});

	it('ties every option for first when there are no ballots', () => {
		expect(counted([])).toStrictEqual(
			declared('bob', [
				headToHead({
					alice: { bob: 0, carol: 0, dave: 0 },
					bob: { alice: 0, carol: 0, dave: 0 },
					carol: { alice: 0, bob: 0, dave: 0 },
					dave: { alice: 0, bob: 0, carol: 0 },
				}),
				scored({ alice: 0, bob: 0, carol: 0, dave: 0 }),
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

	it('elects the only option of a poll with one, with a Copeland score of 0', () => {
		expect(counted([['alice']], { options: ['alice'] })).toStrictEqual(
			declared('alice', [headToHead({ alice: {} }), scored({ alice: 0 }), elected('alice')]),
		);
	});
});

describe('countCopeland', () => {
	const rules = {
		method: 'copeland',
		specVersion: 1,
		parameters: { marked: optional, equalRankings: true },
	} as const;

	it("refuses a ballot that ranks an option that isn't the poll's", () => {
		const ballots = [['alice'], ['bob', 'erin']];
		expect(() => countCopeland({ rules, options, ballots, lotOrder })).toThrow(
			`A ballot ranks "erin", which isn't one of the poll's options.`,
		);
	});

	it('refuses a poll with no options', () => {
		expect(() => countCopeland({ rules, options: [], ballots: [], lotOrder: [] })).toThrow(
			'A count needs at least one option to elect.',
		);
	});
});
