// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TraceEvent } from '@polledanswer/schemas/trace/1';

import type { CountInput, Rules } from './rules.ts';
import type { BallotTypeId } from './validity.ts';

/** What a spec version's count works out, for `count` to declare as its result. */
export interface MethodCount {
	/** The count's events, in the order it takes its steps, up to its result. */
	readonly events: readonly TraceEvent[];
	/** The options elected, one for each seat filled, in the order the spec version gives them. */
	readonly elected: readonly OptionIdentifier[];
}

/**
A spec version that the engine counts, as its module gives it: the ballots it counts, which a count
checks first, and its count of them.
@typeParam R - The rules of a poll counted under it.
*/
export interface SpecVersion<R extends Rules> {
	/** The ballot type its voting method counts, as its catalogue entry, `method.json`, names it. */
	readonly ballotType: BallotTypeId;
	/** Each of the ballot type's parameters it fixes, at the value it fixes it, as its `<n>.json`'s `fixedParameters` gives them. */
	readonly fixedParameters: Readonly<Record<string, unknown>>;
	/**
	Counts a poll under the spec version, once its options, lot order and ballots are checked. A
	method, not a property, so that each spec version's entry can stand in a table of them all,
	which hands it only polls under its own rules.
	@param input - The poll's rules and options, its ballots, and its lot order.
	@returns The count's events, up to its result, and the options it elects.
	*/
	count(input: CountInput<R>): MethodCount;
}
