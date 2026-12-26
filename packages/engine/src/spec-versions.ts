// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { InvalidInputError } from './invalid-input.ts';
import type { CountByLotOrder, SpecVersion } from './method-count.ts';
import { approval1 } from './methods/approval/1.ts';
import { australianSenateStv1 } from './methods/au-stv-senate/1.ts';
import { borda1 } from './methods/borda/1.ts';
import { copeland1 } from './methods/copeland/1.ts';
import { instantRunoff1 } from './methods/instant-runoff/1.ts';
import { plurality1 } from './methods/plurality/1.ts';
import { rankedPairs1 } from './methods/ranked-pairs/1.ts';
import { schulze1 } from './methods/schulze/1.ts';
import { score1 } from './methods/score/1.ts';
import type { CountInput, Rules } from './rules.ts';
import { validBallots, type BallotTypeId } from './validity.ts';

/**
Each spec version that the engine counts, keyed by its voting method's identifier and its number,
as its module's path under `methods` names it, such as `plurality/1`. The type pairs each key with
the entry for those rules, so an entry can't stand under another spec version's key.
@since 0.1.0
*/
export type SpecVersions = {
	readonly [R in Rules as `${R['method']}/${R['specVersion']}`]: SpecVersion<R>;
};

/**
Each spec version that the engine counts, which both a count and a check of a ballot look up.
@since 0.1.0
*/
export const specVersions: SpecVersions = {
	'plurality/1': plurality1,
	'approval/1': approval1,
	'score/1': score1,
	'instant-runoff/1': instantRunoff1,
	'borda/1': borda1,
	'schulze/1': schulze1,
	'ranked-pairs/1': rankedPairs1,
	'copeland/1': copeland1,
	'au-stv-senate/1': australianSenateStv1,
};

/**
A spec version that the engine counts, named as a poll's rules name it, and what its ballots are.
@since 0.2.0
*/
export interface CountedSpecVersion {
	/** Its voting method's identifier, such as `plurality`. */
	readonly method: Rules['method'];
	/** Its number, from 1. */
	readonly specVersion: Rules['specVersion'];
	/** The ballot type its voting method counts, which is the same for each of the voting method's spec versions. */
	readonly ballotType: BallotTypeId;
}

/**
Each spec version that the engine counts, named as a poll's rules name it, with the ballot type it
counts, such as `{ method: 'plurality', specVersion: 1, ballotType: 'single-choice' }`, in the order
of the table that counts look up. It's made from that table, so it names every spec version a count
counts, and no other. Two voting methods can count the same ballots only when their ballot types are
the same, which the ballots can't show: `['alice', 'bob']` is a multi-choice ballot and a ranked one,
and means something different as each.
@since 0.2.0
*/
export const countedSpecVersions: readonly CountedSpecVersion[] = Object.freeze(
	Object.entries(specVersions).map(([key, { ballotType }]) => {
		// Each key is the voting method's identifier and the spec version's number, as SpecVersions' type makes it.
		const [method = '', number = ''] = key.split('/', 2);
		return Object.freeze({
			method: method as Rules['method'],
			specVersion: Number(number) as Rules['specVersion'],
			ballotType,
		});
	}),
);

// The same, as a Map, so that a voting method named `__proto__` or `toString` finds nothing.
const byKey = new Map<string, SpecVersion<Rules>>(Object.entries(specVersions));

// The voting methods that the engine counts some spec version of.
const methods = new Set<string>(countedSpecVersions.map(({ method }) => method));

/**
Finds the spec version that a poll's rules name, among those the engine counts.
@param rules - What the poll is counted under: its voting method, spec version and parameters.
@returns Its entry: the ballot type its voting method counts, the parameters it fixes, and its count.
@throws An {@link InvalidInputError} when the engine counts no such spec version, including when the spec version is given as a string, such as `'1'`, or when the voting method isn't named by a string or the spec version by a number. Its path is `/rules/method` when the voting method isn't a string or the engine counts no spec version of it, whatever the spec version, and `/rules/specVersion` otherwise.
@example
```ts
const { ballotType } = specVersionOf({ method: 'approval', specVersion: 1, parameters: { marked: { min: 1, max: 'all' } } }); // 'multi-choice'
```
@since 0.1.0
*/
export function specVersionOf(rules: Rules): SpecVersion<Rules> {
	const { method, specVersion } = rules;
	// A caller in JavaScript, or with JSON, could pass anything, and not every value can be written.
	const message =
		"A poll's rules name their voting method with a string, and their spec version with a number.";
	if (typeof method !== 'string') {
		throw new InvalidInputError({ path: '/rules/method', message });
	}
	// The voting method first, so that a mistake in both is refused where the voting method is.
	if (!methods.has(method)) {
		throw new InvalidInputError({
			path: '/rules/method',
			message: `The engine counts no spec version of ${method}.`,
		});
	}
	if (typeof specVersion !== 'number' && typeof specVersion !== 'string') {
		throw new InvalidInputError({ path: '/rules/specVersion', message });
	}
	// JSON, so that a spec version given as a string, such as `'1'`, names none.
	const found = byKey.get(`${method}/${JSON.stringify(specVersion)}`);
	if (found === undefined) {
		throw new InvalidInputError({
			path: '/rules/specVersion',
			message: `The engine counts no spec version ${JSON.stringify(specVersion)} of ${method}.`,
		});
	}
	return found;
}

/**
Checks a poll's rules and its ballots, and gives its count under any lot order.
@typeParam R - The poll's rules, which say what its ballots are.
@param input - The poll's rules, its options, which have been checked, and its ballots.
@returns The poll's count under any lot order that holds each of its options once.
@throws An {@link InvalidInputError} when {@link specVersionOf} finds no such spec version, or for what `validBallots` in validity.ts refuses, such as an `InvalidBallotError` for an invalid ballot.
@example
```ts
const countUnder = countOf({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob'], ballots: ['alice', 'bob'] });
const { elected } = countUnder(['bob', 'alice']); // ['bob']
```
@since 0.3.0
*/
export function countOf<R extends Rules>({
	rules,
	options,
	ballots,
}: Omit<CountInput<R>, 'lotOrder'>): CountByLotOrder {
	const counted = specVersionOf(rules);
	const { parameters } = rules;
	return counted.count({
		rules,
		options,
		ballots: validBallots({ counted, parameters, options, ballots }),
	});
}
