// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the sandbox's routes answer when a count isn't finished, on a bare Fastify whose one route counts with a pool that only pretends to. The routes' own specs count in real workers, and worker-pool.spec.ts tests the real pool.

import { connect, type AddressInfo } from 'node:net';

import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';

import { AddressBudgets, type AddressLimits } from './address-budgets.ts';
import { counterWith, refusedWith } from './counter.ts';
import { errorHandlers, errorOptions, type ErrorBody } from './errors.ts';
import { collecting, options, polls } from './test-sandbox.ts';
import { PoolError, type PoolFailure, type Turn } from './worker-pool.ts';

const input = { rules: polls['plurality/1'].rules, options, ballots: [], lotOrder: options };

const unlimited = { requests: Infinity, counting: Infinity, answers: Infinity };

/** Builds the app, whose pool does what `run` says. */
async function countingWith(
	run: (turn: Turn | undefined) => Promise<never>,
	limits: AddressLimits = unlimited,
) {
	const logs = collecting();
	const app = Fastify({ ...errorOptions, logger: { level: 'info', stream: logs.stream } });
	await app.register(errorHandlers);
	const budgets = new AddressBudgets(limits);
	const counter = counterWith({ run: (_name, _input, turn) => run(turn) }, budgets);
	app.post('/count', (_request, reply) =>
		counter('countOnce', input as Parameters<typeof counter<'countOnce'>>[1], reply),
	);
	return {
		app,
		logText: logs.text,
		[Symbol.asyncDispose]: async () => {
			await app.close();
		},
	};
}

describe('counterWith', () => {
	it.each<[PoolFailure, string, string]>([
		['full', 'The API is busy counting. Try again soon.', 'request rejected'],
		['closing', 'The API is stopping. Try again soon.', 'request rejected'],
		['time', 'The count took too long, and was stopped.', 'request failed'],
		['memory', 'The count needed too much memory, and was stopped.', 'request failed'],
	])(
		"answers a count its pool doesn't finish, for the reason %s, as unavailable",
		async (reason, message, logged) => {
			await using counting = await countingWith(() => Promise.reject(new PoolError(reason)));
			const response = await counting.app.inject({ method: 'POST', url: '/count' });
			expect(response.statusCode).toBe(503);
			expect(response.headers).toHaveProperty('retry-after', '5');
			expect(response.json()).toStrictEqual({ error: { code: 'unavailable', message } });
			expect(counting.logText()).toContain(`"msg":"${logged}"`);
		},
	);

	it('charges the time each count runs to its address, and starts no more once it is used up', async () => {
		const started: string[] = [];
		await using counting = await countingWith(
			(turn) => {
				turn?.onStart?.();
				started.push('count');
				turn?.onEnd?.(600);
				return Promise.reject(new PoolError('time'));
			},
			{ ...unlimited, counting: 1000 },
		);
		const codes = [];
		for (let count = 0; count < 3; count += 1) {
			const response = await counting.app.inject({ method: 'POST', url: '/count' });
			codes.push(response.json<ErrorBody>().error.code);
		}
		expect(codes).toStrictEqual(['unavailable', 'unavailable', 'rate_limited']);
		expect(started).toHaveLength(2);
	});

	it('gives up a count once the connection it would be answered on closes, and not before', async () => {
		const turns: Turn[] = [];
		await using counting = await countingWith((turn = {}) => {
			turns.push(turn);
			return new Promise((_resolve, reject) => {
				turn.signal?.addEventListener('abort', () => {
					reject(new PoolError('abandoned'));
				});
			});
		});
		await counting.app.listen({ host: '127.0.0.1', port: 0 });
		const { port } = counting.app.server.address() as AddressInfo;
		const socket = connect(port, '127.0.0.1');
		socket.write('POST /count HTTP/1.1\r\nHost: x\r\nContent-Length: 0\r\n\r\n');
		await vi.waitFor(() => {
			expect(turns).toHaveLength(1);
		});
		// The request closed when all of it was read, which isn't the caller leaving.
		await new Promise(setImmediate);
		expect(turns[0]?.signal?.aborted).toBe(false);
		socket.destroy();
		await vi.waitFor(() => {
			expect(counting.logText()).toContain('The connection closed before the count started.');
		});
		expect(turns[0]?.signal?.aborted).toBe(true);
		expect(counting.logText()).not.toContain('request failed');
	});
});

describe('refusedWith', () => {
	it('is an invalid_request with the details of the refusal', () => {
		const details = [{ path: '/body/ballots/0', message: 'Wrong.' }];
		expect(refusedWith({ message: 'A ballot is invalid.', details })).toMatchObject({
			code: 'invalid_request',
			message: 'A ballot is invalid.',
			details,
		});
	});
});
