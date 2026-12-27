// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the sandbox's workers do, here in the spec's own thread. The routes' specs test it in real workers.

import { count, InvalidBallotError, InvalidInputError } from '@polledanswer/engine';
import type * as Engine from '@polledanswer/engine';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { countChances, countEach, countOnce, refusalOf } from './counting.ts';
import { sampleSizes, smallPoll } from './limits.ts';
import type { Rules } from './sandbox.ts';
import { lotOrder, named, options, polls, rankings } from './test-sandbox.ts';

// An error for the engine to throw under the Borda count, as a bug in it would, in place of counting.
const bug = vi.hoisted((): { error: Error | undefined } => ({ error: undefined }));

vi.mock('@polledanswer/engine', async (importOriginal) => {
	const engine = await importOriginal<typeof Engine>();
	return {
		...engine,
		count: (input: Parameters<typeof engine.count>[0]) => {
			if (bug.error !== undefined && input.rules.method === 'borda') {
				throw bug.error;
			}
			return engine.count(input);
		},
		chancesOf: (input: Parameters<typeof engine.chancesOf>[0]) => {
			if (bug.error !== undefined && input.rules.method === 'borda') {
				throw bug.error;
			}
			return engine.chancesOf(input);
		},
	};
});

afterEach(() => {
	bug.error = undefined;
});

const borda = polls['borda/1'].rules as Rules;
const schulze = polls['schulze/1'].rules as Rules;
const instantRunoff = polls['instant-runoff/1'].rules as Rules;

const tie = [['alice', 'bob'], 'carol'];

describe('refusalOf', () => {
	const ballot = new InvalidBallotError({
		index: 2,
		problems: [
			{ rule: 'repeat', path: '/1', message: 'Repeated.' },
			{ rule: 'marked', path: '', message: 'Too many.' },
		],
	});

	it('gives each rule an invalid ballot breaks, where it breaks it, wherever the rules are', () => {
		for (const refusal of [refusalOf(ballot), refusalOf(ballot, '/rules/1')]) {
			expect(refusal).toStrictEqual({
				message: 'A ballot is invalid.',
				details: [
					{ path: '/body/ballots/2/1', message: 'Repeated.' },
					{ path: '/body/ballots/2', message: 'Too many.' },
				],
			});
		}
	});

	it.each([
		['/rules/parameters/marked', undefined, '/body/rules/parameters/marked'],
		['/rules/parameters/marked', '/rules/3', '/body/rules/3/parameters/marked'],
		['/options/1', '/rules/3', '/body/options/1'],
		['/lotOrder', '/rules/3', '/body/lotOrder'],
	])('gives a mistake at %s, with the rules at %s, as %s', (at, rulesAt, place) => {
		const refusal = refusalOf(new InvalidInputError({ path: at, message: 'Wrong.' }), rulesAt);
		expect(refusal).toStrictEqual({
			message: "The request can't be counted.",
			details: [{ path: place, message: 'Wrong.' }],
		});
	});

	it("throws any other error again, as a bug's", () => {
		const bug = new RangeError('A count needs at least one option to elect.');
		expect(() => refusalOf(bug)).toThrow(bug);
	});
});

describe('countOnce', () => {
	it.each(Object.values(polls))(
		'gives what the engine does for $rules.method, under its spec version $rules.specVersion',
		({ rules, ballots }) => {
			const input = { rules: rules as Rules, options, ballots, lotOrder };
			expect(countOnce(input)).toStrictEqual({
				value: count(input as Parameters<typeof count>[0]),
			});
		},
	);

	it('gives why the engine refuses a count', () => {
		const input = { rules: instantRunoff, options, ballots: [['alice'], tie], lotOrder };
		expect(countOnce(input)).toMatchObject({
			refusal: { message: 'A ballot is invalid.', details: [{ path: '/body/ballots/1/0' }] },
		});
	});

	it("throws an error of the engine's own, which only a bug throws", () => {
		bug.error = new RangeError('A count needs at least one option to elect.');
		const input = { rules: borda, options, ballots: rankings, lotOrder };
		expect(() => countOnce(input)).toThrow(bug.error);
	});
});

