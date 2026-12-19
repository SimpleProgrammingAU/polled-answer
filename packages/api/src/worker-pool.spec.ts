// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The pool, with real workers that run test-pool-worker.ts.

import { MessageChannel } from 'node:worker_threads';

import { describe, expect, it, onTestFinished } from 'vitest';

import { PoolError, serveTasks, WorkerPool, type PoolLimits } from './worker-pool.ts';

const entry = new URL('test-pool-worker.ts', import.meta.url);

/** What test-pool-worker.ts does. */
type PoolTasks = Readonly<{
	echo: (input: string) => { readonly input: string; readonly worker: number };
	fail: (message: string) => never;
	loop: (input: undefined) => never;
	wait: (shared: Int32Array) => string;
	exhaust: (input: undefined) => never;
	exit: (code: number) => never;
}>;

/** Makes a pool, which closes when the test finishes. */
function poolOf(limits: Partial<PoolLimits> = {}): WorkerPool<PoolTasks> {
	const pool = new WorkerPool<PoolTasks>(entry, {
		workers: 1,
		queue: 5,
		milliseconds: 5000,
		megabytes: 64,
		...limits,
	});
	onTestFinished(() => pool.close());
	return pool;
}

/** Work that runs until it's let go. */
interface Held {
	/** What the work gives, once it's let go. */
	readonly done: Promise<string>;
	/** Settles once the work is running. */
	readonly running: Promise<unknown>;
	/** Lets the work finish. */
	readonly letGo: () => void;
}

function hold(pool: WorkerPool<PoolTasks>): Held {
	const shared = new Int32Array(new SharedArrayBuffer(8));
	const done = pool.run('wait', shared);
	const letGo = (): void => {
		Atomics.store(shared, 0, 1);
		Atomics.notify(shared, 0);
	};
	onTestFinished(letGo);
	const waiting = Atomics.waitAsync(shared, 1, 0);
	return { done, running: Promise.resolve(waiting.value), letGo };
}

