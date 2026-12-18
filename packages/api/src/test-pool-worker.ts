// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// For specs alone, never the app: a worker that ends its work in every way a worker can, for worker-pool.spec.ts.

import assert from 'node:assert/strict';
import { parentPort, threadId } from 'node:worker_threads';

import { serveTasks } from './worker-pool.ts';

assert.ok(parentPort, 'This module runs only in a worker.');
serveTasks(parentPort, {
	// Gives back what it's given, and which worker it is.
	echo: (input: string) => ({ input, worker: threadId }),
	// Throws an error with the message it's given.
	fail: (message: string) => {
		throw new RangeError(message);
	},
	// Never finishes.
	loop: () => {
		for (;;);
	},
	// Waits until the first of some shared numbers isn't 0, having set the second to say that it's waiting.
	wait: (shared: Int32Array) => {
		Atomics.store(shared, 1, 1);
		Atomics.notify(shared, 1);
		Atomics.wait(shared, 0, 0);
		return 'done';
	},
	// Uses memory until there's none left.
	exhaust: () => {
		const kept: string[][] = [];
		for (;;) {
			kept.push(Array.from({ length: 10_000 }, (_, index) => `${String(index)} kept`));
		}
	},
	// Ends its own worker.
	exit: (code: number) => {
		process.exit(code);
	},
});
