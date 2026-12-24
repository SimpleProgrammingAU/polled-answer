// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import manifest from '../package.json' with { type: 'json' };
import {
	checkBallot,
	count,
	InvalidBallotError,
	InvalidInputError,
	type ApprovalRules,
	type CountInput,
	type InstantRunoffRules,
	type PluralityRules,
	type RangeValue,
	type Rules,
	type ScoredBallot,
	type ScoreRules,
} from './count.ts';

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

	it.each([
		['the poll lists them', ['carol', 'alice', 'bob'], '{"carol":"0","alice":"0","bob":"0"}'],
		[
			'the poll lists them, but array indices first',
			['carol', '1', 'alice'],
			'{"1":"0","carol":"0","alice":"0"}',
		],
	])('lists the totals in the order %s, whatever the lot order', (_, options, written) => {
		const { trace } = count(
			pluralityCount({ options, ballots: [], lotOrder: options.toReversed() }),
		);
		expect(JSON.stringify(trace.events[0])).toBe(
			`{"type":"TotalsComputed","totals":${written}}`,
		);
	});

	it.each([
		['no options', { options: [], ballots: [], lotOrder: [] }, '/options'],
		[
			'an option twice',
			{ options: ['alice', 'bob', 'alice'], lotOrder: ['alice', 'bob', 'alice'] },
			'/options/2',
		],
		['a lot order missing an option', { lotOrder: ['carol', 'bob'] }, '/lotOrder'],
		['a lot order with an option twice', { lotOrder: ['carol', 'bob', 'bob'] }, '/lotOrder/2'],
		[
			'a lot order with an option the poll lacks',
			{ lotOrder: ['carol', 'erin', 'bob'] },
			'/lotOrder/1',
		],
		[
			'a lot order with an option more',
			{ lotOrder: ['carol', 'bob', 'alice', 'erin'] },
			'/lotOrder/3',
		],
		[
			'a ballot that marks an option the poll lacks',
			{ ballots: ['alice', 'erin'] },
			'/ballots/1',
		],
		[
			'an empty identifier',
			{ options: ['alice', '', 'carol'], ballots: [], lotOrder: ['alice', '', 'carol'] },
			'/options/1',
		],
		[
			'an identifier that is not a string',
			{
				options: ['bob', 1] as unknown as string[],
				ballots: [],
				lotOrder: ['bob', 1] as unknown as string[],
			},
			'/options/1',
		],
		[
			'an identifier that is not a string, before an option twice',
			{
				options: ['bob', 'bob', 1] as unknown as string[],
				ballots: [],
				lotOrder: ['bob', 'bob', 1] as unknown as string[],
			},
			'/options/1',
		],
	])('refuses %s, at %s', (_, input: Partial<CountInput<PluralityRules>>, path) => {
		expect(() => count(pluralityCount(input))).toThrow(expect.objectContaining({ path }));
		expect(() => count(pluralityCount(input))).toThrow(InvalidInputError);
	});

	it('refuses an Approval ballot that selects an option twice, rather than counting it once', () => {
		const approval: ApprovalRules = {
			method: 'approval',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' } },
		};
		const options = ['alice', 'bob'];
		expect(() =>
			count({ rules: approval, options, ballots: [['alice', 'alice']], lotOrder: options }),
		).toThrow(RangeError);
	});

	describe('a Score count', () => {
		const options = ['alice', 'bob'];

		function scoreCount(
			ballots: readonly ScoredBallot[],
			scale: RangeValue,
		): CountInput<ScoreRules> {
			return {
				rules: {
					method: 'score',
					specVersion: 1,
					parameters: { marked: { min: 1, max: 'all' }, scale },
				},
				options,
				ballots,
				lotOrder: options,
			};
		}

		it.each([
			['a score that is a string', [{ alice: '5' }], { min: 0, max: 5 }],
			[
				'a score that is null',
				[JSON.parse('{ "alice": null }') as unknown],
				{ min: 0, max: 5 },
			],
			['a scale whose min is a string', [{ alice: 5 }], { min: '-2', max: 5 }],
		])('refuses %s, though BigInt would take it', (_, ballots, scale) => {
			const input = scoreCount(
				ballots as unknown as ScoredBallot[],
				scale as unknown as RangeValue,
			);
			expect(() => count(input)).toThrow(RangeError);
		});

		it('refuses a score that is undefined or null, whichever comes first', () => {
			// Two ballots with one key, since JSON writes both scores as null.
			const undefinedScore = { bob: 1, alice: undefined };
			const nullScore = JSON.parse('{ "bob": 1, "alice": null }') as unknown;
			for (const ballots of [
				[undefinedScore, nullScore],
				[nullScore, undefinedScore],
			]) {
				const input = scoreCount(ballots as unknown as ScoredBallot[], { min: 0, max: 5 });
				expect(() => count(input)).toThrow(RangeError);
			}
		});
	});

	it.each([
		[
			'a voting method',
			{ method: 'sortition', specVersion: 1, parameters: {} },
			'/rules/method',
		],
		[
			'a spec version',
			{ method: 'plurality', specVersion: 2, parameters: {} },
			'/rules/specVersion',
		],
		[
			'a spec version written as a string',
			{ method: 'plurality', specVersion: '1', parameters: {} },
			'/rules/specVersion',
		],
	])('refuses %s that the engine does not count, at %s', (_, rules, path) => {
		const input = { ...pluralityCount({}), rules: rules as unknown as Rules };
		expect(() => count(input)).toThrow(
			/^The engine counts no spec version (?:(?:\d|"\d") )?of \w+\.$/v,
		);
		expect(() => count(input)).toThrow(expect.objectContaining({ path }));
	});

	it('checks every ballot before counting, and fails on the first that is invalid, saying why', () => {
		const ballots = ['alice', 'erin', ['bob']] as unknown as string[];
		let thrown: unknown;
		try {
			count(pluralityCount({ ballots }));
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(InvalidBallotError);
		expect(thrown).toBeInstanceOf(InvalidInputError);
		expect(thrown).toBeInstanceOf(RangeError);
		const problem = {
			rule: 'option',
			path: '',
			message: '"erin" isn\'t one of the poll\'s options.',
		};
		expect(thrown).toMatchObject({
			name: 'InvalidBallotError',
			message: `The ballot at index 1 is invalid. ${problem.message}`,
			path: '/ballots/1',
			index: 1,
			problems: [problem],
		});
	});

	it('refuses ballots in a Map, rather than counting its entries', () => {
		const ballots = new Map([
			[0, 'alice'],
			[1, 'alice'],
		]) as unknown as string[];
		expect(() => count(pluralityCount({ ballots }))).toThrow(
			expect.objectContaining({ name: 'InvalidInputError', path: '/ballots' }),
		);
	});

	it('fails on a Score ballot with a score above the scale, at that score', () => {
		const rules: ScoreRules = {
			method: 'score',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' }, scale: { min: 0, max: 5 } },
		};
		const options = ['alice', 'bob', 'carol', 'dave'];
		expect(() => count({ rules, options, ballots: [{ alice: 6 }], lotOrder: options })).toThrow(
			expect.objectContaining({
				index: 0,
				problems: [
					{
						rule: 'score',
						path: '/alice',
						message: '"alice"\'s score, 6, is above the scale, which ends at 5.',
					},
				],
			}),
		);
	});

	describe('an Instant-runoff count', () => {
		const instantRunoff: InstantRunoffRules = {
			method: 'instant-runoff',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' } },
		};
		const options = ['alice', 'bob', 'carol'];

		it('fails on a ballot that ranks options equally, since its spec version fixes equalRankings at false', () => {
			const ballots = [['carol'], ['carol', ['alice', 'bob']]];
			expect(() =>
				count({ rules: instantRunoff, options, ballots, lotOrder: options }),
			).toThrow(
				expect.objectContaining({
					index: 1,
					problems: [
						{
							rule: 'equal-rankings',
							path: '/1',
							message:
								"It ranks options equally, which the poll's rules don't allow.",
						},
					],
				}),
			);
		});

		it('refuses a poll whose rules set equalRankings, which its spec version fixes', () => {
			const rules = {
				...instantRunoff,
				parameters: { ...instantRunoff.parameters, equalRankings: true },
			};
			expect(() => count({ rules, options, ballots: [], lotOrder: options })).toThrow(
				new InvalidInputError({
					path: '/rules/parameters/equalRankings',
					message:
						"The poll's spec version fixes equalRankings, so the poll's rules don't set it.",
				}),
			);
		});
	});

	it('refuses parameters that its spec version does not take', () => {
		const rules = { ...plurality, parameters: { marked: { min: 1, max: 'all' } } };
		expect(() => count(pluralityCount({ rules: rules as unknown as PluralityRules }))).toThrow(
			expect.objectContaining({
				path: '/rules/parameters/marked',
				message:
					'A single-choice ballot takes no parameter "marked", and the poll\'s spec version adds none of that name.',
			}),
		);
	});
});

