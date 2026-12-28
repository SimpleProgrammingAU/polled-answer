// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { afterEach, describe, expect, it, vi } from 'vitest';

import { lotOrderFor, randomBelow } from './lot-order.ts';

afterEach(() => {
	vi.restoreAllMocks();
});

function drawing(...draws: readonly number[]): void {
	const left = draws.values();
	vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
		(array as unknown as Uint32Array).set(left.take(1).toArray());
		return array;
	});
}

describe('randomBelow', () => {
	it('gives every number, and none past the last', () => {
		const drawn = new Set(Array.from({ length: 500 }, () => randomBelow(3)));
		expect([...drawn].toSorted((a, b) => a - b)).toEqual([0, 1, 2]);
	});

	it('draws again when a draw would make some numbers likelier than others', () => {
		// 2 ** 32 is one more than a multiple of 3, so the very last draw is one too many for 0.
		drawing(2 ** 32 - 1, 2 ** 32 - 2);
		expect(randomBelow(3)).toBe(2);
	});
});

describe('lotOrderFor', () => {
	it('draws every order as often as the others', () => {
		const orders = [0, 1].flatMap((second) => {
			return [0, 1, 2].map((third) => {
				const picks = [0, second, third];
				return lotOrderFor(['1', '2', '3'], [], (count) => picks[count - 1] ?? 0).join('');
			});
		});
		expect(new Set(orders)).toEqual(new Set(['123', '132', '213', '231', '312', '321']));
	});

	it('keeps the order of the options that are still there', () => {
		expect(lotOrderFor(['1', '2', '3'], ['3', '4', '1', '2'])).toEqual(['3', '1', '2']);
	});

	it('puts a new option anywhere, the end included', () => {
		const pick = vi.fn((count: number) => count - 1);
		expect(lotOrderFor(['1', '2', '3'], ['2', '1'], pick)).toEqual(['2', '1', '3']);
		expect(pick.mock.calls).toEqual([[3]]);
	});
});
