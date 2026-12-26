// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import { InvalidInputError } from './invalid-input.ts';

/**
Checks a poll's options. They're what its count elects from, and what a ballot may name, so each
must be an identifier, once. It refuses the first option that makes a mistake.
@param options - The poll's options.
@throws An {@link InvalidInputError} when there are none, at `/options`, or when one repeats another or has an identifier that's empty or isn't a string, at its place, such as `/options/2`.
@example
```ts
checkOptions(['alice', 'bob']);
```
@since 0.3.0
*/
export function checkOptions(options: readonly OptionIdentifier[]): void {
	if (options.length === 0) {
		throw new InvalidInputError({
			path: '/options',
			message: 'A poll needs at least one option.',
		});
	}
	const seen = new Set<unknown>();
	for (const [index, option] of options.entries()) {
		const path = `/options/${String(index)}`;
		if (!isIdentifier(option)) {
			throw new InvalidInputError({
				path,
				message: "An option's identifier is a string that isn't empty.",
			});
		}
		if (seen.has(option)) {
			throw new InvalidInputError({
				path,
				message: "A poll's options must each be different.",
			});
		}
		seen.add(option);
	}
}

/**
Checks a lot order. It breaks a count's ties, so it must hold each of the poll's options once.
@param options - The poll's options, each once.
@param lotOrder - What should be every one of them, once, in the order that breaks ties.
@param at - Where the lot order is in the input, as a JSON Pointer.
@throws An {@link InvalidInputError} when an entry isn't one of the options, or repeats one, at the entry, or when an option is left out, at the whole lot order.
@example
```ts
checkLotOrder(['alice', 'bob'], ['bob', 'alice'], '/lotOrder');
```
@since 0.3.0
*/
export function checkLotOrder(
	options: readonly OptionIdentifier[],
	lotOrder: readonly OptionIdentifier[],
	at: string,
): void {
	const message = "The lot order must hold each of the poll's options once.";
	const unplaced = new Set<unknown>(options);
	for (const [index, option] of lotOrder.entries()) {
		if (!unplaced.delete(option)) {
			throw new InvalidInputError({ path: `${at}/${String(index)}`, message });
		}
	}
	if (unplaced.size > 0) {
		throw new InvalidInputError({ path: at, message });
	}
}

// Whether a value is an option's identifier, as a trace writes one: a string that isn't empty. A
// caller in JavaScript, or with JSON, could pass anything.
function isIdentifier(value: unknown): boolean {
	return typeof value === 'string' && value !== '';
}
