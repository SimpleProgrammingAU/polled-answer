// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// The order that breaks a tie. A visitor's own ballots have one of their own, drawn once and kept while they change them, so that when a winner changes, it's because of the ballots and never because of another draw.

/** Picks a whole number from 0 to one less than the number given, each as likely as the others. */
export type RandomBelow = (count: number) => number;

const range = 2 ** 32;

/**
Picks a whole number at random, as a {@link RandomBelow}, from the browser's own source.
@param count - How many numbers there are to pick from, from 1.
@returns The number, from 0.
@example
```ts
randomBelow(1); // 0
```
*/
export function randomBelow(count: number): number {
	// The numbers past the last whole multiple of `count` would make the small ones likelier, so they're drawn again.
	const usable = range - (range % count);
	let drawn: number;
	do {
		[drawn = 0] = crypto.getRandomValues(new Uint32Array(1));
	} while (drawn >= usable);
	return drawn % count;
}

/**
Draws a lot order, or brings one up to date with the options there are now. Options that were in it keep their order, and each new one goes in at a random place, so every order is as likely as if it were drawn afresh.
@param options - The options, each by its identifier.
@param earlier - The lot order so far, which is empty before the first draw.
@param pick - Picks the places.
@returns Every option, in the order that breaks ties.
@example
```ts
lotOrderFor(['1', '3', '4'], ['3', '2', '1'], () => 0); // ['4', '3', '1']
```
*/
export function lotOrderFor(
	options: readonly string[],
	earlier: readonly string[],
	pick: RandomBelow = randomBelow,
): string[] {
	const lotOrder = earlier.filter((option) => options.includes(option));
	for (const option of options) {
		if (!lotOrder.includes(option)) {
			lotOrder.splice(pick(lotOrder.length + 1), 0, option);
		}
	}
	return lotOrder;
}
