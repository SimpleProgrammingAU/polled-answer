// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import manifest from '../package.json' with { type: 'json' };
import { count, type CountInput, type PluralityRules, type Rules } from './count.ts';

const plurality: PluralityRules = { method: 'plurality', specVersion: 1, parameters: {} };

function pluralityCount(input: Partial<CountInput<PluralityRules>>): CountInput<PluralityRules> {
	return {
		rules: plurality,
		options: ['alice', 'bob', 'carol'],
		ballots: ['alice', 'bob', 'alice'],
		lotOrder: ['carol', 'bob', 'alice'],
		...input,
	};
}

describe('count', () => {
	it("declares a result that records the engine's version, as the trace's last event", () => {
		const { result, trace } = count(pluralityCount({}));
		expect(result).toStrictEqual({ engineVersion: manifest.version, elected: ['alice'] });
		expect(trace.events.at(-1)).toStrictEqual({ type: 'ResultDeclared', result });
	});

	it('elects the only option of a poll with one, with no tie-break', () => {
		const { trace } = count(
			pluralityCount({ options: ['alice'], ballots: [], lotOrder: ['alice'] }),
		);
		expect(trace.events.map(({ type }) => type)).toStrictEqual([
			'TotalsComputed',
			'OptionElected',
			'ResultDeclared',
		]);
	});

	it("writes the totals in the poll's order of its options, whatever its lot order", () => {
		const { trace } = count(pluralityCount({ options: ['carol', 'alice', 'bob'] }));
		expect(trace.events[0]).toStrictEqual({
			type: 'TotalsComputed',
			totals: { carol: '0', alice: '2', bob: '1' },
		});
		expect(Object.keys(trace.events[0] ?? {})).toStrictEqual(['type', 'totals']);
	});

	it.each([
		['no options', { options: [], ballots: [], lotOrder: [] }],
		[
			'an option twice',
			{ options: ['alice', 'bob', 'alice'], lotOrder: ['alice', 'bob', 'alice'] },
		],
		['a lot order missing an option', { lotOrder: ['carol', 'bob'] }],
		['a lot order with an option twice', { lotOrder: ['carol', 'bob', 'bob'] }],
		['a lot order with an option the poll lacks', { lotOrder: ['carol', 'bob', 'erin'] }],
		['a lot order with an option more', { lotOrder: ['carol', 'bob', 'alice', 'erin'] }],
		['a ballot that marks an option the poll lacks', { ballots: ['alice', 'erin'] }],
	])('refuses %s', (_, input: Partial<CountInput<PluralityRules>>) => {
		expect(() => count(pluralityCount(input))).toThrow(RangeError);
	});

	it.each([
		['a voting method', { method: 'borda', specVersion: 1, parameters: {} }],
		['a spec version', { method: 'plurality', specVersion: 2, parameters: {} }],
	])('refuses %s that the engine does not count', (_, rules) => {
		const input = { ...pluralityCount({}), rules: rules as unknown as Rules };
		expect(() => count(input)).toThrow(/^The engine counts no spec version \d of \w+\.$/v);
	});
});