describe('countEach', () => {
	it("gives each count's result, or why a ballot is invalid under its rules", () => {
		const rules = [schulze, instantRunoff, schulze];
		const input = { rules, options, ballots: [...rankings, tie], lotOrder };
		const counted = {
			method: 'schulze',
			attempt: { value: { result: { elected: ['alice'] } } },
		};
		const refused = {
			method: 'instant-runoff',
			specVersion: 1,
			attempt: { refusal: { message: 'A ballot is invalid.' } },
		};
		expect(countEach(input)).toMatchObject({ value: [counted, refused, counted] });
	});

	it.each(Object.values(polls))(
		'gives $rules.method the same result under any lot order, when it says that the lot order broke no tie',
		({ rules, ballots }) => {
			// Few enough ballots that ties are common, and each of them valid under the rules.
			const drawn = fc.array(fc.constantFrom(...ballots), { minLength: 1, maxLength: 6 });
			const anyOrder = fc.shuffledSubarray([...options], { minLength: options.length });
			const seen = new Set<boolean>();
			fc.assert(
				fc.property(drawn, anyOrder, anyOrder, (some, one, other) => {
					const valueUnder = (order: readonly string[]) => {
						const input = { rules: [rules as Rules], options, ballots: some };
						const attempt = countEach({ ...input, lotOrder: order });
						const first = 'value' in attempt ? attempt.value[0]?.attempt : undefined;
						return first !== undefined && 'value' in first ? first.value : undefined;
					};
					const value = valueUnder(one);
					seen.add(value?.lotOrderBrokeTie ?? true);
					expect(value).toBeDefined();
					if (value?.lotOrderBrokeTie === false) {
						expect(valueUnder(other)).toStrictEqual(value);
					}
				}),
				{ numRuns: 300 },
			);
			expect(seen).toStrictEqual(new Set([true, false]));
		},
	);

	it('refuses them all for a mistake in the rules, where those rules are in the request', () => {
		const rules = [schulze, { ...schulze, specVersion: 2 }];
		const input = { rules, options, ballots: rankings, lotOrder };
		expect(countEach(input)).toMatchObject({
			refusal: { details: [{ path: '/body/rules/1/specVersion' }] },
		});
	});

	it("throws an error of the engine's own in any of them, which only a bug throws", () => {
		bug.error = new RangeError('A count needs at least one option to elect.');
		const input = { rules: [schulze, borda], options, ballots: rankings, lotOrder };
		expect(() => countEach(input)).toThrow(bug.error);
	});
});

describe('countChances', () => {
	it("gives each option's chance", () => {
		const ballots = ['alice', 'bob'];
		const input = { rules: polls['plurality/1'].rules as Rules, options, ballots };
		expect(countChances(input)).toMatchObject({
			value: { chances: { alice: '1/2', bob: '1/2', carol: '0/1' }, exact: true },
		});
	});

	// Every option ties, with as many ballots as each of the others, so each of these turns on more orders than the sample holds.
	it.each([
		['as many options as a small poll has', smallPoll.options, 0, sampleSizes.small],
		['more options', smallPoll.options + 1, 0, sampleSizes.large],
		['as many ballots as a small poll has', 10, smallPoll.ballots, sampleSizes.small],
		['more ballots', 10, smallPoll.ballots + 10, sampleSizes.large],
	])('sizes its sample for a poll with %s', (_, optionCount, size, lotOrders) => {
		const ballots = Array.from({ length: size }, (__, index) => [String(index % optionCount)]);
		const input = { rules: instantRunoff, options: named(optionCount), ballots };
		expect(countChances(input)).toMatchObject({ value: { exact: false, lotOrders } });
	});

	it('gives why the engine refuses a count', () => {
		const input = { rules: instantRunoff, options, ballots: [['alice'], tie] };
		expect(countChances(input)).toMatchObject({
			refusal: { message: 'A ballot is invalid.', details: [{ path: '/body/ballots/1/0' }] },
		});
	});

	it("throws an error of the engine's own, which only a bug throws", () => {
		bug.error = new RangeError('A count needs at least one option to elect.');
		const input = { rules: borda, options, ballots: rankings };
		expect(() => countChances(input)).toThrow(bug.error);
	});
});
