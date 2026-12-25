// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A pool of worker threads, for work that would otherwise stop the API answering anyone else while it runs. Work waits in a queue of limited length, and each piece of it is stopped when it runs for too long or needs too much memory, which only ends its worker. It knows nothing of counting: count-worker.ts says what the sandbox's workers do. Both threads load this module, so it imports only Node's own and the queue.

import { Worker, type MessagePort } from 'node:worker_threads';

import { FairQueue } from './fair-queue.ts';

/**
What a pool's workers can do: functions, by name, that each take and give what `postMessage` can copy, such as plain data.
@since 0.2.0
*/
export type Tasks = Readonly<Record<string, (input: never) => unknown>>;

/**
How much a pool does at once, and how much each piece of work may use.
@since 0.2.0
*/
export interface PoolLimits {
	/** How many workers run at once. */
	readonly workers: number;
	/** How much work waits while every worker is busy. */
	readonly queue: number;
	/** How long a piece of work may run, in milliseconds, from when it leaves the queue. */
	readonly milliseconds: number;
	/** How large a worker's heap may grow, in megabytes. */
	readonly megabytes: number;
}

/**
Why a pool didn't finish a piece of work, apart from an error of the work's own:

- `full`: as much work as the queue holds was waiting already, or it gave up its place to somebody with less waiting.
- `closing`: the pool was closing, or began to while the work waited.
- `abandoned`: whoever asked for the work gave up while it waited.
- `time`: it ran for too long, and was stopped.
- `memory`: it needed too much memory, and was stopped.
@since 0.2.0
*/
export type PoolFailure = 'full' | 'closing' | 'abandoned' | 'time' | 'memory';

const failureMessages: Readonly<Record<PoolFailure, string>> = {
	full: "The workers' queue is full.",
	closing: 'The workers are closing.',
	abandoned: 'The work was abandoned while it waited.',
	time: 'The work ran for too long, and was stopped.',
	memory: 'The work needed too much memory, and was stopped.',
};

/**
What a pool throws when it doesn't finish a piece of work, for a reason that isn't an error of the work's own.
@example
```ts
const { reason } = new PoolError('full'); // 'full'
```
@since 0.2.0
*/
export class PoolError extends Error {
	/** Always `PoolError`, so that logs name the class. */
	override readonly name = 'PoolError';
	/** Why the work wasn't finished. */
	readonly reason: PoolFailure;

	/**
	Creates the error, with a message for the logs.
	@param reason - Why the work wasn't finished.
	@param options - A `cause`, such as what Node reported.
	*/
	constructor(reason: PoolFailure, options?: ErrorOptions) {
		super(failureMessages[reason], options);
		this.reason = reason;
	}
}

/**
What a pool tells whoever asked for a piece of work, and what it listens to while the work waits.
@since 0.2.0
*/
export interface Turn {
	/** Whom the work is for. While every worker is busy, they take turns with everyone else who has work waiting, so that nobody's holds up the rest. By default, work is all for the same one. */
	readonly owner?: string;
	/** Takes the work out of the queue when it's aborted. Work that's running carries on. */
	readonly signal?: AbortSignal;
	/** Called when the work leaves the queue, just before it runs. If it throws, the work fails with what it throws, and never runs. */
	readonly onStart?: () => void;
	/** Called when the work stops running, however it ends, with how long it ran, in milliseconds. Work that was stopped counts from when it left the queue. */
	readonly onEnd?: (milliseconds: number) => void;
}

/** What a pool asks of a worker. */
interface Asked {
	/** The task's name. */
	readonly name: string;
	/** What it takes. */
	readonly input: unknown;
}

/** What a task gave, or what it threw. */
type Ended = { readonly value: unknown } | { readonly error: unknown };

/** What a worker answers: how the task ended, and how long it ran, in milliseconds. The worker times it, since its pool's thread can be too busy to hear that it's done. */
type Answered = Ended & { readonly milliseconds: number };

/** A piece of work that's waiting. */
interface Job extends Asked {
	readonly owner: string;
	readonly turn: Turn;
	readonly resolve: (value: unknown) => void;
	readonly reject: (error: unknown) => void;
}

