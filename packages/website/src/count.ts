// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Asks the API to count ballots, and reads its answer. What it sends has a number in place of each option's name, so a name that a visitor enters never leaves their browser.

import type { Ballot } from '@polledanswer/design-system/ballots.ts';

import type { paths } from '../api-types.ts';
import { apiAddress } from './api-address.ts';
import type { Countable } from './scenarios.ts';
import { messages } from './words.ts';

type Compare = paths['/v1/compare']['post'];

/** The body of a request to compare voting methods. */
export type CompareRequest = Compare['requestBody']['content']['application/json'];

/** The API's answer to one. */
export type CompareAnswer = Compare['responses'][200]['content']['application/json'];

/** What one voting method made of the ballots, as the design system's Comparison shows it. */
export interface Result {
	/** The voting method's name. */
	readonly name: string;
	/** The names of the options it elected. */
	readonly elected: readonly string[];
	/** What to say about a tie that the lot order broke, when it broke one. */
	readonly tie?: string;
	/** Where the voting method's rules are. */
	readonly href: string;
}

/** Why the ballots weren't counted: the API was too busy, twice; it couldn't be reached; or something went wrong in it. */
export type Failure = keyof typeof messages.failures;

/** What came of asking for a count. */
export type Counted =
	| {
			/** Each voting method's result, in the order it was asked for. */
			readonly results: readonly Result[];
	  }
	| {
			/** Why there are none. */
			readonly failure: Failure;
	  };

/** How to ask for a count. */
export interface AskOptions {
	/** Stops it, when nobody is waiting for it any more. */
	readonly signal: AbortSignal;
	/** Runs when the API is too busy, with how many seconds the page waits before it asks again. */
	readonly onWait: (seconds: number) => void;
}

/** How long the API has to answer, in milliseconds. A count of the most that the page sends takes it well under a second, but it may have a queue of them. */
const answerTime = 60_000;

/** How long to wait when the API doesn't say, in seconds. */
const usualWait = 5;

/** The most to add to a wait, in seconds, so that a class whose computers were all refused at once don't all ask again at once. */
const longestDelay = 5;

function numbered(ballot: Ballot, numberOf: (option: string) => string): Ballot {
	return typeof ballot === 'string'
		? numberOf(ballot)
		: ballot.map((rank) =>
				typeof rank === 'string' ? numberOf(rank) : rank.map((each) => numberOf(each)),
			);
}

/**
Writes what to send the API.
@param countable - The ballots, and what a count of them needs.
@returns The request's body, with each option as its place in the poll's order, from 1.
@example
```ts
const { options, ballots } = compareRequest({ options: ['Zoo', 'Museum'], lotOrder: ['Museum', 'Zoo'], ballots: [{ count: 2, ballot: ['Museum', 'Zoo'] }], methods: [] });
const sent = { options, ballots }; // { options: ['1', '2'], ballots: [['2', '1'], ['2', '1']] }
```
*/
export function compareRequest({ options, lotOrder, ballots, methods }: Countable): CompareRequest {
	const numberOf = (option: string): string => String(options.indexOf(option) + 1);
	return {
		rules: methods.map(({ rules }) => rules),
		options: options.map((option) => numberOf(option)),
		lotOrder: lotOrder.map((option) => numberOf(option)),
		ballots: ballots.flatMap(({ count, ballot }) =>
			Array.from({ length: count }, () => numbered(ballot, numberOf)),
		),
	};
}

/**
Reads the API's answer to {@link compareRequest}.
@param countable - What was counted.
@param answer - The counts, as the API gives them.
@returns Each voting method's result, with the options' names, or nothing when the API couldn't count the ballots with one of them.
@example
```ts
const counts = [{ method: 'plurality', specVersion: 1, result: { engineVersion: '0.1.0', elected: ['2'] }, lotOrderBrokeTie: false }];
const method = { name: 'Plurality', href: '#', rules: { method: 'plurality', specVersion: 1, parameters: {} } } as const;
const [{ elected } = {}] = resultsFrom({ options: ['Zoo', 'Museum'], methods: [method] }, { counts }) ?? []; // ['Museum']
```
*/
export function resultsFrom(
	{ options, methods }: Pick<Countable, 'options' | 'methods'>,
	{ counts }: Pick<CompareAnswer, 'counts'>,
): Result[] | undefined {
	const results = methods.flatMap(({ name, href }, index) => {
		const count = counts[index];
		if (count === undefined || 'error' in count) {
			return [];
		}
		const elected = count.result.elected.flatMap((number) =>
			options.slice(Number(number) - 1, Number(number)),
		);
		return [
			{ name, elected, href, ...(count.lotOrderBrokeTie && { tie: messages.tieBroken }) },
		];
	});
	return results.length === methods.length ? results : undefined;
}

function parsed(json: string): CompareAnswer | undefined {
	try {
		return JSON.parse(json) as CompareAnswer;
	} catch {
		return undefined;
	}
}

function read(countable: Countable, json: string): Counted {
	const answer = parsed(json);
	const results = answer === undefined ? undefined : resultsFrom(countable, answer);
	return results === undefined ? { failure: 'broken' } : { results };
}

async function wait(seconds: number): Promise<void> {
	await new Promise((resolve) => {
		setTimeout(resolve, seconds * 1000);
	});
}

// Asks once. A status of 429 or 503 says to ask again later, and how much later.
async function ask(
	countable: Countable,
	signal: AbortSignal,
): Promise<Counted | { readonly busyFor: number }> {
	let response: Response;
	try {
		response = await fetch(`${apiAddress(import.meta.env.VITE_API_ADDRESS)}/v1/compare`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(compareRequest(countable)),
			signal: AbortSignal.any([signal, AbortSignal.timeout(answerTime)]),
		});
	} catch {
		return { failure: 'unanswered' };
	}
	if (response.status === 429 || response.status === 503) {
		const seconds = Number(response.headers.get('retry-after') ?? NaN);
		return { busyFor: seconds >= 0 ? seconds : usualWait };
	}
	if (!response.ok) {
		return { failure: 'broken' };
	}
	try {
		return read(countable, await response.text());
	} catch {
		// It stopped arriving partway.
		return { failure: 'unanswered' };
	}
}

/**
Has the API count ballots. When it's too busy, this waits for as long as it says and a little longer, and asks once more.
@param countable - The ballots, and what a count of them needs.
@param options - How to ask.
@returns The results, or why there are none.
@example
```ts
const nothing = { options: [], lotOrder: [], ballots: [], methods: [] };
const counted = await countBallots(nothing, { signal: AbortSignal.abort(), onWait: console.warn }); // { failure: 'unanswered' }
```
*/
export async function countBallots(
	countable: Countable,
	{ signal, onWait }: AskOptions,
): Promise<Counted> {
	const first = await ask(countable, signal);
	if (!('busyFor' in first)) {
		return first;
	}
	const seconds = Math.ceil(first.busyFor + Math.random() * longestDelay);
	onWait(seconds);
	await wait(seconds);
	const second = await ask(countable, signal);
	return 'busyFor' in second ? { failure: 'busy' } : second;
}
