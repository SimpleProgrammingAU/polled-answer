// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// How the sandbox's routes count: in a worker, so that the API goes on answering everyone else (docs/api-conventions.md, "Limits"). It turns what comes back, and whatever stopped the count, into what the route answers with or throws.

import type { FastifyReply } from 'fastify';

import type { AddressBudgets } from './address-budgets.ts';
import type { Attempt, countingTasks, Refusal } from './counting.ts';
import { ApiError } from './errors.ts';
import { PoolError, type PoolFailure, type WorkerPool } from './worker-pool.ts';

/**
The sandbox's tasks, as its workers do them.
@since 0.2.0
*/
export type CountingTasks = typeof countingTasks;

/**
What a task gives when nothing refuses it.
@typeParam Name - Which of the tasks.
@since 0.2.0
*/
export type ValueOf<Name extends keyof CountingTasks> =
	ReturnType<CountingTasks[Name]> extends Attempt<infer Value> ? Value : never;

/**
Counts for one of the sandbox's routes: given a task's name, what it takes, and the reply the route will answer with, it gives what was counted. It rejects with an {@link ApiError}: an `invalid_request` when the count is refused, or an `unavailable` when it isn't finished. A count whose reply's connection closes first is dropped, unless it's running. Its time is charged to the address that asked for it, and it's a `rate_limited` when that address has used up its budget by the time a worker is free.
@since 0.2.0
*/
export type Counter = <Name extends keyof CountingTasks>(
	name: Name,
	input: Parameters<CountingTasks[Name]>[0],
	reply: FastifyReply,
) => Promise<ValueOf<Name>>;

/**
What each of the sandbox's routes takes when it's registered.
@since 0.2.0
*/
export interface SandboxOptions {
	/** What counts for it. */
	readonly counter: Counter;
}

/**
The `invalid_request` that a refused count is answered with.
@param refusal - Why it was refused.
@returns The error, to throw, or to give in a comparison with `errorContentOf`.
@example
```ts
const { code } = refusedWith({ message: 'A ballot is invalid.', details: [] }); // 'invalid_request'
```
@since 0.2.0
*/
export function refusedWith({ message, details }: Refusal): ApiError {
	return new ApiError('invalid_request', message, { details });
}

// In how many seconds a client whose count wasn't finished should try again: long enough for a few of the slowest counts to end.
const retryAfter = 5;

// What the client is told of each way a count isn't finished, and whether it means that one of the API's limits is wrong, since every request they allow should finish well within a worker's.
const unfinished: Readonly<
	Record<PoolFailure, { readonly message: string; readonly isFault: boolean }>
> = {
	full: { message: 'The API is busy counting. Try again soon.', isFault: false },
	closing: { message: 'The API is stopping. Try again soon.', isFault: false },
	abandoned: { message: 'The connection closed before the count started.', isFault: false },
	time: { message: 'The count took too long, and was stopped.', isFault: true },
	memory: { message: 'The count needed too much memory, and was stopped.', isFault: true },
};

/**
Waits for a pool to finish a count.
@typeParam T - What the count gives.
@param counting - The count, as the pool runs it.
@returns What the count gives.
@throws An {@link ApiError}, an `unavailable`, when the pool doesn't finish it, or whatever else it fails with.
*/
async function finished<T>(counting: Promise<T>): Promise<T> {
	try {
		return await counting;
	} catch (error) {
		if (error instanceof PoolError) {
			const { message, isFault } = unfinished[error.reason];
			throw new ApiError('unavailable', message, { cause: error, retryAfter, isFault });
		}
		throw error;
	}
}

/**
Makes what counts for the sandbox's routes, from a pool of workers.
@param pool - The workers to count in, which whoever made them closes.
@param budgets - What each address may use, which the time spent counting is charged to.
@returns What each of the sandbox's routes takes to count with.
@example
```ts
const admitCount = () => refusedWith({ message: 'Not now.', details: [] });
const counter = counterWith({ run: () => Promise.reject(new Error('Nothing counts here.')) }, { addressOf: () => '192.0.2.1', admitCount, charge: () => 0 });
```
@since 0.2.0
*/
export function counterWith(
	pool: Pick<WorkerPool<CountingTasks>, 'run'>,
	budgets: Pick<AddressBudgets, 'addressOf' | 'admitCount' | 'charge'>,
): Counter {
	return async (name, input, reply) => {
		// The response's connection, since a request counts as closed once its body is read.
		const abandoning = new AbortController();
		reply.raw.once('close', () => {
			abandoning.abort();
		});
		const { request } = reply;
		const counting = pool.run(name, input, {
			owner: budgets.addressOf(request),
			signal: abandoning.signal,
			onStart: () => {
				const refusal = budgets.admitCount(request);
				if (refusal !== undefined) {
					throw refusal;
				}
			},
			onEnd: (milliseconds) => {
				budgets.charge(request, 'counting', milliseconds);
			},
		});
		const attempt = await finished(counting);
		if ('refusal' in attempt) {
			throw refusedWith(attempt.refusal);
		}
		return attempt.value as ValueOf<typeof name>;
	};
}