/** A piece of work that's running. */
interface Run extends Job {
	readonly startedAt: number;
	readonly timer: NodeJS.Timeout;
	/** Settles once the work has stopped, however it ends. */
	readonly stopped: PromiseWithResolvers<undefined>;
}

// Tells whoever asked for a piece of work that it's about to run, and whether they let it. If not, it fails with what they threw.
function isLetStart({ turn: { onStart }, reject }: Job): boolean {
	if (onStart === undefined) {
		return true;
	}
	try {
		onStart();
	} catch (error) {
		reject(error);
		return false;
	}
	return true;
}

// Does a task, and gives what it gives or throws.
function endOf(tasks: Tasks, { name, input }: Asked): Ended {
	// The pool's type allows only the name of one of these tasks, with what it takes.
	const task = tasks[name] as (input: unknown) => unknown;
	try {
		return { value: task(input) };
	} catch (error) {
		return { error };
	}
}

/**
Does a worker's tasks, each time its pool asks for one. A worker's entry calls it, once.
@param port - The worker's `parentPort`.
@param tasks - What the worker can do, which its pool is typed with.
@example
```ts no-run
import { parentPort } from 'node:worker_threads';
if (parentPort !== null) {
	serveTasks(parentPort, { double: (input: number) => input * 2 });
}
```
@since 0.2.0
*/
export function serveTasks(port: MessagePort, tasks: Tasks): void {
	port.on('message', (asked: Asked) => {
		const startedAt = performance.now();
		const ended = endOf(tasks, asked);
		const milliseconds = performance.now() - startedAt;
		// eslint-disable-next-line unicorn/require-post-message-target-origin -- A worker posts to its pool, which has no origin to name.
		port.postMessage({ ...ended, milliseconds } satisfies Answered);
	});
}

/**
A pool of worker threads that do the tasks its type names. A worker starts when there's work for it and none is free, and is then kept. One that's stopped, or crashes, is replaced the next time one is needed.
@typeParam T - What the workers can do, as their entry gives it to {@link serveTasks}.
@example
```ts no-run
const pool = new WorkerPool<{ readonly double: (input: number) => number }>(new URL('double-worker.ts', import.meta.url), { workers: 2, queue: 20, milliseconds: 10_000, megabytes: 256 });
const doubled = await pool.run('double', 21);
await pool.close();
```
@since 0.2.0
*/
export class WorkerPool<T extends Tasks> {
	readonly #entry: URL;
	readonly #limits: PoolLimits;
	readonly #queue = new FairQueue<Job>();
	readonly #idle = new Set<Worker>();
	readonly #running = new Map<Worker, Run>();
	#isClosing = false;

	/**
	Makes a pool, which starts no worker until there's work.
	@param entry - The module each worker runs, which calls {@link serveTasks}.
	@param limits - How much it does at once, and how much each piece of work may use.
	*/
	constructor(entry: URL, limits: PoolLimits) {
		this.#entry = entry;
		this.#limits = limits;
	}

