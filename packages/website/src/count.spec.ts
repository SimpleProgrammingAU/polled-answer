// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { compareRequest, countBallots, resultsFrom, type CompareAnswer } from './count.ts';
import type { Countable, Method } from './scenarios.ts';
import { messages } from './words.ts';

const methods: readonly Method[] = [
	{
		name: 'Borda count',
		href: '#borda',
		rules: { method: 'borda', specVersion: 1, parameters: {} },
	},
	{
		name: 'Schulze',
		href: '#schulze',
		rules: { method: 'schulze', specVersion: 1, parameters: {} },
	},
];

const countable: Countable = {
	options: ['Zoo', 'Museum', 'Aquarium'],
	lotOrder: ['Aquarium', 'Zoo', 'Museum'],
	ballots: [
		{ count: 2, ballot: ['Museum', 'Zoo'] },
		{ count: 1, ballot: ['Aquarium'] },
	],
	methods,
};

function elects(...numbers: readonly string[]): CompareAnswer['counts'][number] {
	return {
		method: 'borda',
		specVersion: 1,
		result: { engineVersion: '0.1.0', elected: numbers },
		lotOrderBrokeTie: false,
	};
}

const answer: CompareAnswer = { counts: [elects('2'), elects('1')], lotOrder: ['3', '1', '2'] };

const results = [
	{ name: 'Borda count', elected: ['Museum'], href: '#borda' },
	{ name: 'Schulze', elected: ['Zoo'], href: '#schulze' },
];

describe('compareRequest', () => {
	it("sends numbers in place of the options' names, and every ballot by itself", () => {
		expect(compareRequest(countable)).toEqual({
			rules: methods.map(({ rules }) => rules),
			options: ['1', '2', '3'],
			lotOrder: ['3', '1', '2'],
			ballots: [['2', '1'], ['2', '1'], ['3']],
		});
	});

	it('sends a ballot that marks one option, or ranks some equally, in the shape it has', () => {
		const ballots = [
			{ count: 1, ballot: 'Museum' },
			{ count: 1, ballot: [['Zoo', 'Aquarium'], 'Museum'] },
		];
		expect(compareRequest({ ...countable, ballots }).ballots).toEqual(['2', [['1', '3'], '2']]);
	});
});

describe('resultsFrom', () => {
	it("gives each voting method's result, with the options' names", () => {
		expect(resultsFrom(countable, answer)).toEqual(results);
	});

	it('says when the lot order broke a tie', () => {
		const [borda, schulze] =
			resultsFrom(countable, {
				counts: [{ ...elects('2'), lotOrderBrokeTie: true }, elects('1')],
			}) ?? [];
		expect(borda?.tie).toBe(messages.tieBroken);
		expect(schulze).not.toHaveProperty('tie');
	});

	it.each<[string, CompareAnswer['counts']]>([
		[
			"when one count couldn't be made",
			[
				elects('2'),
				{
					method: 'schulze',
					specVersion: 1,
					error: { code: 'invalid_request', message: 'No.' },
				},
			],
		],
		['when one is missing', [elects('2')]],
	])('gives none of them %s', (_, counts) => {
		expect(resultsFrom(countable, { counts })).toBeUndefined();
	});
});

function counted(): Response {
	return Response.json(answer);
}

function answering(...answers: readonly (() => Response)[]): ReturnType<typeof vi.fn> {
	const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
	for (const respond of answers) {
		fetch.mockImplementationOnce(() => Promise.resolve(respond()));
	}
	vi.stubGlobal('fetch', fetch);
	return fetch;
}

describe('countBallots', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(Math, 'random').mockReturnValue(0.5);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	const refused = (status: number, retryAfter?: string) => {
		return (): Response => {
			const headers = retryAfter === undefined ? {} : { 'retry-after': retryAfter };
			return new Response('', { status, headers });
		};
	};

	it('asks the API, and gives the results', async () => {
		const fetch = answering(counted);
		const onWait = vi.fn();
		const { signal } = new AbortController();
		expect(await countBallots(countable, { signal, onWait })).toEqual({ results });
		const body = JSON.stringify(compareRequest(countable));
		expect(fetch).toHaveBeenCalledExactlyOnceWith(
			'https://api.polledanswer.com/v1/compare',
			expect.objectContaining({ method: 'POST', body }),
		);
		expect(onWait).not.toHaveBeenCalled();
	});

	it.each([
		['429', '7', 10],
		['503', '1', 4],
		// A server in front of the API can refuse without saying for how long, or say it as a date.
		['503', undefined, 8],
		['429', 'Mon, 28 Dec 2026 00:00:00 GMT', 8],
	])(
		'asks once more after a %s whose Retry-After is %s, %d seconds later',
		async (status, retryAfter, seconds) => {
			const fetch = answering(refused(Number(status), retryAfter), counted);
			const onWait = vi.fn();
			const { signal } = new AbortController();
			const count = countBallots(countable, { signal, onWait });
			await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
			expect(onWait).toHaveBeenCalledExactlyOnceWith(seconds);
			expect(fetch).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(1);
			expect(await count).toEqual({ results });
		},
	);

	it('gives up when it is refused twice', async () => {
		const fetch = answering(refused(429, '1'), refused(503, '1'), counted);
		const { signal } = new AbortController();
		const count = countBallots(countable, { signal, onWait: vi.fn() });
		await vi.runAllTimersAsync();
		expect(await count).toEqual({ failure: 'busy' });
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it.each<[string, string, () => Response]>([
		['broken', 'a fault in the API', refused(500)],
		['broken', 'a request that the API refuses', refused(400)],
		[
			'broken',
			'an answer that is no JSON',
			() => new Response('<h1>Welcome to the hotel</h1>'),
		],
		['broken', 'a count with an error', () => Response.json({ ...answer, counts: [] })],
		[
			'unanswered',
			'an answer that stops partway',
			() => {
				const body = new ReadableStream({
					start(controller) {
						controller.error(new TypeError('network error'));
					},
				});
				return new Response(body);
			},
		],
	])('is %s after %s', async (failure, _, respond) => {
		answering(respond);
		const { signal } = new AbortController();
		expect(await countBallots(countable, { signal, onWait: vi.fn() })).toEqual({ failure });
	});

	it('is unanswered when the API cannot be reached', async () => {
		answering();
		const { signal } = new AbortController();
		expect(await countBallots(countable, { signal, onWait: vi.fn() })).toEqual({
			failure: 'unanswered',
		});
	});
});
