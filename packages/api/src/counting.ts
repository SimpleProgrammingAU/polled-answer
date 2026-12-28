// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the sandbox's workers do: count one request's ballots, and say why when they can't be counted. Everything here takes and gives plain data, since that's all that crosses between threads whole: an ApiError wouldn't. It imports only the engine, types, and the two small modules that a sample of lot orders needs, so that a worker starts quickly.

import {
	chancesOf,
	count,
	InvalidBallotError,
	InvalidInputError,
	type Chances,
	type ChancesInput,
	type Count,
	type CountInput,
} from '@polledanswer/engine';
import type { Result, Trace } from '@polledanswer/schemas/trace/1';

import type { ErrorDetail } from './errors.ts';
import { sampleSizes, smallPoll } from './limits.ts';
import { sampleLotOrders } from './lot-order.ts';
import type { Rules } from './sandbox.ts';

/**
Why a count was refused, as an `invalid_request` gives it.
@since 0.2.0
*/
export interface Refusal {
	/** What was wrong, for a person to read. It quotes nothing from the request, since it's logged. */
	readonly message: string;
	/** Where the request is wrong, each a path into its body. */
	readonly details: readonly ErrorDetail[];
}

/**
An attempt at a count: what it gives, or why it was refused.
@typeParam Value - What it gives when nothing refuses it.
@since 0.2.0
*/
export type Attempt<Value> =
	| {
			/** What was counted. */
			readonly value: Value;
	  }
	| {
			/** Why it was refused. */
			readonly refusal: Refusal;
	  };

/**
What every count of one request shares: all of the engine's input but the rules.
@since 0.2.0
*/
export interface SharedInput {
	/** The options to elect from. */
	readonly options: readonly string[];
	/** The ballots to count, which the request's schema checks only for their shape. */
	readonly ballots: readonly unknown[];
	/** The lot order that breaks ties. */
	readonly lotOrder: readonly string[];
}

/**
What `POST /tally` counts.
@since 0.2.0
*/
export interface OneCount extends SharedInput {
	/** The rules to count under. */
	readonly rules: Rules;
}

/**
What `POST /chances` counts, under as many lot orders as it takes.
@since 0.3.0
*/
export type ChancesCount = Omit<OneCount, 'lotOrder'>;

/**
What `POST /compare` counts.
@since 0.2.0
*/
export interface EachCount extends SharedInput {
	/** The rules to count under, one count for each. */
	readonly rules: readonly Rules[];
}

/**
What one count of several gives.
@since Unreleased
*/
export interface CountedUnder {
	/** The options it elects, and the engine version that counted it. */
	readonly result: Result;
	/** Whether the lot order broke a tie that the rules left, wherever in the count that was. The result may be the same under another lot order. */
	readonly lotOrderBrokeTie: boolean;
}

/**
One count of several, under one of the request's sets of rules.
@since 0.2.0
*/
export interface CountUnder {
	/** The voting method counted under. */
	readonly method: string;
	/** Its spec version. */
	readonly specVersion: number;
	/** What the count gives, or why a ballot is invalid under the rules. */
	readonly attempt: Attempt<CountedUnder>;
}

// Where the engine's input holds the rules.
const engineRules = '/rules';

/**
Turns the engine's refusal of a count into one that says where in the request the mistake is: each rule an invalid ballot breaks, or the one mistake in anything else. Any other error is the engine's own, which only a bug throws, and is thrown again.
@param error - Whatever the engine threw as it counted.
@param rulesAt - Where the request's body holds the rules it was counted under, such as `/rules/1` in a list of them. By default, where the engine's input does.
@returns Why the count was refused, as an `invalid_request` gives it.
@throws An {@link Error} of any other kind, which is `error` itself, thrown again.
@example
```ts
import { InvalidInputError } from '@polledanswer/engine';
const refused = new InvalidInputError({ path: '/rules/specVersion', message: 'The engine counts no spec version 2 of borda.' });
const { details } = refusalOf(refused, '/rules/1'); // [{ path: '/body/rules/1/specVersion', message: 'The engine counts no spec version 2 of borda.' }]
```
@since 0.2.0
*/
export function refusalOf(error: unknown, rulesAt = engineRules): Refusal {
	if (error instanceof InvalidBallotError) {
		const details: ErrorDetail[] = [];
		for (const { path, message } of error.problems) {
			details.push({ path: `/body${error.path}${path}`, message });
		}
		return { message: 'A ballot is invalid.', details };
	}
	if (error instanceof InvalidInputError) {
		const path = error.path.startsWith(engineRules)
			? `${rulesAt}${error.path.slice(engineRules.length)}`
			: error.path;
		const details = [{ path: `/body${path}`, message: error.message }];
		return { message: "The request can't be counted.", details };
	}
	throw error;
}

