// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Ballots as a page shows them: grouped, counted and put in words.

/** What a ballot marks: one option, or options in order from its first choice. Options that share a rank are in a list of their own. */
export type Ballot = string | readonly (string | readonly string[])[];

/** Ballots that are exactly alike. */
export interface BallotGroup {
	/** How many there are. */
	readonly count: number;
	/** What each of them marks. */
	readonly ballot: Ballot;
}

const numbers = new Intl.NumberFormat('en-AU');
const lists = new Intl.ListFormat('en-AU');
const places = new Intl.PluralRules('en-AU', { type: 'ordinal' });
const endings: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = {
	one: 'st',
	two: 'nd',
	few: 'rd',
};

/**
Reads a ballot's ranks.
@param ballot - What it marks.
@returns The options in each rank, from its first choice.
@example
```ts
ranksOf([['Wombat', 'Galah'], 'Echidna']); // [['Wombat', 'Galah'], ['Echidna']]
```
*/
export function ranksOf(ballot: Ballot): (readonly string[])[] {
	const ranks = typeof ballot === 'string' ? [ballot] : ballot;
	return ranks.map((rank) => (typeof rank === 'string' ? [rank] : rank));
}

/**
Writes a number of ballots.
@param count - How many there are.
@returns The number, with its word.
@example
```ts
countInWords(10_000); // '10,000 ballots'
```
*/
export function countInWords(count: number): string {
	return `${numbers.format(count)} ${count === 1 ? 'ballot' : 'ballots'}`;
}

/**
Writes a group's share of the ballots.
@param count - How many are in it.
@param total - How many there are altogether.
@returns Both numbers, with their word.
@example
```ts
shareInWords(18, 55); // '18 of 55 ballots'
```
*/
export function shareInWords(count: number, total: number): string {
	return `${numbers.format(count)} of ${countInWords(total)}`;
}

/**
Writes a place in an order.
@param place - Which one it is, from 1.
@returns The number, with its ending.
@example
```ts
placeInWords(2); // '2nd'
```
*/
export function placeInWords(place: number): string {
	return `${String(place)}${endings[places.select(place)] ?? 'th'}`;
}

/**
Writes the options that share a rank.
@param options - The names of the options.
@returns Their names, with "and" before the last.
@example
```ts
rankInWords(['Wombat', 'Galah']); // 'Wombat and Galah'
```
*/
export function rankInWords(options: readonly string[]): string {
	return lists.format(options);
}

/**
Writes a ballot as a sentence.
@param ballot - What it marks.
@returns Its options in order, from its first choice.
@example
```ts
ballotInWords([['Wombat', 'Galah'], 'Echidna']); // 'Wombat and Galah, then Echidna'
```
*/
export function ballotInWords(ballot: Ballot): string {
	return ranksOf(ballot)
		.map((rank) => rankInWords(rank))
		.join(', then ');
}

/**
Adds up the ballots in some groups.
@param groups - Each with how many are in it.
@returns How many ballots there are.
@example
```ts
ballotsIn([{ count: 2, ballot: 'Zoo' }, { count: 1, ballot: 'Museum' }]); // 3
```
*/
export function ballotsIn(groups: readonly Pick<BallotGroup, 'count'>[]): number {
	return groups.reduce((total, { count }) => total + count, 0);
}
