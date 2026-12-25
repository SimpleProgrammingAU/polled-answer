// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What a request may hold, what counting it may use, and what one address may ask for in a minute (docs/api-conventions.md, "Limits"; ADR 0018). The numbers are the same in every deployment, so none of them is a setting: the OpenAPI document, which is committed, gives what a request may hold, and what an address may ask for.

import type { AddressLimits } from './address-budgets.ts';
import type { PoolLimits } from './worker-pool.ts';

/**
The limits on every request, as Fastify's options name them.
@enum
@since 0.2.0
*/
export const requestLimits = {
	/** The most bytes a request's body holds: 512 KB. A larger one is a 413. */
	bodyLimit: 512 * 1024,
	/** How long a request has to arrive, in milliseconds, headers and body, before it's a 408. Fastify sets no limit of its own, which would let slow requests hold connections open where no proxy stands in front. */
	requestTimeout: 30_000,
	/** How long a connection may go with nothing sent or received, in milliseconds, before it's closed, so that nobody can make the API hold answers they never read. It's longer than a count should ever have to wait. */
	connectionTimeout: 120_000,
} as const;

/**
How deeply a request's body may nest arrays and objects. The sandbox's deepest, a `marked` in a comparison's rules, is 5 deep.
@since 0.2.0
*/
export const nestingLimit = 16;

/**
What Node does to keep {@link requestLimits}' time, as its HTTP server's options name it.
@enum
@since 0.2.0
*/
export const arrivalChecks = {
	/** How long a request's headers alone have, in milliseconds: no less than the whole request, and no more either, since Node gives a whole request the longer of the two. */
	headersTimeout: requestLimits.requestTimeout,
	/** How often Node looks for requests that have run out of time, in milliseconds, and so how late one can be. */
	connectionsCheckingInterval: 5000,
} as const;

/**
How long the API takes to stop, in milliseconds, at most: long enough for any count that's running. Connections still open by then are closed, since Node stops timing a request's arrival once its server is closing.
@since 0.2.0
*/
export const stopTime = 10_000;

/**
The most a request to the sandbox holds. Each bounds what a count costs, or how large its answer is, and from 1.0.0 lowering one breaks the API's clients.
@enum
@since 0.2.0
*/
export const sandboxLimits = {
	/** Options in a poll, and so entries in a ballot. The time a count takes and the size of its trace grow with the square of them, or faster. */
	options: 50,
	/** Characters in an option's identifier, each a Unicode code point. A trace, and an error's message, repeat the identifier. */
	identifierLength: 100,
	/** Ballots in a poll. */
	ballots: 10_000,
	/** Sets of rules in one comparison, each of which is a whole count. */
	rules: 10,
} as const;

/**
How many lot orders `POST /chances` counts under when there are too many to work the chances out exactly. Each takes a count of its own, but for the parts of it that no lot order changes, so a poll that takes longer to count gets fewer.
@enum
@since 0.3.0
*/
export const sampleSizes = {
	/** For a {@link smallPoll}. The chances come within about 3 in 100 of the exact ones, 19 times in 20. Of the polls that need it, one with 20 options and 30 ballots takes about 0.3 seconds, so an address's {@link addressLimits} cover about 30 of those a minute. */
	small: 1000,
	/** For any larger. The chances come within about 1 in 10 of the exact ones, 19 times in 20. */
	large: 100,
} as const;

/**
The most a poll holds for `POST /chances` to count it under the larger of {@link sampleSizes}.
@enum
@since 0.3.0
*/
export const smallPoll = {
	/** Options in the poll. */
	options: 20,
	/** Ballots in the poll. */
	ballots: 1000,
} as const;

/**
What the sandbox's counts may use. The largest request it accepts takes a few seconds, so only a busy server, or a mistake in the limits above, reaches the time or the memory.
@enum
@since 0.2.0
*/
export const countingLimits = {
	/** Workers, and so counts at once. Two leave the rest of a small server for everything else it runs. */
	workers: 2,
	/** Counts waiting for a worker: room for two classes of 30 to ask at the same moment. When it's full, the next is a 503, unless it's from an address with fewer waiting than another. */
	queue: 60,
	/** How long a count may run, in milliseconds, a whole comparison being one. */
	milliseconds: 10_000,
	/** How large a worker's heap may grow, in megabytes. */
	megabytes: 256,
} as const satisfies PoolLimits;

/**
What one address may use in a minute. They suit a class of 30 behind one address, each making 4 requests, none of them costly, while one caller who makes the largest requests gets about a twelfth of the workers' time. An address can overrun a little, since a count and its answer are charged once they're done, while others of its counts are running.
@enum
@since 0.2.0
*/
export const addressLimits = {
	/** Requests to any route but `/health`, one that doesn't exist included. */
	requests: 120,
	/** Time spent counting, in milliseconds. */
	counting: 10_000,
	/** Bytes of answers: 20 MB, which is about 3 megabits a second. A trace is quick to count, and slow to send. */
	answers: 20 * 1024 * 1024,
} as const satisfies AddressLimits;
