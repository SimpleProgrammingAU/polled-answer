// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Each option's chance, in polls small enough to work out by hand. properties/chances.spec.ts checks it against a count under every lot order, for each spec version.

import { describe, expect, it } from 'vitest';

import manifest from '../package.json' with { type: 'json' };
import {
	exampleLotOrder,
	exampleOptions,
	fullPreferences,
	optionalPreferences,
	repeated,
} from '../testing/counting.ts';
import {
	chancesOf,
	InvalidBallotError,
	InvalidInputError,
	type AustralianSenateStvRules,
	type CopelandRules,
	type InstantRunoffRules,
	type RankedPairsRules,
} from './count.ts';

const instantRunoff: InstantRunoffRules = {
	method: 'instant-runoff',
	specVersion: 1,
	parameters: { marked: optionalPreferences },
};
const copeland: CopelandRules = {
	method: 'copeland',
	specVersion: 1,
	parameters: { marked: optionalPreferences, equalRankings: false },
};
const rankedPairs: RankedPairsRules = {
	method: 'ranked-pairs',
	specVersion: 1,
	parameters: { marked: fullPreferences, equalRankings: false },
};

// Australian Senate STV's rules, for a poll with so many seats.
function senateFor(seats: number): AustralianSenateStvRules {
	return {
		method: 'au-stv-senate',
		specVersion: 1,
		parameters: { marked: optionalPreferences, seats },
	};
}

// A sample that holds one lot order so many times, for polls whose chances don't come from it.
function sampleOf(size: number, lotOrder = exampleLotOrder): (readonly string[])[] {
	return repeated(lotOrder, size);
}

