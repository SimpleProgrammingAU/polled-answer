// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Each option's chance, under each spec version the engine counts, against a count under every lot order.

import type { ByOption, FractionString, OptionIdentifier } from '@polledanswer/schemas/trace/1';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { chancesOf, count, type CountInput } from '../src/count.ts';
import { fraction, writtenFraction } from '../src/fraction.ts';
import { pollsBySpecVersion } from './lib/polls.ts';

describe('chances', () => {
	// The more options a poll has, the more lot orders each of its runs counts under: 24 for four.
	const mostOptions = 4;

	it.each(pollsBySpecVersion)(
		'are the share of lot orders that elect each option under %s: every one, or the sample',
		(_, generator) => {
			const sampled = generator
				.filter(({ options }) => options.length <= mostOptions)
				.chain((input) => {
					const every = ordersOf(input.options);
					return fc
						.integer({ min: 1, max: every.length })
						.map((size) => ({ input, every, sample: every.slice(0, size) }));
				});
			fc.assert(
				fc.property(sampled, ({ input, every, sample }) => {
					const { chances, exact, lotOrders } = chancesOf({ ...input, sample });
					expect(chances).toEqual(sharesOf(input, exact ? every : sample));
					expect(lotOrders).toBe(exact ? undefined : sample.length);
					// With a sample as large as the number of lot orders, it's always exact.
					expect(exact || sample.length < every.length).toBe(true);
				}),
			);
		},
	);
});

// The share of some lot orders under which a count elects each of a poll's options.
function sharesOf(
	input: CountInput,
	lotOrders: readonly (readonly OptionIdentifier[])[],
): ByOption<FractionString> {
	const elected = lotOrders.map((lotOrder) => count({ ...input, lotOrder }).result.elected);
	return Object.fromEntries(
		input.options.map((option): [OptionIdentifier, FractionString] => {
			const electing = elected.filter((options) => options.includes(option)).length;
			return [option, writtenFraction(fraction(electing, lotOrders.length))];
		}),
	);
}

// Every order of some options.
function ordersOf(options: readonly OptionIdentifier[]): OptionIdentifier[][] {
	return options.length === 0
		? [[]]
		: options.flatMap((option, index) =>
				ordersOf(options.toSpliced(index, 1)).map((order) => [option, ...order]),
			);
}
