// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each address may ask of the API in a minute: how many requests, how long they're counted for, and how much they're answered with (docs/api-conventions.md, "Limits"; ADR 0018). An address is limited by what its requests cost as well as by how many it makes, since a class behind one address makes many cheap ones, where one caller needs only a few expensive ones to keep the server busy.

import { isIPv6 } from 'node:net';

import type { FastifyRequest } from 'fastify';
import fastifyPlugin from 'fastify-plugin';

import { ApiError } from './errors.ts';

/** The most that one address may use in a minute. */
export interface AddressLimits {
	/** Requests, refused ones included. */
	readonly requests: number;
	/** Time spent counting, in milliseconds, that of a count that's stopped included. */
	readonly counting: number;
	/** Bytes of answers, errors included. */
	readonly answers: number;
}

/** What an address has used in its current minute. */
interface Minute {
	/** When the minute ends, on the budgets' clock. */
	readonly endsAt: number;
	readonly used: Record<keyof AddressLimits, number>;
}

const minute = 60_000;

// How many addresses' minutes are kept. Past it, the oldest is forgotten, so that requests from very many addresses can't fill the memory.
const addressesKept = 10_000;

// An IPv6 address's eight groups, with the zeros that `::` stands for written out.
function groupsOf(address: string): string[] {
	const [before = '', after] = address.split('::', 2);
	const first = before === '' ? [] : before.split(':');
	if (after === undefined) {
		return first;
	}
	const last = after === '' ? [] : after.split(':');
	const zeros = Array.from({ length: 8 - first.length - last.length }, () => '0');
	return [...first, ...zeros, ...last];
}

// An IPv4 address, from the two groups that end an IPv6 one.
function dotted(high: string, low: string): string {
	const bits = Number.parseInt(high, 16) * 0x1_00_00 + Number.parseInt(low, 16);
	return [24, 16, 8, 0].map((shift) => String((bits >>> shift) & 0xff)).join('.');
}

/**
The addresses that share one budget: an IPv4 address alone, or the /64 that an IPv6 address is in, since a single home or device usually has a whole /64 to choose its addresses from.
@param ip - The address, as Node gives it.
@returns The IPv4 address, even when it's written inside an IPv6 one, as `::ffff:192.0.2.1` is, or the /64.
@example
```ts
sharedBy('2001:db8:1:2:3:4:5:6'); // '2001:db8:1:2::/64'
```
*/
export function sharedBy(ip: string): string {
	if (!isIPv6(ip)) {
		return ip;
	}
	// A URL's host is the address in its shortest form, whatever form it came in. It can't hold a zone, such as `%eth0`, which is this machine's name for a link.
	const { hostname } = new URL(`http://[${ip.replace(/%.*$/v, '')}]`);
	const groups = groupsOf(hostname.slice(1, -1));
	const [marker, high = '', low = ''] = groups.slice(5);
	const isMapped = marker === 'ffff' && groups.slice(0, 5).every((group) => group === '0');
	return isMapped ? dotted(high, low) : `${groups.slice(0, 4).join(':')}::/64`;
}

/**
Keeps what each address has used in its current minute, which starts with its first request and is forgotten once it ends. It's all in memory, so restarting the API forgets it.
@example
```ts
import Fastify from 'fastify';
const budgets = new AddressBudgets({ requests: 1, counting: 1000, answers: 1000 });
const app = Fastify();
app.get('/', (request) => budgets.takeRequest(request)?.code ?? 'allowed');
const first = await app.inject('/');
const second = await app.inject('/');
const answers = [first.body, second.body]; // ['allowed', 'rate_limited']
```
*/
export class AddressBudgets {
	readonly #limits: AddressLimits;
	readonly #now: () => number;
	// Each shared address's minute, in the order they started, and so in the order they end.
	readonly #minutes = new Map<string, Minute>();
	// Whose budget each request is charged to, from when it arrived, since a request whose connection has closed no longer knows its address.
	readonly #charged = new WeakMap<FastifyRequest, string>();

	/**
	Makes the budgets, all unused.
	@param limits - The most that one address may use in a minute.
	@param now - The clock, in milliseconds from any point. By default, one that only moves forward, whatever happens to the system's time.
	*/
	constructor(limits: AddressLimits, now: () => number = () => performance.now()) {
		this.#limits = limits;
		this.#now = now;
	}

