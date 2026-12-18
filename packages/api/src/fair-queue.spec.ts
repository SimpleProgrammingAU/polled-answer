// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { FairQueue } from './fair-queue.ts';

/** A queue of so many items for each owner, such as `a0` and `a1` for an `a` with two, each owner's added together. */
function queueOf(counts: Readonly<Record<string, number>>): FairQueue<string> {
	const queue = new FairQueue<string>();
	for (const [owner, count] of Object.entries(counts)) {
		for (let index = 0; index < count; index += 1) {
			queue.add(owner, `${owner}${String(index)}`);
		}
	}
	return queue;
}

/** Everything in a queue, in the order it gives it. */
function takeAll(queue: FairQueue<string>): string[] {
	const taken: string[] = [];
	for (let item = queue.take(); item !== undefined; item = queue.take()) {
		taken.push(item);
	}
	return taken;
}

describe('FairQueue', () => {
	it('lets owners take turns, each with the item that has waited longest', () => {
		expect(takeAll(queueOf({ a: 4, b: 1, c: 2 }))).toStrictEqual([
			'a0',
			'b0',
			'c0',
			'a1',
			'c1',
			'a2',
			'a3',
		]);
	});

	it('gives an owner who comes back a turn after everyone waiting', () => {
		const queue = queueOf({ a: 1, b: 2, c: 1 });
		expect(queue.take()).toBe('a0');
		queue.add('a', 'a1');
		expect(takeAll(queue)).toStrictEqual(['b0', 'c0', 'a1', 'b1']);
	});

	it('takes out an item that gives up, and says whether it was waiting', () => {
		const queue = queueOf({ a: 2, b: 1 });
		expect(queue.delete('a', 'a0')).toBe(true);
		expect(queue.delete('a', 'a0')).toBe(false);
		expect(queue.delete('b', 'b0')).toBe(true);
		expect(queue.delete('b', 'b0')).toBe(false);
		expect(queue.size).toBe(1);
		expect(takeAll(queue)).toStrictEqual(['a1']);
	});

	it.each([
		['nobody, when nothing waits', {}, 'a', undefined],
		['nobody, for the owner who has the most', { a: 5, b: 1 }, 'a', undefined],
		['nobody, when it would only swap places', { a: 2, b: 1 }, 'b', undefined],
		['nobody, when everyone has one', { a: 1, b: 1 }, 'c', undefined],
		['the newest of the owner who has the most', { a: 2, b: 4, c: 3 }, 'd', 'b3'],
		['the newest of theirs for an owner with some waiting', { a: 1, b: 3 }, 'a', 'b2'],
	])('makes room by giving up %s', (_, counts, owner, given) => {
		const queue = queueOf(counts);
		const before = queue.size;
		expect(queue.giveUpFor(owner)).toBe(given);
		expect(before - queue.size).toBe(given === undefined ? 0 : 1);
	});

	it('gives every item back once when it is cleared', () => {
		const queue = queueOf({ a: 2, b: 1 });
		expect(queue.clear()).toStrictEqual(['a0', 'a1', 'b0']);
		expect(queue.size).toBe(0);
		expect(queue.take()).toBeUndefined();
	});

	it('never lets an owner who keeps adding hold up another for more than a turn each', () => {
		fc.assert(
			fc.property(
				fc.integer({ min: 1, max: 30 }),
				fc.integer({ min: 1, max: 5 }),
				(many, others) => {
					const queue = queueOf({ greedy: many });
					for (let other = 0; other < others; other += 1) {
						queue.add(`other${String(other)}`, `other${String(other)}`);
					}
					const firstTurns = takeAll(queue).slice(0, others + 1);
					expect(firstTurns).toHaveLength(others + 1);
					expect(firstTurns.filter((item) => item.startsWith('greedy'))).toHaveLength(1);
				},
			),
		);
	});
});
