// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The properties every count keeps, whatever its voting method, under each spec version the engine counts.

import path from 'node:path';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import type { CountInput, Rules } from '../src/count.ts';
import type { MethodCount, ValidCountInput } from '../src/method-count.ts';
import { specVersionOf } from '../src/spec-versions.ts';
import { validBallots } from '../src/validity.ts';
import { countAndCheckTrace } from '../testing/counting.ts';
import { anyOrderOf, pollsBySpecVersion } from './lib/polls.ts';

describe('ballot order', () => {
	// Counts a poll, then counts its ballots in another order, which must give the same count, trace
	// and all, written the same way, with its totals in one order.
	it.each(pollsBySpecVersion)(
		'never changes a count under %s, whatever its parameters',
		(_, generator) => {
			const reordered = generator.chain((input) =>
				anyOrderOf(input.ballots).map((ballots) => ({ input, ballots })),
			);
			fc.assert(
				fc.property(reordered, ({ input, ballots }) => {
					const counted = countAndCheckTrace(input);
					const recounted = countAndCheckTrace({ ...input, ballots });
					// As JSON, which a trace is published as, since Vitest's strict equality takes an option
					// named `constructor`, whose value can be an object, for an object's type.
					expect(recounted).toEqual(counted);
					expect(JSON.stringify(recounted)).toBe(JSON.stringify(counted));
				}),
			);
		},
	);
});

describe('tie-breaks', () => {
	const specs = path.resolve(import.meta.dirname, '../../../docs/methods/specs');

	// The tie-break points that a spec version's <n>.json declares (docs/methods/README.md,
	// "A spec version"), by its key.
	function declaredPoints(key: string): string[] {
		const file = path.join(specs, `${key}.json`);
		const { tieBreakPoints } = JSON.parse(readText(file)) as {
			readonly tieBreakPoints: readonly { readonly id: string }[];
		};
		return tieBreakPoints.map(({ id }) => id);
	}

	// Each spec version's worked examples say which ties reach which point, and what breaks them.
	it.each(pollsBySpecVersion)(
		'are made only at the tie-break points its <n>.json declares, under %s',
		(key, generator) => {
			const declared = declaredPoints(key);
			fc.assert(
				fc.property(generator, (input) => {
					const { events } = countAndCheckTrace(input).trace;
					const reached = events.flatMap((event) =>
						event.type === 'TieBroken' ? [event.tieBreakPoint] : [],
					);
					expect(declared).toEqual(expect.arrayContaining(reached));
				}),
			);
		},
	);
});

describe('grouping identical ballots', () => {
	// Counts a poll under its spec version, as the engine does, then with each ballot in a group of its
	// own, which must give the same events, written the same way, and elect the same options. Ballots
	// that mean the same are often written differently, as an Approval ballot's order or a group ranked
	// equally can be, so it also checks that which of them stands for its group makes no difference.
	it.each(pollsBySpecVersion)(
		'never changes a count under %s, whatever its parameters',
		(_, generator) => {
			fc.assert(
				fc.property(generator, (input) => {
					const counted = countGrouped(input, groupedBallots(input, input.ballots));
					const alone = input.ballots.flatMap((ballot) =>
						groupedBallots(input, [ballot]),
					);
					expect(alone).toHaveLength(input.ballots.length);
					// Each ballot is checked, but joining the groups loses the type that says so.
					const countedAlone = countGrouped(input, alone as unknown as Groups);
					// As JSON, as the ballot order's property compares counts.
					expect(countedAlone).toEqual(counted);
					expect(JSON.stringify(countedAlone)).toBe(JSON.stringify(counted));
				}),
			);
		},
	);
});

// A poll's ballots as a spec version's count takes them.
type Groups = ValidCountInput<Rules>['ballots'];

// Some of a poll's ballots, checked and grouped as `count` checks and groups them all.
function groupedBallots({ rules, options }: CountInput, ballots: CountInput['ballots']): Groups {
	const { parameters } = rules;
	return validBallots({ counted: specVersionOf(rules), parameters, options, ballots });
}

// Counts a poll under its spec version, from its ballots in groups.
function countGrouped({ rules, options, lotOrder }: CountInput, ballots: Groups): MethodCount {
	const countUnder = specVersionOf(rules).count({ rules, options, ballots });
	return countUnder(lotOrder);
}