describe('checkBallot', () => {
	const score: ScoreRules = {
		method: 'score',
		specVersion: 1,
		parameters: { marked: { min: 1, max: 'all' }, scale: { min: 0, max: 5 } },
	};
	const options = ['alice', 'bob'];

	it('gives no problem for a valid ballot', () => {
		expect(checkBallot({ rules: score, options, ballot: { alice: 5 } })).toStrictEqual([]);
	});

	it('gives every rule an invalid ballot breaks, each where it breaks it', () => {
		const ballot = JSON.parse('{ "alice": 6, "erin": 2 }') as unknown;
		expect(checkBallot({ rules: score, options, ballot })).toStrictEqual([
			{
				rule: 'score',
				path: '/alice',
				message: '"alice"\'s score, 6, is above the scale, which ends at 5.',
			},
			{ rule: 'option', path: '/erin', message: '"erin" isn\'t one of the poll\'s options.' },
		]);
	});

	it.each([
		['no options', score, [], '/options'],
		['an option twice', score, ['alice', 'alice'], '/options/1'],
		['an empty identifier', score, ['alice', ''], '/options/1'],
		[
			'a voting method the engine does not count',
			{ ...score, method: 'sortition' },
			options,
			'/rules/method',
		],
		[
			'parameters that leave one out',
			{ ...score, parameters: { marked: { min: 1, max: 'all' } } },
			options,
			'/rules/parameters/scale',
		],
	])('refuses a poll with %s, at %s', (_, rules, pollOptions, path) => {
		const input = { rules: rules as unknown as Rules, options: pollOptions, ballot: {} };
		expect(() => checkBallot(input)).toThrow(InvalidInputError);
		expect(() => checkBallot(input)).toThrow(expect.objectContaining({ path }));
	});
});
