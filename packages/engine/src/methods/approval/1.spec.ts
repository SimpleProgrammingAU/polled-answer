// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Approval's spec version 1's worked examples (docs/methods/specs/approval/1.md, "Worked examples"), each counted in full: its result and its trace.

import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/approval/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type ApprovalRules, type Count, type MultiChoiceBallot } from '../../count.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

const rules: ApprovalRules = {
	method: 'approval',
	specVersion: 1,
	parameters: { marked: { min: 1, max: 'all' } },
};
const options = ['alice', 'bob', 'carol', 'dave'];
// The lot order that each example's seed gives.
const lotOrder = ['bob', 'alice', 'carol', 'dave'];

function counted(ballots: readonly MultiChoiceBallot[]): Count {
	const result = count({ rules, options, ballots, lotOrder });
	expect(validTrace(result.trace), JSON.stringify(validTrace.errors)).toBe(true);
	return result;
}

function repeated(ballot: MultiChoiceBallot, times: number): MultiChoiceBallot[] {
	return Array.from({ length: times }, () => ballot);
}

const engineVersion = manifest.version;

describe("Approval's spec version 1", () => {
	it('elects a clear winner', () => {
		const ballots = [
			...repeated(['bob', 'alice'], 3),
			...repeated(['alice'], 4),
			...repeated(['carol'], 5),
		];
		expect(counted(ballots)).toStrictEqual({
			result: { engineVersion, elected: ['alice'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '7', bob: '3', carol: '5', dave: '0' },
					},
					{ type: 'OptionElected', option: 'alice' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['alice'] } },
				],
			},
		});
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [['alice', 'carol'], ['alice'], ['bob', 'carol'], ['dave']];
		expect(counted(ballots)).toStrictEqual({
			result: { engineVersion, elected: ['alice'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '2', bob: '1', carol: '2', dave: '1' },
					},
					{
						type: 'TieBroken',
						tieBreakPoint: 'tie-for-first',
						choosing: 1,
						order: [
							{ option: 'alice', settledBy: 'lotOrder' },
							{ option: 'carol', settledBy: 'lotOrder' },
						],
					},
					{ type: 'OptionElected', option: 'alice' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['alice'] } },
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
});
