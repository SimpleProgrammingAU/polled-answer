// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each address may use in a minute, on a bare Fastify with a clock the spec moves. app.spec.ts checks that buildApp installs it.

import { connect, type AddressInfo } from 'node:net';

import Fastify, { type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { describe, expect, it, vi } from 'vitest';

import {
	AddressBudgets,
	addressLimiter,
	budgetKeyOf,
	type AddressLimits,
} from './address-budgets.ts';
import { errorHandlers, errorOptions } from './errors.ts';
import { noAddressLimits } from './test-sandbox.ts';

/**
Builds an app whose one route, `GET /`, answers with 10 bytes, and whose budgets are timed by a clock that stands still until the spec moves it.
@param limits - What an address may use in a minute. Whatever is left out has no limit.
@param options - Fastify's options, such as the proxies it trusts.
*/
async function limitedTo(limits: Partial<AddressLimits>, options: FastifyServerOptions = {}) {
	const clock = { now: 5000 };
	const budgets = new AddressBudgets({ ...noAddressLimits, ...limits }, () => clock.now);
	const app = Fastify({ ...options, ...errorOptions });
	await app.register(errorHandlers);
	await app.register(addressLimiter, { budgets });
	const handled: FastifyRequest[] = [];
	app.get('/', (request, reply) => {
		handled.push(request);
		return reply.type('text/plain').send('ten bytes.');
	});
	app.get('/nothing', (_request, reply) => reply.code(204).send());
	return {
		app,
		budgets,
		clock,
		handled,
		/** Asks for a path from an address, and gives the status and the `Retry-After`. */
		ask: async (from = '192.0.2.1', url = '/', headers: Record<string, string> = {}) => {
			const { statusCode, headers: answered } = await app.inject({
				url,
				headers,
				remoteAddress: from,
			});
			return [statusCode, answered['retry-after']];
		},
		[Symbol.asyncDispose]: async () => {
			await app.close();
		},
	};
}

/** The header that proxies add the address they were asked from to. */
function forwarded(addresses: string): Record<string, string> {
	return { 'x-forwarded-for': addresses };
}

describe('budgetKeyOf', () => {
	it.each([
		['192.0.2.1', '192.0.2.1'],
		['::ffff:192.0.2.1', '192.0.2.1'],
		['::ffff:c000:201', '192.0.2.1'],
		['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
		['2001:DB8:1:2::9', '2001:db8:1:2::/64'],
		['2001:db8::1', '2001:db8:0:0::/64'],
		['2001:db8:1:2:3::', '2001:db8:1:2::/64'],
		['::1', '0:0:0:0::/64'],
		['fe80::1%eth0', 'fe80:0:0:0::/64'],
		['64:ff9b::192.0.2.1', '64:ff9b:0:0::/64'],
		['0:0:0:1:0:ffff:c000:201', '0:0:0:1::/64'],
		['192.0.2.1:8080', '192.0.2.1'],
		['[2001:db8:1:2::9]:8080', '2001:db8:1:2::/64'],
		['[2001:db8:1:2::9]', '2001:db8:1:2::/64'],
		['[::ffff:192.0.2.1]:8080', '192.0.2.1'],
		['not an address', undefined],
		['192.0.2:8080', undefined],
		['[192.0.2.1]:8080', '192.0.2.1'],
		['', undefined],
	])('charges %s to %s', (ip, shared) => {
		expect(budgetKeyOf(ip)).toBe(shared);
	});
});

describe('an address', () => {
	it('makes its requests for the minute, then is refused until the minute its first began ends', async () => {
		await using limited = await limitedTo({ requests: 2 });
		await expect(limited.ask()).resolves.toStrictEqual([200, undefined]);
		limited.clock.now += 15_500;
		await expect(limited.ask()).resolves.toStrictEqual([200, undefined]);
		await expect(limited.ask()).resolves.toStrictEqual([429, '45']);
		limited.clock.now += 44_499;
		await expect(limited.ask()).resolves.toStrictEqual([429, '1']);
		limited.clock.now += 1;
		await expect(limited.ask()).resolves.toStrictEqual([200, undefined]);
	});

	it('is told what it has used up, as a rate_limited', async () => {
		await using limited = await limitedTo({ requests: 0 });
		const response = await limited.app.inject('/');
		expect(response.json()).toStrictEqual({
			error: { code: 'rate_limited', message: 'An address may make 0 requests a minute.' },
		});
	});

	it('has a budget of its own, which a /64 shares', async () => {
		await using limited = await limitedTo({ requests: 1 });
		await expect(limited.ask('192.0.2.1')).resolves.toStrictEqual([200, undefined]);
		await expect(limited.ask('192.0.2.2')).resolves.toStrictEqual([200, undefined]);
		await expect(limited.ask('::ffff:192.0.2.2')).resolves.toStrictEqual([429, '60']);
		await expect(limited.ask('2001:db8::1')).resolves.toStrictEqual([200, undefined]);
		await expect(limited.ask('2001:db8::2')).resolves.toStrictEqual([429, '60']);
		await expect(limited.ask('2001:db8:0:1::1')).resolves.toStrictEqual([200, undefined]);
	});

	it('is refused once it has been sent its answers for the minute', async () => {
		await using limited = await limitedTo({ answers: 20 });
		await limited.ask('192.0.2.1', '/nothing');
		await expect(limited.ask()).resolves.toStrictEqual([200, undefined]);
		await expect(limited.ask()).resolves.toStrictEqual([200, undefined]);
		await expect(limited.ask()).resolves.toStrictEqual([429, '60']);
	});

	it('is refused requests and counts once it has used its counting for the minute, and not before', async () => {
		await using limited = await limitedTo({ requests: 2, counting: 1000 });
		await limited.ask();
		await limited.ask();
		const [first, second] = limited.handled;
		if (first === undefined || second === undefined) {
			throw new Error('Both requests should have been handled.');
		}
		limited.budgets.charge(first, 'counting', 999);
		// All its requests are made, which a count for one of them has nothing to do with.
		expect(limited.budgets.admitCount(second)).toBeUndefined();
		limited.budgets.charge(first, 'counting', 1);
		expect(limited.budgets.admitCount(second)).toMatchObject({
			code: 'rate_limited',
			message: 'An address may use 1 seconds of counting a minute.',
			retryAfter: 60,
		});
	});

	it('is charged for a count that ends in a later minute in that minute', async () => {
		await using limited = await limitedTo({ counting: 1000 });
		await limited.ask();
		const [request] = limited.handled;
		if (request === undefined) {
			throw new Error('The request should have been handled.');
		}
		limited.clock.now += 61_000;
		limited.budgets.charge(request, 'counting', 1000);
		await expect(limited.ask()).resolves.toStrictEqual([429, '60']);
	});

	it('is still charged for a request once it has closed the connection', async () => {
		await using limited = await limitedTo({ counting: 1000 });
		await limited.app.listen({ host: '127.0.0.1', port: 0 });
		const { port } = limited.app.server.address() as AddressInfo;
		const socket = connect(port, '127.0.0.1');
		socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n');
		await vi.waitFor(() => {
			expect(limited.handled).toHaveLength(1);
		});
		socket.destroy();
		const [request] = limited.handled;
		await vi.waitFor(() => {
			expect(request?.raw.socket.destroyed).toBe(true);
		});
		if (request !== undefined) {
			limited.budgets.charge(request, 'counting', 1000);
		}
		await expect(limited.ask('127.0.0.1')).resolves.toStrictEqual([429, '60']);
	});

	it('is the one a trusted proxy gives, and no one else', async () => {
		await using trusting = await limitedTo({ requests: 1 }, { trustProxy: ['172.18.0.0/16'] });
		// A proxy adds the address it was asked from after whatever the request already claimed.
		const first = trusting.ask('172.18.0.2', '/', forwarded('203.0.113.9, 192.0.2.1'));
		await expect(first).resolves.toStrictEqual([200, undefined]);
		const second = trusting.ask('172.18.0.2', '/', forwarded('203.0.113.8, 192.0.2.1'));
		await expect(second).resolves.toStrictEqual([429, '60']);
		const other = trusting.ask('172.18.0.2', '/', forwarded('192.0.2.2'));
		await expect(other).resolves.toStrictEqual([200, undefined]);
		await using wary = await limitedTo({ requests: 1 });
		await expect(wary.ask('192.0.2.1', '/', forwarded('203.0.113.9'))).resolves.toStrictEqual([
			200,
			undefined,
		]);
		await expect(wary.ask('192.0.2.1', '/', forwarded('203.0.113.8'))).resolves.toStrictEqual([
			429,
			'60',
		]);
	});

	it('is the proxy itself when the proxy gives something else, and one for everybody when nobody knows it', async () => {
		await using trusting = await limitedTo({ requests: 1 }, { trustProxy: ['172.18.0.0/16'] });
		await expect(trusting.ask('172.18.0.2', '/', forwarded('unknown'))).resolves.toStrictEqual([
			200,
			undefined,
		]);
		await expect(trusting.ask('172.18.0.2', '/', forwarded('_hidden'))).resolves.toStrictEqual([
			429,
			'60',
		]);
		await expect(trusting.ask('no address')).resolves.toStrictEqual([200, undefined]);
		await expect(trusting.ask('none either')).resolves.toStrictEqual([429, '60']);
	});

	it('is forgotten, the oldest first, once there are too many to keep', async () => {
		await using limited = await limitedTo({ requests: 1 });
		const ask = (number: number) =>
			limited.ask(`10.0.${String(number >> 8)}.${String(number & 0xff)}`);
		for (let number = 0; number < 10_000; number += 1) {
			await ask(number);
		}
		await expect(ask(0)).resolves.toStrictEqual([429, '60']);
		await ask(10_000);
		await expect(ask(1)).resolves.toStrictEqual([429, '60']);
		await expect(ask(0)).resolves.toStrictEqual([200, undefined]);
	});
});