describe('WorkerPool', () => {
	it("does work in a worker, and keeps the worker for what's next", async () => {
		const pool = poolOf();
		const first = await pool.run('echo', 'one');
		const second = await pool.run('echo', 'two');
		expect([first.input, second.input]).toStrictEqual(['one', 'two']);
		expect(second.worker).toBe(first.worker);
	});

	it('does as much at once as it has workers, and the rest in the order it came', async () => {
		const pool = poolOf({ workers: 2 });
		const held = [hold(pool), hold(pool)];
		await Promise.all(held.map(({ running }) => running));
		const order: string[] = [];
		const waiting = ['one', 'two', 'three'].map((input) => {
			return pool.run('echo', input, {
				onStart: () => {
					order.push(input);
				},
			});
		});
		expect(order).toStrictEqual([]);
		held[0]?.letGo();
		await Promise.all(waiting);
		expect(order).toStrictEqual(['one', 'two', 'three']);
	});

	it('lets whoever has work waiting take turns', async () => {
		const pool = poolOf();
		const held = hold(pool);
		const order: string[] = [];
		const waiting = ['a1', 'a2', 'a3', 'b1'].map((input) => {
			return pool.run('echo', input, {
				owner: input.slice(0, 1),
				onStart: () => {
					order.push(input);
				},
			});
		});
		held.letGo();
		await Promise.all(waiting);
		expect(order).toStrictEqual(['a1', 'b1', 'a2', 'a3']);
	});

	it('makes room in a full queue for somebody with less waiting, refusing the newest work of whoever has the most', async () => {
		const pool = poolOf({ queue: 3 });
		const held = hold(pool);
		const [first, second, third] = ['one', 'two', 'three'].map((input) =>
			pool.run('echo', input, { owner: 'greedy' }),
		);
		const other = pool.run('echo', 'other', { owner: 'other' });
		await expect(third).rejects.toMatchObject({ reason: 'full' });
		await expect(pool.run('echo', 'four', { owner: 'greedy' })).rejects.toMatchObject({
			reason: 'full',
		});
		held.letGo();
		await expect(Promise.all([first, second, other])).resolves.toHaveLength(3);
	});

	it('refuses work once its queue is full', async () => {
		const pool = poolOf({ queue: 1 });
		const held = hold(pool);
		const waiting = pool.run('echo', 'waits');
		await expect(pool.run('echo', 'too many')).rejects.toMatchObject({ reason: 'full' });
		held.letGo();
		await expect(waiting).resolves.toMatchObject({ input: 'waits' });
	});

	it('stops work that runs for too long, and goes on with a new worker', async () => {
		const pool = poolOf({ milliseconds: 200 });
		const ran: number[] = [];
		const looping = pool.run('loop', undefined, {
			onEnd: (milliseconds) => {
				ran.push(milliseconds);
			},
		});
		const next = pool.run('echo', 'next');
		await expect(looping).rejects.toThrow(new PoolError('time'));
		expect(ran).toHaveLength(1);
		expect(ran[0]).toBeGreaterThanOrEqual(199);
		await expect(next).resolves.toMatchObject({ input: 'next' });
	});

	it('says how long work ran in its worker, whatever else its own thread was doing', async () => {
		const pool = poolOf();
		const ran: number[] = [];
		const running = pool.run('echo', 'quick', {
			onEnd: (milliseconds) => {
				ran.push(milliseconds);
			},
		});
		// Neither the worker's start nor this thread's being busy is the work's.
		const busyUntil = performance.now() + 500;
		while (performance.now() < busyUntil);
		await running;
		expect(ran).toHaveLength(1);
		expect(ran[0]).toBeLessThan(250);
	});

	it('stops work that needs too much memory, and goes on with a new worker', async () => {
		const pool = poolOf({ megabytes: 16 });
		await expect(pool.run('exhaust', undefined)).rejects.toMatchObject({
			reason: 'memory',
			cause: { code: 'ERR_WORKER_OUT_OF_MEMORY' },
		});
		await expect(pool.run('echo', 'next')).resolves.toMatchObject({ input: 'next' });
	});

	it('gives the error that work throws, and keeps its worker', async () => {
		const pool = poolOf();
		const { worker } = await pool.run('echo', 'before');
		await expect(pool.run('fail', 'Wrong.')).rejects.toThrow(new RangeError('Wrong.'));
		await expect(pool.run('echo', 'after')).resolves.toStrictEqual({ input: 'after', worker });
	});

	it('fails work whose worker stops by itself, and goes on with a new worker', async () => {
		const pool = poolOf();
		await expect(pool.run('exit', 3)).rejects.toThrow(
			'A worker stopped by itself, with code 3.',
		);
		await expect(pool.run('echo', 'next')).resolves.toMatchObject({ input: 'next' });
	});

	it('fails work whose worker can not start, rather than ending the process', async () => {
		const pool = new WorkerPool<PoolTasks>(new URL('no-such-worker.ts', import.meta.url), {
			workers: 1,
			queue: 1,
			milliseconds: 5000,
			megabytes: 64,
		});
		await expect(pool.run('loop', undefined)).rejects.toThrow('no-such-worker.ts');
		await pool.close();
	});

	it('drops work that is abandoned while it waits, but not once it runs', async () => {
		const pool = poolOf();
		const held = hold(pool);
		const abandoning = new AbortController();
		const started: string[] = [];
		const waiting = pool.run('echo', 'dropped', {
			signal: abandoning.signal,
			onStart: () => {
				started.push('dropped');
			},
		});
		abandoning.abort();
		await expect(waiting).rejects.toMatchObject({ reason: 'abandoned' });
		await expect(
			pool.run('echo', 'never asked', { signal: abandoning.signal }),
		).rejects.toMatchObject({ reason: 'abandoned' });
		held.letGo();
		await expect(held.done).resolves.toBe('done');

		const running = new AbortController();
		const kept = pool.run('echo', 'kept', { signal: running.signal });
		running.abort();
		await expect(kept).resolves.toMatchObject({ input: 'kept' });
		expect(started).toStrictEqual([]);
	});

	it('fails work whose start is refused, and goes on with what waits behind it', async () => {
		const pool = poolOf();
		const held = hold(pool);
		const ended: number[] = [];
		const refused = pool.run('echo', 'refused', {
			onStart: () => {
				throw new Error('Not now.');
			},
			onEnd: (milliseconds) => {
				ended.push(milliseconds);
			},
		});
		const next = pool.run('echo', 'next');
		held.letGo();
		await expect(refused).rejects.toThrow('Not now.');
		await expect(next).resolves.toMatchObject({ input: 'next' });
		expect(ended).toStrictEqual([]);
	});

	it('closes once running work finishes, refusing what waits and what comes later', async () => {
		const pool = poolOf();
		const held = hold(pool);
		await held.running;
		const waiting = pool.run('echo', 'waits');
		const closed = pool.close();
		await expect(waiting).rejects.toMatchObject({ reason: 'closing' });
		await expect(pool.run('echo', 'late')).rejects.toMatchObject({ reason: 'closing' });
		held.letGo();
		await expect(held.done).resolves.toBe('done');
		await expect(closed).resolves.toBeUndefined();
	});
});

describe('serveTasks', () => {
	it('answers each task with what it gives or throws', async () => {
		const { port1, port2 } = new MessageChannel();
		onTestFinished(() => {
			port1.close();
		});
		serveTasks(port2, {
			double: (input: number) => input * 2,
			fail: () => {
				throw new RangeError('Wrong.');
			},
		});
		const answers: unknown[] = [];
		const { promise, resolve } = Promise.withResolvers<undefined>();
		port1.on('message', (answer: unknown) => {
			answers.push(answer);
			if (answers.length === 2) {
				resolve(undefined);
			}
		});
		// eslint-disable-next-line unicorn/require-post-message-target-origin -- A message port has no origin to name.
		port1.postMessage({ name: 'double', input: 21 });
		// eslint-disable-next-line unicorn/require-post-message-target-origin -- A message port has no origin to name.
		port1.postMessage({ name: 'fail', input: undefined });
		await promise;
		const milliseconds = expect.any(Number) as number;
		expect(answers).toStrictEqual([
			{ value: 42, milliseconds },
			{ error: new RangeError('Wrong.'), milliseconds },
		]);
	});
});