describe('chancesOf', () => {
	it('gives a chance of 1/1 to an option elected with no tie, with the engine version that counted it', () => {
		const ballots = [['carol'], ['carol', 'alice'], ['bob']];
		const input = { rules: instantRunoff, options: exampleOptions, ballots };
		expect(chancesOf({ ...input, sample: sampleOf(1) })).toStrictEqual({
			engineVersion: manifest.version,
			chances: { alice: '0/1', bob: '0/1', carol: '1/1', dave: '0/1' },
			exact: true,
		});
	});

	it('shares a tie for first equally, however many options tie and however small the sample', () => {
		const options = Array.from({ length: 50 }, (_, index) => `option-${String(index)}`);
		const input = { rules: copeland, options, ballots: [], sample: [options] };
		const { chances, exact } = chancesOf(input);
		expect(exact).toBe(true);
		expect(new Set(Object.values(chances))).toStrictEqual(new Set(['1/50']));
	});

	// `alice` has no ballots, so is eliminated first. Then the other three tie. Eliminating `dave`
	// elects `carol`, and eliminating `carol` elects `bob`. Eliminating `bob` leaves `carol` and
	// `dave` tied, and each is ahead of the other in half of those lot orders.
	it('follows each way a tie for last can go, through the ties that come after it', () => {
		const ballots = [
			['dave', 'carol', 'bob', 'alice'],
			['carol', 'bob', 'dave', 'alice'],
			['bob'],
		];
		const input = { rules: instantRunoff, options: exampleOptions, ballots };
		expect(chancesOf({ ...input, sample: sampleOf(6) })).toMatchObject({
			chances: { alice: '0/1', bob: '1/3', carol: '1/2', dave: '1/6' },
			exact: true,
		});
	});

	// Ranked Pairs' worked example of the same name, whose cycle each of the three can win.
	it('covers equally strong defeats, whose order decides which option is elected with no tie for first', () => {
		const ballots = [
			['alice', 'bob', 'carol', 'dave'],
			['bob', 'carol', 'alice', 'dave'],
			['carol', 'alice', 'bob', 'dave'],
		];
		const input = { rules: rankedPairs, options: exampleOptions, ballots };
		expect(chancesOf({ ...input, sample: sampleOf(6) })).toMatchObject({
			chances: { alice: '1/3', bob: '1/3', carol: '1/3', dave: '0/1' },
			exact: true,
		});
	});

	// `alice` and `carol` tie for exclusion. Excluding `alice` elects `bob`. Excluding `carol` leaves
	// `alice` tied with `bob` for the seat, with `alice` ahead of `carol` already, so `bob` is ahead of
	// both in only 1 of those 3 lot orders.
	it('weighs a last tie between an option already ahead in one tie and another by how many lot orders each wins', () => {
		const rules = senateFor(1);
		const options = ['alice', 'bob', 'carol'];
		const ballots = [['bob', 'alice'], ['alice'], ['carol', 'alice'], ['bob', 'carol']];
		expect(chancesOf({ rules, options, ballots, sample: [options, options] })).toMatchObject({
			chances: { alice: '1/3', bob: '2/3', carol: '0/1' },
			exact: true,
		});
	});

	// `alice` reaches the quota. The other three have no votes, so the last of them in the lot order
	// is excluded, and the first is elected to the last seat.
	it('gives each option its own chance of any seat, when a poll fills several', () => {
		const input = { rules: senateFor(2), options: exampleOptions, ballots: [['alice']] };
		expect(chancesOf({ ...input, sample: sampleOf(6) })).toMatchObject({
			chances: { alice: '1/1', bob: '1/3', carol: '1/3', dave: '1/3' },
			exact: true,
		});
	});

	// `alice` and `bob` reach the quota together, with no surplus, so the lot order only says which was
	// elected first. The other two tie for the last seat. A sample of one lot order would never follow
	// the first tie both ways.
	it('ignores a tie that settles only the order of election', () => {
		const ballots = [
			...repeated(['alice'], 3),
			...repeated(['bob'], 3),
			...repeated(['carol'], 1),
			...repeated(['dave'], 1),
		];
		const input = { rules: senateFor(3), options: exampleOptions, ballots };
		expect(chancesOf({ ...input, sample: sampleOf(1) })).toMatchObject({
			chances: { alice: '1/1', bob: '1/1', carol: '1/2', dave: '1/2' },
			exact: true,
		});
	});

	// No ballot ranks `carol` or `dave` first, so both are eliminated before `erin`, whose ballot then
	// gives `alice` a majority. A sample of one lot order would never follow their tie both ways.
	it('ignores a tie between options that are all eliminated in a row, with no ballots to transfer', () => {
		const ballots = [...repeated(['alice'], 3), ...repeated(['bob'], 2), ['erin', 'alice']];
		const options = [...exampleOptions, 'erin'];
		const input = { rules: instantRunoff, options, ballots };
		expect(chancesOf({ ...input, sample: [options] })).toMatchObject({
			chances: { alice: '1/1', bob: '0/1', carol: '0/1', dave: '0/1', erin: '0/1' },
			exact: true,
		});
	});

	// Once `erin` is eliminated, the others all have 4 ballots. `carol` and `dave` had only 3 in round 1,
	// but neither was last alone, so the lot order eliminates any of the four. The chances here are
	// from a count under each of the 120 lot orders.
	it('lets the lot order choose among every option of a tie for last that no earlier round breaks', () => {
		const ballots = [
			...repeated(['alice'], 4),
			...repeated(['bob'], 4),
			...repeated(['carol', 'alice'], 3),
			...repeated(['dave', 'bob'], 3),
			['erin', 'carol'],
			['erin', 'dave'],
		];
		const options = [...exampleOptions, 'erin'];
		const input = { rules: instantRunoff, options, ballots };
		expect(chancesOf({ ...input, sample: repeated(options, 24) })).toMatchObject({
			chances: { alice: '5/12', bob: '5/12', carol: '1/12', dave: '1/12', erin: '0/1' },
			exact: true,
		});
	});

	// The quota is 2, so `bob` and `dave`, with 3 votes each, both have a surplus, and the first
	// elected has its surplus transferred first. When that's `bob`, `alice` reaches the quota, so
	// each of `dave`'s ballots goes to `carol`, whose 1 vote wins the last seat over `erin`. When it's
	// `dave`, one of its ballots goes to `alice`, and `carol`'s share of the rest rounds down to 0, so
	// `carol` ties with `erin`.
	it('follows the order of election when surpluses are transferred in it', () => {
		const ballots = [
			['bob', 'alice'],
			['bob', 'alice', 'carol'],
			['bob', 'alice', 'carol'],
			['dave', 'carol'],
			['dave', 'carol', 'erin', 'alice'],
			['dave', 'alice', 'carol', 'erin'],
			['alice', 'dave'],
		];
		const options = [...exampleOptions, 'erin'];
		const input = { rules: senateFor(4), options, ballots };
		expect(chancesOf({ ...input, sample: [options, options] })).toMatchObject({
			chances: { alice: '1/1', bob: '1/1', carol: '3/4', dave: '1/1', erin: '1/4' },
			exact: true,
		});
	});

	// With no ballots, instant-runoff elects the first option in the lot order, once it has eliminated
	// the others one by one, so the count turns on the order of all three options, which have 6.
	it('counts under the sample only when a count turns on options with more orders than it holds', () => {
		const options = ['alice', 'bob', 'carol'];
		const input = { rules: instantRunoff, options, ballots: [] };
		const sample = [...sampleOf(4, ['bob', 'alice', 'carol']), ['alice', 'bob', 'carol']];
		expect(chancesOf({ ...input, sample })).toStrictEqual({
			engineVersion: manifest.version,
			chances: { alice: '1/5', bob: '4/5', carol: '0/1' },
			exact: false,
			lotOrders: 5,
		});
		expect(chancesOf({ ...input, sample: [...sample, options] })).toStrictEqual({
			engineVersion: manifest.version,
			chances: { alice: '1/3', bob: '1/3', carol: '1/3' },
			exact: true,
		});
	});

	it("keeps an option named like an object's own property", () => {
		const options = ['__proto__', 'constructor'];
		const { chances } = chancesOf({ rules: copeland, options, ballots: [], sample: [options] });
		expect(Object.entries(chances)).toStrictEqual([
			['__proto__', '1/2'],
			['constructor', '1/2'],
		]);
	});

	it.each([
		['no options', { options: [] }, '/options'],
		['an empty sample', { sample: [] }, '/sample'],
		[
			'a lot order in the sample that misses an option',
			{ sample: [exampleLotOrder, ['alice', 'bob', 'carol']] },
			'/sample/1',
		],
		[
			'a lot order in the sample that repeats an option',
			{ sample: [['alice', 'bob', 'bob', 'dave']] },
			'/sample/0/2',
		],
		[
			'rules the engine counts no spec version of',
			{ rules: { ...copeland, specVersion: 2 as 1 } },
			'/rules/specVersion',
		],
	])('refuses %s, saying where', (_, mistake, at) => {
		const input = {
			rules: copeland,
			options: exampleOptions,
			ballots: [],
			sample: sampleOf(1),
		};
		const refused = (): unknown => chancesOf({ ...input, ...mistake });
		expect(refused).toThrow(InvalidInputError);
		expect(refused).toThrow(expect.objectContaining({ path: at }));
	});

	it('refuses an invalid ballot, as a count does', () => {
		const ballots = [['alice'], ['erin']];
		const input = { rules: copeland, options: exampleOptions, ballots, sample: sampleOf(1) };
		expect(() => chancesOf(input)).toThrow(InvalidBallotError);
	});
});
