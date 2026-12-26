// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// For specs alone, never the app: what the specs of the sandbox's routes share, which is the polls they count, the requests that hold values of any kind, and a logger's stream that keeps what it's given.

import { Writable } from 'node:stream';

import { countedSpecVersions, type CountedSpecVersion } from '@polledanswer/engine';
import fc from 'fast-check';

import type { AddressLimits } from './address-budgets.ts';
import { requestLimits, sandboxLimits } from './limits.ts';

/**
The options of every poll here.
@since 0.2.0
*/
export const options: readonly string[] = ['alice', 'bob', 'carol'];

/**
The lot order of every poll here, which isn't the order of its options.
@since 0.2.0
*/
export const lotOrder: readonly string[] = ['carol', 'bob', 'alice'];

/**
No limits on what an address may ask for, since every request a spec makes comes from the same one, and a property's spec makes hundreds.
@since 0.2.0
*/
export const noAddressLimits: AddressLimits = {
	requests: Infinity,
	counting: Infinity,
	answers: Infinity,
};

/**
Rules, as a request to the sandbox gives them.
@since 0.2.0
*/
export interface SandboxRules extends Omit<CountedSpecVersion, 'ballotType'> {
	/** The poll's parameters. */
	readonly parameters: object;
}

/**
A poll to count, apart from its options and lot order, which every poll here shares.
@since 0.2.0
*/
export interface SandboxPoll {
	/** The rules to count it under. */
	readonly rules: SandboxRules;
	/** Its ballots, each valid under them. */
	readonly ballots: readonly unknown[];
}

/**
A `marked` that lets a ballot mark any number of options.
@since 0.2.0
*/
export const anyNumber: Readonly<Record<'min' | 'max', number | 'all'>> = { min: 1, max: 'all' };

/**
Ballots that each rank every option, with none ranked equally, so that each is valid under every voting method that counts ranked ballots.
@since 0.2.0
*/
export const rankings: readonly (readonly string[])[] = [
	['alice', 'bob', 'carol'],
	['bob', 'carol', 'alice'],
	['carol', 'alice', 'bob'],
	['alice', 'carol', 'bob'],
	['bob', 'alice', 'carol'],
];

/**
A poll under each spec version the engine counts, by its voting method's identifier and its number, in the engine's order. One the engine starts counting doesn't type-check until it has a poll here.
@since 0.2.0
*/
export const polls: Readonly<
	Record<`${SandboxRules['method']}/${SandboxRules['specVersion']}`, SandboxPoll>
> = {
	'plurality/1': {
		rules: { method: 'plurality', specVersion: 1, parameters: {} },
		ballots: ['alice', 'bob', 'alice'],
	},
	'approval/1': {
		rules: { method: 'approval', specVersion: 1, parameters: { marked: anyNumber } },
		ballots: [['alice', 'bob'], ['bob'], ['carol']],
	},
	'score/1': {
		rules: {
			method: 'score',
			specVersion: 1,
			parameters: { marked: anyNumber, scale: { min: 0, max: 5 } },
		},
		ballots: [
			{ alice: 5, bob: 2 },
			{ bob: 4, carol: 5 },
		],
	},
	'instant-runoff/1': {
		rules: { method: 'instant-runoff', specVersion: 1, parameters: { marked: anyNumber } },
		ballots: [['alice', 'bob'], ['bob', 'carol'], ['carol'], ['alice'], ['bob']],
	},
	'borda/1': {
		rules: {
			method: 'borda',
			specVersion: 1,
			parameters: { marked: { min: 'all', max: 'all' }, equalRankings: false },
		},
		ballots: rankings,
	},
	'schulze/1': {
		rules: {
			method: 'schulze',
			specVersion: 1,
			parameters: { marked: anyNumber, equalRankings: true },
		},
		ballots: [...rankings, [['alice', 'bob'], 'carol']],
	},
	'ranked-pairs/1': {
		rules: {
			method: 'ranked-pairs',
			specVersion: 1,
			parameters: { marked: anyNumber, equalRankings: true },
		},
		ballots: [...rankings, ['carol']],
	},
	'copeland/1': {
		rules: {
			method: 'copeland',
			specVersion: 1,
			parameters: { marked: anyNumber, equalRankings: false },
		},
		ballots: rankings,
	},
	'au-stv-senate/1': {
		rules: {
			method: 'au-stv-senate',
			specVersion: 1,
			parameters: { marked: anyNumber, seats: 2 },
		},
		ballots: [...rankings, ['carol', 'bob']],
	},
};