	#minuteOf(request: FastifyRequest): Minute {
		const address = this.#charged.get(request) ?? sharedBy(request.ip);
		this.#charged.set(request, address);
		const now = this.#now();
		const current = this.#minutes.get(address);
		if (current !== undefined && now < current.endsAt) {
			return current;
		}
		const started: Minute = {
			endsAt: now + minute,
			used: { requests: 0, counting: 0, answers: 0 },
		};
		this.#minutes.delete(address);
		this.#forget(now);
		this.#minutes.set(address, started);
		return started;
	}

	// Forgets each minute that has ended, and the oldest one left when there are too many.
	#forget(now: number): void {
		for (const [address, { endsAt }] of this.#minutes) {
			if (now < endsAt && this.#minutes.size < addressesKept) {
				return;
			}
			this.#minutes.delete(address);
		}
	}

	#refusal(request: FastifyRequest, of: readonly (keyof AddressLimits)[]): ApiError | undefined {
		const { endsAt, used } = this.#minuteOf(request);
		const spent = of.find((each) => used[each] >= this.#limits[each]);
		if (spent === undefined) {
			return undefined;
		}
		const messages: Readonly<Record<keyof AddressLimits, string>> = {
			requests: `An address may make ${String(this.#limits.requests)} requests a minute.`,
			counting: `An address may use ${String(this.#limits.counting / 1000)} seconds of counting a minute.`,
			answers: `An address may be sent ${String(this.#limits.answers / 1024 / 1024)} MB of answers a minute.`,
		};
		return new ApiError('rate_limited', messages[spent], {
			retryAfter: Math.ceil((endsAt - this.#now()) / 1000),
		});
	}

	/**
	Charges a request to its address, unless the address has used up any of its budgets.
	@param request - The request, as it arrives.
	@returns The `rate_limited` to refuse it with, or nothing when it may go on.
	*/
	takeRequest(request: FastifyRequest): ApiError | undefined {
		const refusal = this.#refusal(request, ['requests', 'counting', 'answers']);
		if (refusal === undefined) {
			this.#minuteOf(request).used.requests += 1;
		}
		return refusal;
	}

	/**
	Checks whether a count may start, since its address can have used up what it may cost while the count waited for a worker.
	@param request - The request it's for, which {@link AddressBudgets.takeRequest} let go on.
	@returns The `rate_limited` to refuse it with, or nothing when it may start.
	*/
	refuseCount(request: FastifyRequest): ApiError | undefined {
		return this.#refusal(request, ['counting', 'answers']);
	}

	/**
	Charges what a request cost to its address, even when its connection has since closed.
	@param request - Whichever request cost it.
	@param what - Which budget to charge.
	@param amount - How much: milliseconds of counting, or bytes of answers.
	*/
	charge(request: FastifyRequest, what: 'counting' | 'answers', amount: number): void {
		this.#minuteOf(request).used[what] += amount;
	}
}

/** What {@link addressLimiter} takes when it's registered. */
export interface AddressLimiterOptions {
	/** What it keeps each address to. */
	readonly budgets: AddressBudgets;
}

/**
Keeps every route of the context it's registered in, and of those within it, to each address's budgets: it refuses a request, before its body is read, once its address has used any of them up, and charges the address for each request and answer. Whatever counts charges the address for that.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
await app.register(addressLimiter, { budgets: new AddressBudgets({ requests: 120, counting: 10_000, answers: 20_971_520 }) });
```
*/
export const addressLimiter = fastifyPlugin<AddressLimiterOptions>(
	(app, { budgets }, done) => {
		app.addHook('onRequest', (request, _reply, next) => {
			next(budgets.takeRequest(request));
		});
		app.addHook('onSend', (request, _reply, payload, next) => {
			// Every answer is JSON text, but for one with no body.
			const bytes = typeof payload === 'string' ? Buffer.byteLength(payload) : 0;
			budgets.charge(request, 'answers', bytes);
			next();
		});
		done();
	},
	{ name: 'address-limiter' },
);
