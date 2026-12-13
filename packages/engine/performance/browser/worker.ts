// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Counts each random poll for the page that measures how fast the engine counts in a browser (main.ts), in a worker so the page stays responsive however long a count takes. It counts each poll three times and posts each count's time to the page.

import { count } from '../../src/count.ts';
import { randomPolls, type PollSize } from '../lib/random-polls.ts';

/** What the worker posts to the page: each poll's counts, then that it's done. */
export type Message =
	| {
			readonly kind: 'counted';
			/** The poll's spec version, such as `plurality/1`. */
			readonly specVersion: string;
			/** How long each count took, in milliseconds. */
			readonly times: readonly number[];
			/** The options its count elected. */
			readonly elected: readonly string[];
	  }
	| { readonly kind: 'done' };

// How many times each poll is counted. The target is judged on the slowest.
const runs = 3;

function post(message: Message): void {
	// eslint-disable-next-line unicorn/require-post-message-target-origin -- A worker posts to its page, which has no origin to name.
	globalThis.postMessage(message);
}

globalThis.addEventListener('message', (event: MessageEvent<PollSize>) => {
	for (const poll of randomPolls(event.data)) {
		const times: number[] = [];
		let elected: readonly string[] = [];
		for (let run = 0; run < runs; run += 1) {
			const started = performance.now();
			({ elected } = count(poll).result);
			times.push(performance.now() - started);
		}
		const specVersion = `${poll.rules.method}/${String(poll.rules.specVersion)}`;
		post({ kind: 'counted', specVersion, times, elected });
	}
	post({ kind: 'done' });
});