/**
Names for a poll's options, each different and as short as it can be, for a poll of a given size.
@param size - How many options the poll has.
@returns The names: each place in the list, counting from 0, in base 36.
@example
```ts
named(3); // ['0', '1', '2']
```
@since 0.2.0
*/
export function named(size: number): string[] {
	return Array.from({ length: size }, (_, index) => index.toString(36));
}

/**
The largest request that `POST /v1/compare` takes, under the voting method that counts it the slowest, for what must hold while it's counted: as many sets of rules and options as there may be, and a body filled with ballots that each rank every option, no two in the same order.
@returns The request's body, as JSON.
@example
```ts
const { length } = largestComparison(); // 524288
```
@since 0.2.0
*/
export function largestComparison(): string {
	const names = named(sandboxLimits.options);
	const { rules } = polls['schulze/1'];
	const ballots: string[][] = [];
	const body = {
		rules: Array.from({ length: sandboxLimits.rules }, () => rules),
		options: names,
		ballots,
		lotOrder: names,
	};
	const random = fc.sample(fc.shuffledSubarray(names, { minLength: names.length }), {
		numRuns: Math.floor(requestLimits.bodyLimit / JSON.stringify(names).length),
		seed: 519,
	});
	let { length } = JSON.stringify(body);
	for (const ballot of random) {
		length += JSON.stringify(ballot).length + 1;
		if (length > requestLimits.bodyLimit) {
			break;
		}
		ballots.push(ballot);
	}
	return JSON.stringify(body).padEnd(requestLimits.bodyLimit);
}

const anyValue = fc.jsonValue({ maxDepth: 3 });
const anyIdentifiers = fc.array(fc.oneof(fc.constantFrom(...options), fc.string()), {
	maxLength: 4,
});
const countedMethods = countedSpecVersions.map(({ method }) => method);
const anyMethod = fc.oneof(fc.constantFrom(...countedMethods), fc.string());
const anyCount = fc.record({ min: fc.oneof(fc.integer(), fc.constant('all')), max: fc.integer() });

/**
Rules in a request's shape, with values of any kind.
@since 0.2.0
*/
export const anyRules: fc.Arbitrary<unknown> = fc.record({
	method: anyMethod,
	specVersion: fc.oneof(fc.integer({ min: 0, max: 3 }), anyValue),
	parameters: fc.dictionary(
		fc.constantFrom('marked', 'equalRankings', 'scale', 'seats', 'grades'),
		fc.oneof(anyValue, anyCount),
	),
});

/**
Any JSON body, and bodies in the shape of a request to the sandbox with values of any kind, for the property that no body gets an internal error.
@param rules - What the request's `rules` hold.
@returns The bodies.
@example
```ts
import fc from 'fast-check';
const bodies = anyBody(anyRules);
const { length } = fc.sample(bodies, 5); // 5
```
@since 0.2.0
*/
export function anyBody(rules: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> {
	const ballot = fc.oneof(anyValue, anyIdentifiers, fc.dictionary(fc.string(), fc.integer()));
	return fc.oneof(
		anyValue,
		fc.record(
			{
				rules,
				options: anyIdentifiers,
				ballots: fc.array(ballot, { maxLength: 5 }),
				lotOrder: anyIdentifiers,
			},
			{ requiredKeys: ['rules', 'options', 'ballots'] },
		),
	);
}

/**
What {@link collecting} gives.
@since 0.2.0
*/
export interface CollectedLogs {
	/** The stream, for a logger to write to. */
	readonly stream: Writable;
	/** Everything written to it so far. */
	readonly text: () => string;
}

/**
Makes a logger's stream that keeps what it's given, so that a spec can check what's logged, and what isn't.
@returns The stream, and the text it has kept.
@example
```ts
const { stream, text } = collecting();
stream.write('request rejected');
text(); // 'request rejected'
```
@since 0.2.0
*/
export function collecting(): CollectedLogs {
	const logged: string[] = [];
	const stream = new Writable({
		write: (chunk: Buffer, _encoding, done) => {
			logged.push(chunk.toString());
			done();
		},
	});
	return { stream, text: () => logged.join('') };
}
