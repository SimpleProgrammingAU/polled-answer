// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What counts a poll for the engine's tests: that it refuses a trace that breaks trace schema v1, and that it fills in the worked examples' options and lot order.

import { afterEach, describe, expect, it, vi } from 'vitest';

import { count, type Count, type PluralityRules } from '../src/count.ts';
import {
	countAndCheckTrace,
	countExample,
	exampleLotOrder,
	exampleOptions,
	fullPreferences,
	rankedExampleCounter,
	repeated,
} from './counting.ts';

vi.mock(import('../src/count.ts'), { spy: true });

const rules: PluralityRules = { method: 'plurality', specVersion: 1, parameters: {} };

afterEach(() => {
	vi.mocked(count).mockReset();
});

describe('countAndCheckTrace', () => {
	const input = {
		rules,
		options: ['alice', 'bob'],
		ballots: ['bob'],
		lotOrder: ['bob', 'alice'],
	};

	it('gives the count that the engine gives', () => {
		const counted = countAndCheckTrace(input);
		expect(counted).toStrictEqual(count(input));
		expect(counted.result.elected).toStrictEqual(['bob']);
	});

	it('refuses a count whose trace breaks trace schema v1, saying where', () => {
		const { result, trace } = count(input);
		const events = [{ type: 'OptionElected' }] as unknown as Count['trace']['events'];
		vi.mocked(count).mockReturnValueOnce({ result, trace: { ...trace, events } });
		expect(() => countAndCheckTrace(input)).toThrow(
			/^The trace breaks trace schema v1: .*data\/events\/0/v,
		);
	});

	it('throws what the engine throws', () => {
		expect(() => countAndCheckTrace({ ...input, ballots: ['erin'] })).toThrow(
			'The ballot at index 0 is invalid.',
		);
	});
});

describe('countExample', () => {
	it.each([
		['the worked examples’ options and lot order', {}, exampleOptions, exampleLotOrder],
		[
			'its own options, in the worked examples’ lot order',
			{ options: ['alice', 'bob'] },
			['alice', 'bob'],
			['bob', 'alice'],
		],
		[
			'its own options and lot order',
			{ options: ['erin', 'frank'], lotOrder: ['frank', 'erin'] },
			['erin', 'frank'],
			['frank', 'erin'],
		],
	])('counts a poll with %s', (_, poll, options, lotOrder) => {
		const { result } = countExample(rules, [], poll);
		// With no ballots, every option ties for first, and the lot order elects its first.
		expect(result.elected).toStrictEqual(lotOrder.slice(0, 1));
		expect(count).toHaveBeenCalledExactlyOnceWith({ rules, options, ballots: [], lotOrder });
	});
});

describe('rankedExampleCounter', () => {
	const counted = rankedExampleCounter({ method: 'borda', specVersion: 1 });

	it.each([
		['optional preferences and no equal rankings', {}, { min: 1, max: 'all' }, false],
		[
			'its own parameters',
			{ marked: fullPreferences, canRankEqually: true },
			{ min: 'all', max: 'all' },
			true,
		],
	] as const)('counts a poll with %s', (_, poll, marked, equalRankings) => {
		const ballots = [['carol', 'dave', 'alice', 'bob']];
		const { result } = counted(ballots, { ...poll, lotOrder: exampleOptions });
		expect(result.elected).toStrictEqual(['carol']);
		expect(count).toHaveBeenCalledExactlyOnceWith({
			rules: { method: 'borda', specVersion: 1, parameters: { marked, equalRankings } },
			options: exampleOptions,
			ballots,
			lotOrder: exampleOptions,
		});
	});

	it("counts a poll with the worked examples' own options and lot order", () => {
		// With no ballots, every option ties for first, and the lot order elects its first.
		expect(counted([]).result.elected).toStrictEqual(exampleLotOrder.slice(0, 1));
	});
});

describe('repeated', () => {
	it('writes a ballot as many times as it was cast', () => {
		expect(repeated(['alice'], 2)).toStrictEqual([['alice'], ['alice']]);
		expect(repeated('alice', 0)).toStrictEqual([]);
	});
});
