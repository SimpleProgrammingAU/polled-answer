// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The properties of counts under one voting method or another, each checked against what the method's spec version says, worked out here another way.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
	count,
	type BordaRules,
	type CopelandRules,
	type CountInput,
	type RankedBallot,
	type RankedPairsRules,
	type SchulzeRules,
} from '../src/count.ts';
import { polls } from './lib/polls.ts';

// The voting methods that count ranked ballots and whose spec versions 1 fix neither of a ranked
// ballot's parameters, and polls under each.
type OpenRankedRules = BordaRules | SchulzeRules | RankedPairsRules | CopelandRules;
const rankedPolls: Readonly<
	Record<OpenRankedRules['method'], fc.Arbitrary<CountInput<OpenRankedRules>>>
> = {
	borda: polls['borda/1'],
	schulze: polls['schulze/1'],
	'ranked-pairs': polls['ranked-pairs/1'],
	copeland: polls['copeland/1'],
};

describe('Australian Senate STV counts', () => {
	it("add up, at the end of every round, the options' votes, the exhausted votes and the votes lost to rounding to the ballots", () => {
		fc.assert(
			fc.property(polls['au-stv-senate/1'], (input) => {
				const ballots = BigInt(input.ballots.length);
				for (const event of count(input).trace.events) {
					if (event.type !== 'TotalsComputed') {
						continue;
					}
					// An option the event leaves out has transferred its last ballot, and has no votes.
					const votes = Object.values(event.totals).map(BigInt);
					const kept = votes.reduce((sum, each) => sum + each, 0n);
					const left =
						BigInt(event.exhaustedVotes ?? '') +
						BigInt(event.votesLostToRounding ?? '');
					expect(kept + left).toBe(ballots);
				}
			}),
		);
	});

	it('elect as many options as there are seats, or every option when there are no more, each once', () => {
		fc.assert(
			fc.property(polls['au-stv-senate/1'], (input) => {
				const { elected } = count(input).result;
				const { seats } = input.rules.parameters;
				expect(elected).toHaveLength(Math.min(seats, input.options.length));
				const distinct = new Set(elected);
				expect(distinct.size).toBe(elected.length);
			}),
		);
	});
});

describe('Borda and Copeland scores', () => {
	it.each(['borda', 'copeland'] as const)('add up to 0 in every count under %s', (method) => {
		fc.assert(
			fc.property(rankedPolls[method], (input) => {
				const scores = Object.values(totalsOf(input)).map(BigInt);
				expect(scores.reduce((sum, score) => sum + score, 0n)).toBe(0n);
			}),
		);
	});

	it("are, under Borda, each option's head-to-head counts over the others, less theirs over it, added up", () => {
		fc.assert(
			fc.property(polls['borda/1'], (input) => {
				const { options, ballots } = input;
				const over = headToHeadCounts(options, ballots);
				const scores = options.map((option): [string, string] => {
					let score = 0n;
					for (const other of options) {
						score += countOver(over, option, other) - countOver(over, other, option);
					}
					return [option, String(score)];
				});
				expect(totalsOf(input)).toStrictEqual(Object.fromEntries(scores));
			}),
		);
	});
});

describe('Schulze strengths', () => {
	it("are each option's strongest path of defeats to each other, found by trying every path", () => {
		fc.assert(
			fc.property(polls['schulze/1'], (input) => {
				const { options, ballots } = input;
				const over = headToHeadCounts(options, ballots);
				const expected = new Map<string, Record<string, WrittenStrength>>();
				for (const from of options) {
					const others = options.filter((to) => to !== from);
					const row = others.map(
						(to) => [to, written(strongestPath(over, options, from, to))] as const,
					);
					expected.set(from, Object.fromEntries(row));
				}
				const strengths = count(input).trace.events.find(
					({ type }) => type === 'StrengthsComputed',
				);
				const event = {
					type: 'StrengthsComputed',
					strengths: Object.fromEntries(expected),
				};
				// As JSON, as the ballot order's properties compare counts (counts.spec.ts).
				expect(strengths).toEqual(event);
				expect(JSON.stringify(strengths)).toBe(JSON.stringify(event));
			}),
		);
	});
});

