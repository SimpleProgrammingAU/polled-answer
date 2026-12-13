// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The page that measures how fast the engine counts in a browser, for phase 3's performance target (CONTRIBUTING.md, "Performance targets"). Its worker (worker.ts) counts a random poll under each spec version the engine counts, of 100,000 ballots and 30 options unless `?ballots=` and `?options=` say otherwise, and the page shows each count's time. It also posts each line it shows to the server that serves it, which prints it (vite.config.ts), so that a phone's results reach the terminal.

import type { PollSize } from '../lib/random-polls.ts';
import type { Message } from './worker.ts';

// Phase 3's target: each count takes under 10 seconds.
const target = 10_000;

function element(id: string): HTMLElement {
	const found = document.querySelector<HTMLElement>(`#${id}`);
	if (found === null) {
		throw new Error(`The page has no #${id}.`);
	}
	return found;
}

function seconds(milliseconds: number): string {
	return `${(milliseconds / 1000).toFixed(2)} s`;
}

// Posts a line of results to the server, which prints it.
async function report(line: string): Promise<void> {
	try {
		await fetch('results', { method: 'POST', body: `${navigator.userAgent} | ${line}` });
	} catch (error: unknown) {
		console.warn('The server took no results:', error);
	}
}

const query = new URLSearchParams(location.search);
const size: PollSize = {
	ballots: Number(query.get('ballots') ?? '100000'),
	options: Number(query.get('options') ?? '30'),
};
const rows = element('rows');
const status = element('status');
element('about').textContent =
	`${navigator.userAgent}. Each poll has ${String(size.ballots)} random ballots and ${String(size.options)} options, and is counted three times.`;

// Each poll's slowest count.
const slowest: number[] = [];
const worker = new Worker(new URL('worker.ts', import.meta.url), { type: 'module' });
worker.addEventListener('message', (event: MessageEvent<Message>) => {
	const message = event.data;
	if (message.kind === 'done') {
		const longest = Math.max(...slowest);
		const met = longest < target ? 'met' : 'missed';
		status.textContent = `Done. The slowest count took ${seconds(longest)}, so the target of under ${seconds(target)} is ${met}.`;
		void report(
			`${String(size.ballots)} ballots, ${String(size.options)} options | slowest ${seconds(longest)} | target ${met}`,
		);
		return;
	}
	const { specVersion, times, elected } = message;
	const longest = Math.max(...times);
	slowest.push(longest);
	const row = document.createElement('tr');
	for (const text of [
		specVersion,
		times.map((time) => seconds(time)).join(', '),
		seconds(longest),
		elected.join(', '),
	]) {
		const cell = document.createElement('td');
		cell.textContent = text;
		row.append(cell);
	}
	rows.append(row);
	status.textContent = `Counted ${specVersion}.`;
	void report(
		`${specVersion} | ${String(size.ballots)} ballots, ${String(size.options)} options | ${times.map((time) => seconds(time)).join(', ')} | slowest ${seconds(longest)} | elected ${elected.join(', ')}`,
	);
});
worker.addEventListener('error', (event) => {
	status.textContent = `The count failed: ${event.message}`;
	void report(`failed: ${event.message}`);
});
// eslint-disable-next-line unicorn/require-post-message-target-origin -- A page posts to its worker, which has no origin to name.
worker.postMessage(size);
