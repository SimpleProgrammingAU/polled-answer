// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Score's spec version 1's worked examples (docs/methods/specs/score/1.md, "Worked examples"), each counted in full: its result and its trace. Then totals beyond JavaScript's safe integer range, which the spec version computes exactly.

import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/score/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type RangeValue, type ScoredBallot } from '../../count.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

const options = ['alice', 'bob', 'carol', 'dave'];
// The lot order that each example's seed gives.
const lotOrder = ['bob', 'alice', 'carol', 'dave'];
const marked = { min: 1, max: 'all' } as const;

// Counts a poll with the examples' options, lot order and scale, unless it's given its own.
function counted(
	ballots: readonly ScoredBallot[],
	poll: { readonly scale?: RangeValue; readonly options?: readonly string[] } = {},
): Count {
	const { scale = { min: 0, max: 5 }, options: pollOptions = options } = poll;
	const result = count({
		rules: { method: 'score', specVersion: 1, parameters: { marked, scale } },
		options: pollOptions,
		ballots,
		lotOrder: lotOrder.filter((option) => pollOptions.includes(option)),
	});
	expect(validTrace(result.trace), JSON.stringify(validTrace.errors)).toBe(true);
	return result;
}

function repeated(ballot: ScoredBallot, times: number): ScoredBallot[] {
	return Array.from({ length: times }, () => ballot);
}

const engineVersion = manifest.version;

describe("Score's spec version 1", () => {
	it('elects a clear winner', () => {
		const ballots = [
			...repeated({ bob: 5, alice: 4, carol: 0 }, 3),
			...repeated({ alice: 5, bob: 1, carol: 0 }, 4),
			...repeated({ carol: 5, bob: 0, alice: 0 }, 5),
		];
		expect(counted(ballots)).toStrictEqual({
			result: { engineVersion, elected: ['alice'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '32', bob: '19', carol: '25', dave: '0' },
					},
					{ type: 'OptionElected', option: 'alice' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['alice'] } },
				],
			},
		});
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [
			{ carol: 5, dave: 3 },
			{ dave: 5, carol: 3 },
			{ alice: 4, bob: 2 },
		];
		expect(counted(ballots)).toStrictEqual({
			result: { engineVersion, elected: ['carol'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '4', bob: '2', carol: '8', dave: '8' },
					},
					{
						type: 'TieBroken',
						tieBreakPoint: 'tie-for-first',
						choosing: 1,
						order: [
							{ option: 'carol', settledBy: 'lotOrder' },
							{ option: 'dave', settledBy: 'lotOrder' },
						],
					},
					{ type: 'OptionElected', option: 'carol' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['carol'] } },
				],
			},
		});
	});

	it("counts an unscored option as the scale's min, on a negative scale", () => {
		const ballots = [
			{ alice: 1, bob: 1 },
			{ alice: 2, bob: 1 },
			{ bob: 0, carol: 2 },
		];
		expect(counted(ballots, { scale: { min: -2, max: 2 } })).toStrictEqual({
			result: { engineVersion, elected: ['bob'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '1', bob: '2', carol: '-2', dave: '-6' },
					},
					{ type: 'OptionElected', option: 'bob' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['bob'] } },
				],
			},
		});
	});

	it('ties every option for first when there are no ballots', () => {
		expect(counted([])).toStrictEqual({
			result: { engineVersion, elected: ['bob'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '0', bob: '0', carol: '0', dave: '0' },
					},
					{
						type: 'TieBroken',
						tieBreakPoint: 'tie-for-first',
						choosing: 1,
						order: lotOrder.map((option) => ({ option, settledBy: 'lotOrder' })),
					},
					{ type: 'OptionElected', option: 'bob' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['bob'] } },
				],
			},
		});
	});

	it('breaks ties only at the tie-break points its 1.json declares', () => {
		const declared = specVersion.tieBreakPoints.map(({ id }) => id);
		const { trace } = counted([]);
		for (const event of trace.events) {
			if (event.type === 'TieBroken') {
				expect(declared).toContain(event.tieBreakPoint);
			}
		}
	});

	it("counts totals beyond JavaScript's safe integer range exactly, and writes them as ADR 0014 says", () => {
		// Three times the largest safe integer, which a double can't hold: adding the scores up as
		// numbers would give 27021597764222972.
		const largest = Number.MAX_SAFE_INTEGER;
		const ballots = [
			{ alice: largest, bob: largest },
			{ alice: largest, bob: -largest },
			{ alice: largest },
		];
		const { result, trace } = counted(ballots, {
			scale: { min: -largest, max: largest },
			options: ['alice', 'bob', 'carol'],
		});
		expect(String(largest + largest + largest)).not.toBe('27021597764222973');
		expect(result.elected).toStrictEqual(['alice']);
		expect(trace.events[0]).toStrictEqual({
			type: 'TotalsComputed',
			totals: {
				alice: '27021597764222973',
				bob: '-9007199254740991',
				carol: '-27021597764222973',
			},
		});
	});
});
