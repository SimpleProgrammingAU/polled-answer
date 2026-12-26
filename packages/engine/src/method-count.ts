// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, TraceEvent } from '@polledanswer/schemas/trace/1';

import type { BallotOf, CountInput, Rules } from './rules.ts';
import type { CountedBallots, ValidBallots } from './validity.ts';

/**
What a spec version's count works out, for `count` to declare as its result.
@since 0.1.0
*/
export interface MethodCount {
	/** The count's events, in the order it takes its steps, up to its result. */
	readonly events: readonly TraceEvent[];
	/** The options elected, one for each seat filled, in the order the spec version gives them. */
	readonly elected: readonly OptionIdentifier[];
}

/**
What a spec version's count takes before the lot order: the rest of what `count` takes, once it has
checked everything in it.
@typeParam R - The poll's rules, which say what its ballots are.
@since 0.3.0
*/
export interface ValidCountInput<R extends Rules> extends Omit<
	CountInput<R>,
	'ballots' | 'lotOrder'
> {
	/** The poll's ballots, each checked, in groups that each mean the same. */
	readonly ballots: ValidBallots<BallotOf<R>>;
}

/**
A poll's count under any lot order: given one, it gives what the count works out. It keeps nothing
from one lot order to the next, so the same lot order always gives the same count.
@since 0.3.0
*/
export type CountByLotOrder = (lotOrder: readonly OptionIdentifier[]) => MethodCount;

/**
A spec version that the engine counts, as its module gives it: the ballots it counts, which a count
checks first, and its count of them.
@typeParam R - The rules of a poll counted under it.
@since 0.1.0
*/
export interface SpecVersion<R extends Rules> extends CountedBallots {
	/**
	Counts a poll under the spec version, once its rules, options and ballots are checked, so it
	checks none of them again. It takes the lot order last, as a step of its own, so that whatever
	doesn't depend on it is worked out once, however many lot orders the poll is counted under. A
	method, not a property, so that each spec version's entry can stand in a table of them all,
	which hands it only polls under its own rules.
	@param input - The poll's rules and options, and its valid ballots.
	@returns The poll's count under any lot order that holds each of its options once: the count's events, up to its result, and the options it elects.
	*/
	count(input: ValidCountInput<R>): CountByLotOrder;
}