describe('head-to-head counts', () => {
	it.each(['schulze', 'ranked-pairs', 'copeland'] as const)(
		'are, in a count under %s, how many ballots rank each option above each other, every pair included',
		(method) => {
			fc.assert(
				fc.property(rankedPolls[method], (input) => {
					const { options, ballots } = input;
					const over = headToHeadCounts(options, ballots);
					const expected = new Map<string, Record<string, string>>();
					for (const option of options) {
						const others = options.filter((other) => other !== option);
						const row = others.map(
							(other) => [other, String(countOver(over, option, other))] as const,
						);
						expected.set(option, Object.fromEntries(row));
					}
					const [first] = count(input).trace.events;
					const event = {
						type: 'HeadToHeadCountsComputed',
						headToHeadCounts: Object.fromEntries(expected),
					};
					// As JSON, as the ballot order's properties compare counts (counts.spec.ts).
					expect(first).toEqual(event);
					expect(JSON.stringify(first)).toBe(JSON.stringify(event));
				}),
			);
		},
	);
});

// The totals of a count whose trace has one `TotalsComputed`: the Borda scores, or the Copeland
// scores.
function totalsOf(input: CountInput): Readonly<Record<string, string>> {
	const event = count(input).trace.events.find(({ type }) => type === 'TotalsComputed');
	if (event?.type !== 'TotalsComputed') {
		throw new Error("The count's trace has no TotalsComputed.");
	}
	return event.totals;
}

// Each option's head-to-head count over each other: how many ballots rank it above that option,
// where a ballot ranks an option above each option it ranks lower and each it leaves unranked
// (docs/methods/specs/borda/1.md, "Counting"), as Schulze's, Ranked Pairs' and Copeland's spec
// versions 1 say too. Built from each ballot's places, one ballot at a time, not from Borda's points
// or the engine's head-to-head counts.
function headToHeadCounts(
	options: readonly string[],
	ballots: readonly RankedBallot[],
): Map<string, Map<string, bigint>> {
	const over = new Map(options.map((option) => [option, new Map<string, bigint>()]));
	for (const ballot of ballots) {
		const placeOf = new Map<string, number>();
		for (const [at, entry] of ballot.entries()) {
			const place = typeof entry === 'string' ? [entry] : entry;
			for (const option of place) {
				placeOf.set(option, at);
			}
		}
		for (const [option, place] of placeOf) {
			for (const other of options) {
				const otherPlace = placeOf.get(other);
				if (otherPlace !== undefined && otherPlace <= place) {
					continue;
				}
				const counts = over.get(option);
				counts?.set(other, (counts.get(other) ?? 0n) + 1n);
			}
		}
	}
	return over;
}

// One option's head-to-head count over another, 0 when no ballot ranks it above the other.
function countOver(
	over: ReadonlyMap<string, ReadonlyMap<string, bigint>>,
	option: string,
	other: string,
): bigint {
	return over.get(option)?.get(other) ?? 0n;
}

// A defeat's two head-to-head counts, its winner's and its loser's, as a Schulze strength is.
interface PathStrength {
	readonly winnerCount: bigint;
	readonly loserCount: bigint;
}

// A strength as a trace writes it, or `null` for nothing.
type WrittenStrength = { readonly winnerCount: string; readonly loserCount: string } | null;

// The strongest path of defeats from one option to another, by trying every path that passes
// through no option twice, a path being as strong as its weakest defeat
// (docs/methods/specs/schulze/1.md, "Counting"), or `undefined` when there's no path.
function strongestPath(
	over: ReadonlyMap<string, ReadonlyMap<string, bigint>>,
	options: readonly string[],
	from: string,
	to: string,
): PathStrength | undefined {
	let strongest: PathStrength | undefined;
	const walk = (at: string, passed: ReadonlySet<string>, weakest?: PathStrength): void => {
		for (const next of options) {
			const winnerCount = countOver(over, at, next);
			const loserCount = countOver(over, next, at);
			if (passed.has(next) || winnerCount <= loserCount) {
				continue;
			}
			const defeat = { winnerCount, loserCount };
			const path = weakest === undefined || isStronger(weakest, defeat) ? defeat : weakest;
			if (next !== to) {
				walk(next, new Set([...passed, next]), path);
			} else if (strongest === undefined || isStronger(path, strongest)) {
				strongest = path;
			}
		}
	};
	walk(from, new Set([from]));
	return strongest;
}

// Whether one strength is stronger than another: its winner's count is greater, or, when those are
// equal, its loser's count is smaller.
function isStronger(strength: PathStrength, other: PathStrength): boolean {
	return (
		strength.winnerCount > other.winnerCount ||
		(strength.winnerCount === other.winnerCount && strength.loserCount < other.loserCount)
	);
}

// A strength as a trace writes it.
function written(strength: PathStrength | undefined): WrittenStrength {
	if (strength === undefined) {
		// eslint-disable-next-line unicorn/no-null -- Trace schema v1 writes a strength that's nothing as null.
		return null;
	}
	return { winnerCount: String(strength.winnerCount), loserCount: String(strength.loserCount) };
}
