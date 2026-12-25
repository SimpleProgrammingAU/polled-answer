// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Drawing a lot order, checked against tie-break framework version 1's worked example (docs/methods/tie-breaks/1.md, "Worked example").

import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { drawLotOrder, lotOrderFrom, sampleLotOrders } from './lot-order.ts';

// The worked example's seed and options.
const seed = Uint8Array.fromHex('000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f');
const options = ['alice', 'bob', 'carol', 'dave'];

describe('lotOrderFrom', () => {
	it("gives the worked example's lot order, whatever order the options come in", () => {
		expect(lotOrderFrom(seed, options)).toStrictEqual(['bob', 'alice', 'carol', 'dave']);
		expect(lotOrderFrom(seed, options.toReversed())).toStrictEqual([
			'bob',
			'alice',
			'carol',
			'dave',
		]);
	});

	it("hashes each identifier's UTF-8 bytes after the seed", () => {
		const option = 'zoë';
		const lot = createHash('sha256')
			.update(Buffer.concat([seed, Buffer.from(option, 'utf8')]))
			.digest('hex');
		// alice's lot, from the worked example, is 3dd3…, so an option whose lot is lower comes first.
		const isFirst = lot < '3dd374340e1f0a5cf4070894c82b9e7253298c0c7be70a7f3a03f024c1dfea17';
		expect(lotOrderFrom(seed, ['alice', option])[0]).toBe(isFirst ? option : 'alice');
	});

	it('compares the identifiers of options whose lots are the same, as one given twice has', () => {
		// Two different identifiers with the same lot would take a collision in SHA-256.
		const order = lotOrderFrom(seed, ['b', 'a', 'b']);
		expect(order.filter((option) => option === 'b')).toHaveLength(2);
		expect(order.lastIndexOf('b') - order.indexOf('b')).toBe(1);
	});

	it.each([31, 33])('refuses a seed of %i bytes', (length) => {
		expect(() => lotOrderFrom(new Uint8Array(length), options)).toThrow(
			`A seed is 32 bytes, not ${String(length)}.`,
		);
	});
});

describe('sampleLotOrders', () => {
	it('draws each lot order from its place in the sample, as a seed of 32 bytes', () => {
		const sample = sampleLotOrders(options, 300);
		expect(sample).toHaveLength(300);
		const seeds = ['00'.repeat(32), `${'00'.repeat(31)}01`, `${'00'.repeat(30)}012b`];
		for (const [index, place] of [0, 1, 299].entries()) {
			const placed = Uint8Array.fromHex(seeds[index] ?? '');
			expect(sample[place]).toStrictEqual(lotOrderFrom(placed, options));
		}
	});

	it('draws every order of the options about as often as any other', () => {
		const drawn = new Map<string, number>();
		for (const lotOrder of sampleLotOrders(['alice', 'bob', 'carol'], 6000)) {
			const order = lotOrder.join(',');
			drawn.set(order, (drawn.get(order) ?? 0) + 1);
		}
		expect(drawn.size).toBe(6);
		// About 1000 each. One further than 150 away would be 5 standard deviations out.
		for (const times of drawn.values()) {
			expect(Math.abs(times - 1000)).toBeLessThan(150);
		}
	});
});

describe('drawLotOrder', () => {
	it('gives every option once', () => {
		const drawn = drawLotOrder(options);
		expect(drawn).toHaveLength(options.length);
		expect(new Set(drawn)).toStrictEqual(new Set(options));
	});

	it('draws a new seed each time', () => {
		// Twenty options have 20! orders, so twenty draws that all agree would be a broken draw.
		const many = Array.from({ length: 20 }, (_, index) => `option-${String(index)}`);
		const draws = new Set(Array.from({ length: 20 }, () => drawLotOrder(many).join(',')));
		expect(draws.size).toBeGreaterThan(1);
	});
});