/**
Counts the ballots under one set of rules.
@param input - The request's rules, options and ballots, with its lot order, or the one drawn for it. Its schema checks its shape, and the engine everything else, such as whether the spec version takes each parameter.
@returns The result and the trace that explains it, or why the engine refused the count.
@throws An {@link Error}, as the engine throws it, which only a bug in the engine does.
@example
```ts
const attempt = countOnce({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob'], ballots: ['bob'], lotOrder: ['alice', 'bob'] });
const elected = 'value' in attempt ? attempt.value.result.elected : []; // ['bob']
```
@since 0.2.0
*/
export function countOnce(input: OneCount): Attempt<Count> {
	try {
		return { value: count(input as CountInput) };
	} catch (error) {
		return { refusal: refusalOf(error) };
	}
}

/**
Whether the lot order broke a tie in a count.
@param trace - The count's trace.
@returns Whether it settled a place in any of the count's tie-breaks, apart from those that only choose an option to exclude, where the rules chose it. The lot order then puts the others in order for the trace, and nothing in the count depends on that.
*/
function hasLotOrderTieBreak({ events }: Trace): boolean {
	return events.some((event, index) => {
		if (event.type !== 'TieBroken') {
			return false;
		}
		const next = events[index + 1];
		const last = event.order.at(-1);
		const isChosenByRules =
			next?.type === 'OptionExcluded' &&
			next.option === last?.option &&
			last.settledBy === 'rules';
		return !isChosenByRules && event.order.some(({ settledBy }) => settledBy === 'lotOrder');
	});
}

/**
Counts the same ballots under each of several sets of rules.
@param input - The request's rules, options and ballots, with the lot order every count shares.
@returns Each count's result, and whether the lot order broke a tie in it, in the rules' order, or, when a ballot is invalid under its rules, why. A mistake in the rules, the options or the lot order refuses them all, whatever the ballots are.
@throws An {@link Error}, as the engine throws it, which only a bug in the engine does.
@example
```ts
const rules = { method: 'approval', specVersion: 1, parameters: { marked: { min: 1, max: 1 } } } as const;
const attempt = countEach({ rules: [rules, { ...rules, parameters: { marked: { min: 1, max: 'all' } } }], options: ['alice', 'bob'], ballots: [['alice', 'bob'], ['bob']], lotOrder: ['alice', 'bob'] });
const counted = 'value' in attempt ? attempt.value.map(({ attempt: each }) => 'value' in each) : []; // [false, true]
```
@since 0.2.0
*/
export function countEach({ rules, ...shared }: EachCount): Attempt<readonly CountUnder[]> {
	const counts: CountUnder[] = [];
	for (const [index, each] of rules.entries()) {
		const { method, specVersion } = each;
		try {
			const { result, trace } = count({ rules: each, ...shared } as CountInput);
			const value = { result, lotOrderBrokeTie: hasLotOrderTieBreak(trace) };
			counts.push({ method, specVersion, attempt: { value } });
		} catch (error) {
			const refusal = refusalOf(error, `/rules/${String(index)}`);
			if (!(error instanceof InvalidBallotError)) {
				return { refusal };
			}
			counts.push({ method, specVersion, attempt: { refusal } });
		}
	}
	return { value: counts };
}

/**
Works out each option's chance: the share of all possible lot orders under which a count of the ballots elects it.
@param input - The request's rules, options and ballots.
@returns Every option's chance, exact or from a sample of lot orders, or why the engine refused the count.
@throws An {@link Error}, as the engine throws it, which only a bug in the engine does.
@example
```ts
const attempt = countChances({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob', 'carol'], ballots: ['alice', 'bob'] });
const chances = 'value' in attempt ? attempt.value.chances : {}; // { alice: '1/2', bob: '1/2', carol: '0/1' }
```
@since 0.3.0
*/
export function countChances({ rules, options, ballots }: ChancesCount): Attempt<Chances> {
	const isSmall = options.length <= smallPoll.options && ballots.length <= smallPoll.ballots;
	const sample = sampleLotOrders(options, isSmall ? sampleSizes.small : sampleSizes.large);
	try {
		return { value: chancesOf({ rules, options, ballots, sample } as ChancesInput) };
	} catch (error) {
		return { refusal: refusalOf(error) };
	}
}

/**
What the sandbox's workers can do, by the name their pool asks for it with.
@since 0.2.0
*/
export const countingTasks = {
	/** What `POST /tally` asks for. */
	countOnce,
	/** What `POST /compare` asks for. */
	countEach,
	/**
	What `POST /chances` asks for.
	@since 0.3.0
	*/
	countChances,
} as const;
