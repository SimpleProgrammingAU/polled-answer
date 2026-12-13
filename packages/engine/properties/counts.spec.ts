// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The properties every count keeps, whatever its voting method, under each spec version the engine counts.

import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import { groupBallots, singleChoiceKey } from '../src/ballots.ts';
import { count, type CountInput } from '../src/count.ts';
import { anyOrderOf, polls } from './lib/polls.ts';

// Whether the engine groups the ballots that mean the same, as it does, or puts each ballot in a
// group of its own, as grouping's properties switch it to.
const grouping = vi.hoisted(() => ({ isOn: true }));

vi.mock(import('../src/ballots.ts'), async (importOriginal) => {
	const original = await importOriginal();
	function grouped<Ballot>(
		ballots: readonly Ballot[],
		keyOf: (ballot: Ballot) => string,
	): ReturnType<typeof original.groupBallots<Ballot>> {
		return grouping.isOn
			? original.groupBallots(ballots, keyOf)
			: ballots.flatMap((ballot) => original.groupBallots([ballot], keyOf));
	}
	return { ...original, groupBallots: grouped };
});

// Polls under each spec version the engine counts, by the spec version's key.
const generators: readonly (readonly [string, fc.Arbitrary<CountInput>])[] = Object.entries(polls);

describe('ballot order', () => {
	const ajv = new Ajv2020({ strict: true, allErrors: true });
	const validTrace = ajv.compile(traceSchema);

	// Counts a poll, which must give a valid trace, then counts its ballots in another order, which
	// must give the same count, trace and all, written the same way, with its totals in one order.
	it.each(generators)(
		'never changes a count under %s, whatever its parameters',
		(_, generator) => {
			const reordered = generator.chain((input) =>
				anyOrderOf(input.ballots).map((ballots) => ({ input, ballots })),
			);
			fc.assert(
				fc.property(reordered, ({ input, ballots }) => {
					const counted = count(input);
					expect(validTrace(counted.trace), JSON.stringify(validTrace.errors)).toBe(true);
					const recounted = count({ ...input, ballots });
					// As JSON, which a trace is published as, since Vitest's strict equality takes an option
					// named `constructor`, whose value can be an object, for an object's type.
					expect(recounted).toEqual(counted);
					expect(JSON.stringify(recounted)).toBe(JSON.stringify(counted));
				}),
			);
		},
	);
});

describe('grouping identical ballots', () => {
	it('can be switched off, each ballot then counted in a group of its own', () => {
		const ballots = ['alice', 'bob', 'alice'];
		expect(groupBallots(ballots, singleChoiceKey)).toStrictEqual([
			{ ballot: 'alice', size: 2n },
			{ ballot: 'bob', size: 1n },
		]);
		expect(eachAlone(() => groupBallots(ballots, singleChoiceKey))).toStrictEqual([
			{ ballot: 'alice', size: 1n },
			{ ballot: 'bob', size: 1n },
			{ ballot: 'alice', size: 1n },
		]);
	});

	// Counts a poll as the engine does, then with each ballot in a group of its own, which must give
	// the same count, trace and all, written the same way. Ballots that mean the same are often
	// written differently, as an Approval ballot's order or a group ranked equally can be, so it also
	// checks that which of them stands for its group makes no difference.
	it.each(generators)(
		'never changes a count under %s, whatever its parameters',
		(_, generator) => {
			fc.assert(
				fc.property(generator, (input) => {
					const counted = count(input);
					const countedAlone = eachAlone(() => count(input));
					// As JSON, as the ballot order's property compares counts.
					expect(countedAlone).toEqual(counted);
					expect(JSON.stringify(countedAlone)).toBe(JSON.stringify(counted));
				}),
			);
		},
	);
});

// Does something with each ballot in a group of its own, then switches grouping back on.
function eachAlone<Result>(act: () => Result): Result {
	grouping.isOn = false;
	try {
		return act();
	} finally {
		grouping.isOn = true;
	}
}
