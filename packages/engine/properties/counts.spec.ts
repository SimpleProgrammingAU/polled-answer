// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The properties every count keeps, whatever its voting method, under each spec version the engine counts.

import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { count, type CountInput } from '../src/count.ts';
import { anyOrderOf, polls } from './lib/polls.ts';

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
