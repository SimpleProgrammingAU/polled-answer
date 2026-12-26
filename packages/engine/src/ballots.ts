// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import { add, integer, type Integer } from './integer.ts';

/**
A single-choice ballot: the identifier of the one option it marks (docs/methods/ballot-types/1.md, "Single choice").
@since 0.1.0
*/
export type SingleChoiceBallot = OptionIdentifier;

/**
A multi-choice ballot: the options it selects, in an order that means nothing (docs/methods/ballot-types/1.md, "Multi-choice").
@since 0.1.0
*/
export type MultiChoiceBallot = readonly OptionIdentifier[];

/**
A scored ballot: each option it scores, by its identifier, with its score, a safe integer on the
poll's scale. An option it leaves out is unscored (docs/methods/ballot-types/1.md, "Scored"). An
identifier can be any string that isn't empty, such as `__proto__`, so build one with
`Object.fromEntries` or `JSON.parse`, never as an object literal, where `__proto__` sets the
object's prototype instead of scoring an option.
@since 0.1.0
*/
export type ScoredBallot = Readonly<Record<OptionIdentifier, number>>;

/**
A ranked ballot: the options it ranks, most preferred first. Each entry is an option's identifier
or, when the poll allows equal rankings, a group of two or more options ranked equally, in an order
that means nothing (docs/methods/ballot-types/1.md, "Ranked").
@since 0.1.0
*/
export type RankedBallot = readonly (OptionIdentifier | readonly OptionIdentifier[])[];

/**
A graded ballot: each option it grades, by its identifier, with its grade, one of the poll's grade
labels (docs/methods/ballot-types/1.md, "Graded"). Build one as a {@link ScoredBallot} is built,
never as an object literal, so that an option named `__proto__` is graded.
@since 0.1.0
*/
export type GradedBallot = Readonly<Record<OptionIdentifier, string>>;

/**
Ballots that mean the same, which a count handles once: one of them, and how many there are.
@typeParam Ballot - The ballot type's shape.
@typeParam N - What their number is: an `Integer`, as {@link groupBallots} counts them, or any `bigint`.
@since 0.1.0
*/
export interface IdenticalBallots<Ballot, N extends bigint = Integer> {
	/** One of the ballots, which stands for them all. */
	readonly ballot: Ballot;
	/** How many of the poll's ballots mean the same as it: at least 1. */
	readonly size: N;
}

/**
Groups the ballots that mean the same, so that a count handles each group once
(docs/roadmap.md, "Phase 3: Tally engine"). Two ballots are in one group when `keyOf` gives them the same key. The groups come in
the order in which each first appears, which a count must not depend on.
@typeParam Ballot - The ballot type's shape.
@param ballots - A poll's ballots, all of one ballot type.
@param keyOf - What a ballot means, as a string that two ballots share exactly when they mean the
same, such as {@link multiChoiceKey}.
@returns Each group of ballots that mean the same, once.
@example
```ts
groupBallots([['bob', 'alice'], ['carol'], ['alice', 'bob']], multiChoiceKey); // [{ ballot: ['bob', 'alice'], size: 2n }, { ballot: ['carol'], size: 1n }]
```
@since 0.1.0
*/
export function groupBallots<Ballot>(
	ballots: readonly Ballot[],
	keyOf: (ballot: Ballot) => string,
): IdenticalBallots<Ballot>[] {
	const one = integer(1);
	const groups = new Map<string, IdenticalBallots<Ballot>>();
	for (const ballot of ballots) {
		const key = keyOf(ballot);
		const group = groups.get(key);
		if (group === undefined) {
			groups.set(key, { ballot, size: one });
		} else {
			groups.set(key, { ballot: group.ballot, size: add(group.size, one) });
		}
	}
	return [...groups.values()];
}

/**
What a single-choice ballot means, as {@link groupBallots} groups by: the option it marks.
@param ballot - A single-choice ballot.
@returns Its key.
@example
```ts
singleChoiceKey('carol'); // 'carol'
```
@since 0.1.0
*/
export function singleChoiceKey(ballot: SingleChoiceBallot): string {
	return ballot;
}

/**
What a multi-choice ballot means, as {@link groupBallots} groups by: the options it selects, in an
order of their own, so that the order the ballot lists them in makes no difference.
@param ballot - A multi-choice ballot.
@returns Its key.
@example
```ts
const isSame = multiChoiceKey(['bob', 'alice']) === multiChoiceKey(['alice', 'bob']); // true
```
@since 0.1.0
*/
export function multiChoiceKey(ballot: MultiChoiceBallot): string {
	return JSON.stringify(ballot.toSorted(byCodeUnits));
}

/**
What a scored ballot means, as {@link groupBallots} groups by: the options it scores, each with its
score, in an order of their own, so that the order of the ballot's members makes no difference.
@param ballot - A scored ballot.
@returns Its key.
@example
```ts
const isSame = scoredKey({ bob: 0, alice: 5 }) === scoredKey({ alice: 5, bob: 0 }); // true
```
@since 0.1.0
*/
export function scoredKey(ballot: ScoredBallot): string {
	return membersKey(ballot);
}

/**
What a graded ballot means, as {@link groupBallots} groups by: the options it grades, each with its
grade, in an order of their own, so that the order of the ballot's members makes no difference.
@param ballot - A graded ballot.
@returns Its key.
@example
```ts
const isSame = gradedKey({ bob: 'Poor', alice: 'Good' }) === gradedKey({ alice: 'Good', bob: 'Poor' }); // true
```
@since 0.3.0
*/
export function gradedKey(ballot: GradedBallot): string {
	return membersKey(ballot);
}

/**
What a ranked ballot means, as {@link groupBallots} groups by: the options it ranks, in its order,
with the options of each group it ranks equally in an order of their own, so that the order a group
lists them in makes no difference.
@param ballot - A ranked ballot.
@returns Its key.
@example
```ts
const isSame = rankedKey([['bob', 'alice'], 'carol']) === rankedKey([['alice', 'bob'], 'carol']); // true
```
@since 0.1.0
*/
export function rankedKey(ballot: RankedBallot): string {
	return JSON.stringify(
		ballot.map((entry) => (typeof entry === 'string' ? entry : entry.toSorted(byCodeUnits))),
	);
}

// An object's members, each name with its value, in an order of their own.
function membersKey(ballot: ScoredBallot | GradedBallot): string {
	return JSON.stringify(Object.entries(ballot).toSorted(([a], [b]) => byCodeUnits(a, b)));
}

// Orders two identifiers by their UTF-16 code units. Any fixed order would do for a key, and this one
// needs no locale. Equal identifiers, which only an invalid ballot holds, compare as equal, so the
// key is the same on every JavaScript engine.
function byCodeUnits(a: string, b: string): number {
	if (a === b) {
		return 0;
	}
	return a < b ? -1 : 1;
}