	#isBusy(): boolean {
		return this.#running.size >= this.#limits.workers;
	}

	// Starts the work whose turn it is, for as long as there's some, and a worker free or still to start.
	#startNext(): void {
		while (!this.#isBusy()) {
			const job = this.#queue.take();
			if (job === undefined) {
				return;
			}
			if (isLetStart(job)) {
				this.#start(job);
			}
		}
	}

	#start(job: Job): void {
		const [idle] = this.#idle;
		const worker = idle ?? this.#startWorker();
		this.#idle.delete(worker);
		const timer = setTimeout(() => {
			this.#stop(worker, new PoolError('time'));
		}, this.#limits.milliseconds);
		this.#running.set(worker, {
			...job,
			startedAt: performance.now(),
			timer,
			stopped: Promise.withResolvers<undefined>(),
		});
		const { name, input } = job;
		// eslint-disable-next-line unicorn/require-post-message-target-origin -- A pool posts to its worker, which has no origin to name.
		worker.postMessage({ name, input } satisfies Asked);
	}

	#startWorker(): Worker {
		const worker = new Worker(this.#entry, {
			resourceLimits: { maxOldGenerationSizeMb: this.#limits.megabytes },
		});
		worker.on('message', (answered: Answered) => {
			this.#end(worker, answered, { isReusable: true });
		});
		// Listened to for as long as the worker lives, since an `error` nobody listens to would end the process.
		worker.on('error', (error: unknown) => {
			const isMemory =
				Error.isError(error) &&
				'code' in error &&
				error.code === 'ERR_WORKER_OUT_OF_MEMORY';
			this.#stop(worker, isMemory ? new PoolError('memory', { cause: error }) : error);
		});
		worker.on('exit', (code) => {
			this.#stop(worker, new Error(`A worker stopped by itself, with code ${String(code)}.`));
		});
		return worker;
	}

	// Stops a worker for good, failing the work it was doing, if any.
	#stop(worker: Worker, error: unknown): void {
		this.#idle.delete(worker);
		void worker.terminate();
		this.#end(worker, { error }, { isReusable: false });
	}

	// Ends the work a worker was doing, and starts what's next. It does nothing when the worker was doing none: one that was stopped exits afterwards, and can still answer if it finished just then.
	#end(
		worker: Worker,
		ended: Ended | Answered,
		{ isReusable }: { readonly isReusable: boolean },
	): void {
		const run = this.#running.get(worker);
		if (run === undefined) {
			return;
		}
		this.#running.delete(worker);
		if (isReusable) {
			this.#idle.add(worker);
		}
		clearTimeout(run.timer);
		run.turn.onEnd?.(
			'milliseconds' in ended ? ended.milliseconds : performance.now() - run.startedAt,
		);
		if ('error' in ended) {
			run.reject(ended.error);
		} else {
			run.resolve(ended.value);
		}
		run.stopped.resolve(undefined);
		this.#startNext();
	}

	/**
	Does a task in a worker, once one is free.
	@typeParam Name - The task's name.
	@param name - Which task to do.
	@param input - What it takes, which is copied to the worker.
	@param turn - What to call as it starts and ends, and what takes it out of the queue.
	@returns What the task gives, copied from the worker. It rejects with whatever the task throws.
	@throws A {@link PoolError} when the work isn't finished, for a reason that isn't an error of its own.
	*/
	async run<Name extends keyof T & string>(
		name: Name,
		input: Parameters<T[Name]>[0],
		turn: Turn = {},
	): Promise<ReturnType<T[Name]>> {
		if (this.#isClosing) {
			throw new PoolError('closing');
		}
		if (turn.signal?.aborted === true) {
			throw new PoolError('abandoned');
		}
		const { owner = '' } = turn;
		if (this.#isBusy() && this.#queue.size >= this.#limits.queue) {
			const givenUp = this.#queue.giveUpFor(owner);
			if (givenUp === undefined) {
				throw new PoolError('full');
			}
			givenUp.reject(new PoolError('full'));
		}
		const { promise, resolve, reject } = Promise.withResolvers<unknown>();
		const job: Job = { name, input, owner, turn, resolve, reject };
		const abandon = (): void => {
			// It's no longer there once it runs.
			if (this.#queue.delete(owner, job)) {
				reject(new PoolError('abandoned'));
			}
		};
		turn.signal?.addEventListener('abort', abandon, { once: true });
		this.#queue.add(owner, job);
		this.#startNext();
		try {
			return (await promise) as ReturnType<T[Name]>;
		} finally {
			turn.signal?.removeEventListener('abort', abandon);
		}
	}

	/**
	Closes the pool: work that's waiting fails, as does any asked for later, and work that's running finishes, or reaches its limit. It resolves once every worker has stopped.
	*/
	async close(): Promise<void> {
		this.#isClosing = true;
		for (const { reject } of this.#queue.clear()) {
			reject(new PoolError('closing'));
		}
		await Promise.all(this.#running.values().map(({ stopped }) => stopped.promise));
		await Promise.all(this.#idle.values().map((worker) => worker.terminate()));
	}
}
