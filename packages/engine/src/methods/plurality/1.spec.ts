// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Plurality's spec version 1's worked examples (docs/methods/specs/plurality/1.md, "Worked examples"), each counted in full: its result and its trace.

import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import specVersion from '../../../../../docs/methods/specs/plurality/1.json' with { type: 'json' };
import manifest from '../../../package.json' with { type: 'json' };
import { count, type Count, type PluralityRules } from '../../count.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

const rules: PluralityRules = { method: 'plurality', specVersion: 1, parameters: {} };
const options = ['alice', 'bob', 'carol', 'dave'];
// The lot order that each example's seed gives.
const lotOrder = ['bob', 'alice', 'carol', 'dave'];

function counted(ballots: readonly string[]): Count {
	const result = count({ rules, options, ballots, lotOrder });
	expect(validTrace(result.trace), JSON.stringify(validTrace.errors)).toBe(true);
	return result;
}

function repeated(ballot: string, times: number): string[] {
	return Array.from({ length: times }, () => ballot);
}

const engineVersion = manifest.version;

describe("Plurality's spec version 1", () => {
	it('elects a clear winner', () => {
		const ballots = [...repeated('carol', 5), ...repeated('alice', 4), ...repeated('bob', 3)];
		expect(counted(ballots)).toStrictEqual({
			result: { engineVersion, elected: ['carol'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '4', bob: '3', carol: '5', dave: '0' },
					},
					{ type: 'OptionElected', option: 'carol' },
					{ type: 'ResultDeclared', result: { engineVersion, elected: ['carol'] } },
				],
			},
		});
	});

	it('breaks a tie for first by the lot order', () => {
		const ballots = [...repeated('alice', 3), ...repeated('bob', 3), 'carol'];
		expect(counted(ballots)).toStrictEqual({
			result: { engineVersion, elected: ['bob'] },
			trace: {
				schema: 'https://polledanswer.com/schemas/trace/1',
				events: [
					{
						type: 'TotalsComputed',
						totals: { alice: '3', bob: '3', carol: '1', dave: '0' },
					},
					{
						type: 'TieBroken',
						tieBreakPoint: 'tie-for-first',
						choosing: 1,
						order: [
							{ option: 'bob', settledBy: 'lotOrder' },
							{ option: 'alice', settledBy: 'lotOrder' },
						],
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
});
