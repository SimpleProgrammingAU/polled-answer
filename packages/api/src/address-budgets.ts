// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each address may ask of the API in a minute: how many requests, how long they're counted for, and how much they're answered with (docs/api-conventions.md, "Limits"; ADR 0018). An address is limited by what its requests cost as well as by how many it makes, since a class behind one address makes many cheap ones, where one caller needs only a few expensive ones to keep the server busy.

import { isIPv4, isIPv6 } from 'node:net';

import type { FastifyRequest } from 'fastify';
import fastifyPlugin from 'fastify-plugin';

import { ApiError } from './errors.ts';

/**
The most that one address may use in a minute.
@since 0.2.0
*/
export interface AddressLimits {
	/** Requests, including any refused for another reason. */
	readonly requests: number;
	/** Time spent counting, in milliseconds, that of a count that's stopped included. */
	readonly counting: number;
	/** Bytes of answers, errors included. */
	readonly answers: number;
}

/**
Says what an address may use in a minute.
@param limits - The most of each.
@returns Each limit, in words that follow "an address may", such as `make 120 requests`.
@example
```ts
const { answers } = allowancesOf({ requests: 120, counting: 10_000, answers: 20_971_520 }); // 'be sent 20 MB of answers'
```
@since 0.2.0
*/
export function allowancesOf(limits: AddressLimits): Readonly<Record<keyof AddressLimits, string>> {
	return {
		requests: `make ${String(limits.requests)} requests`,
		counting: `use ${String(limits.counting / 1000)} seconds of counting`,
		answers: `be sent ${String(limits.answers / 1024 / 1024)} MB of answers`,
	};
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

// An address as a proxy may write it in `X-Forwarded-For`, with the port it was asked from: `192.0.2.1:8080`, or `[2001:db8::1]:8080`.
const withPort = /^(?:(?<v4>[\d.]+):\d+|\[(?<v6>[^\]]+)\](?::\d+)?)$/v;

/**
The addresses that share one budget: an IPv4 address alone, or the /64 that an IPv6 address is in, since a single home or device usually has a whole /64 to choose its addresses from.
@param from - The address, as Node gives it, or as a proxy does, which may add a port.
@returns The IPv4 address, even when it's written inside an IPv6 one, as `::ffff:192.0.2.1` is, or the /64, or nothing when it isn't an address.
@example
```ts
budgetKeyOf('2001:db8:1:2:3:4:5:6'); // '2001:db8:1:2::/64'
```
@since 0.2.0
*/
export function budgetKeyOf(from: string): string | undefined {
	const { v4, v6 } = withPort.exec(from)?.groups ?? {};
	const ip = v4 ?? v6 ?? from;
	if (isIPv4(ip)) {
		return ip;
	}
	if (!isIPv6(ip)) {
		return undefined;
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
app.get('/', (request) => budgets.admitRequest(request)?.code ?? 'allowed');
const first = await app.inject('/');
const second = await app.inject('/');
const answers = [first.body, second.body]; // ['allowed', 'rate_limited']
```
@since 0.2.0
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
		const address = this.addressOf(request);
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
		const allowance = allowancesOf(this.#limits)[spent];
		return new ApiError('rate_limited', `An address may ${allowance} a minute.`, {
			retryAfter: Math.ceil((endsAt - this.#now()) / 1000),
		});
	}

	/**
	Says whose budgets a request is charged to.
	@param request - The request, whose connection may since have closed, if this was asked as it arrived.
	@returns The address, or the /64 that shares its budgets, as {@link budgetKeyOf} gives it.
	*/
	addressOf(request: FastifyRequest): string {
		const address =
			this.#charged.get(request) ??
			budgetKeyOf(request.ip) ??
			// A trusted proxy gave something else, so its own address is charged, or one for everybody whose address nobody knows.
			budgetKeyOf(String(request.socket.remoteAddress)) ??
			'unknown';
		this.#charged.set(request, address);
		return address;
	}

	/**
	Charges a request to its address, unless the address has used up any of its budgets.
	@param request - The request, as it arrives.
	@returns The `rate_limited` to refuse it with, or nothing when it may go on.
	*/
	admitRequest(request: FastifyRequest): ApiError | undefined {
		const refusal = this.#refusal(request, ['requests', 'counting', 'answers']);
		if (refusal === undefined) {
			this.#minuteOf(request).used.requests += 1;
		}
		return refusal;
	}

	/**
	Checks whether a count may start, since its address can have used up what it may cost while the count waited for a worker.
	@param request - The request it's for, which {@link AddressBudgets.admitRequest} let go on.
	@returns The `rate_limited` to refuse it with, or nothing when it may start.
	*/
	admitCount(request: FastifyRequest): ApiError | undefined {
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

/**
What {@link addressLimiter} takes when it's registered.
@since 0.2.0
*/
export interface AddressLimiterOptions {
	/** What it keeps each address to. */
	readonly budgets: AddressBudgets;
	/** The one route it leaves out, by its URL, such as one that monitoring asks for. */
	readonly except?: string;
}

/**
Keeps an app to each address's budgets: it refuses a request, before its body is read, once its address has used any of them up, and charges the address for each request and answer. That includes a request for a route that doesn't exist, whose body Fastify would read before saying so. Whatever counts charges the address for that. It sets the app's own hooks, rather than those of a context of its own.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
await app.register(addressLimiter, { budgets: new AddressBudgets({ requests: 120, counting: 10_000, answers: 20_971_520 }) });
```
@since 0.2.0
*/
export const addressLimiter = fastifyPlugin<AddressLimiterOptions>(
	(app, { budgets, except }, done) => {
		const isLimited = ({ routeOptions }: FastifyRequest): boolean =>
			except === undefined || routeOptions.url !== except;
		app.addHook('onRequest', (request, _reply, next) => {
			next(isLimited(request) ? budgets.admitRequest(request) : undefined);
		});
		app.addHook('onSend', (request, _reply, payload, next) => {
			// Every answer is JSON text, but for one with no body.
			if (typeof payload === 'string' && isLimited(request)) {
				budgets.charge(request, 'answers', Buffer.byteLength(payload));
			}
			next();
		});
		done();
	},
	{ name: 'address-limiter' },
);
