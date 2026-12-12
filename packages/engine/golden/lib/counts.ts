// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the golden tests share: counting a golden poll, with the worked examples' seed and its trace checked against trace/1, and reading from a trace what each spec version's Golden datasets section checks.

import assert from 'node:assert/strict';

import type { TraceEvent } from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import { expect } from 'vitest';

import { count, type Count, type CountInput, type Rules } from '../../src/count.ts';
import { lotOrderOf, workedExamplesSeed } from './lot-order.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

/**
Counts a golden poll with the worked examples' seed's lot order, and checks its trace against trace/1.
@typeParam R - The poll's rules.
@param rules - The poll's rules.
@param options - The poll's options, in its order.
@param ballots - The poll's ballots.
@returns The count.
*/
export function countGolden<R extends Rules>(
	rules: R,
	options: readonly string[],
	ballots: CountInput<R>['ballots'],
): Count {
	const lotOrder = lotOrderOf(workedExamplesSeed, options);
	const counted = count({ rules, options, ballots, lotOrder });
	expect(validTrace(counted.trace), JSON.stringify(validTrace.errors)).toBe(true);
	return counted;
}

/** The events of a type in a count's trace, in order. */
export function eventsOf<T extends TraceEvent['type']>(
	counted: Count,
	type: T,
): Extract<TraceEvent, { readonly type: T }>[] {
	return counted.trace.events.filter(
		(event): event is Extract<TraceEvent, { readonly type: T }> => event.type === type,
	);
}

/** A row of a table of head-to-head counts: an option, one it beats, and how many ballots rank each above the other. */
export type Beat = readonly [winner: string, loser: string, above: number, below: number];

/** Two options that neither beats, and how many ballots rank each above the other. */
export type Tie = readonly [first: string, second: string, each: number];

/**
Gives every ordered pair's head-to-head count, as a trace writes them, from a table's rows and the
pairs that neither beats. It fails unless they give every pair once.
@param options - The poll's options.
@param beats - Each two options of which one beats the other.
@param ties - Each two options that neither beats.
@returns Each option's head-to-head count over each other option.
*/
export function headToHeadCountsOf(
	options: readonly string[],
	beats: readonly Beat[],
	ties: readonly Tie[] = [],
): Record<string, Record<string, string>> {
	const counts = new Map(options.map((option) => [option, new Map<string, string>()]));
	const set = (over: string, under: string, ranked: number): void => {
		expect(counts.get(over)?.has(under), `${over} over ${under} once`).toBe(false);
		counts.get(over)?.set(under, String(ranked));
	};
	for (const [winner, loser, above, below] of beats) {
		set(winner, loser, above);
		set(loser, winner, below);
	}
	for (const [first, second, each] of ties) {
		set(first, second, each);
		set(second, first, each);
	}
	for (const [option, over] of counts) {
		expect(over.size, `${option}'s head-to-head counts`).toBe(options.length - 1);
	}
	return Object.fromEntries(
		[...counts].map(([option, over]) => [option, Object.fromEntries(over)]),
	);
}

/** The head-to-head counts a count's trace gives. */
export function headToHeadCountsIn(counted: Count): unknown {
	const [computed] = eventsOf(counted, 'HeadToHeadCountsComputed');
	return computed?.headToHeadCounts;
}

/** A defeat that Ranked Pairs takes: its winner, its loser, its margin, and whether it's kept. */
export type Taken = readonly [winner: string, loser: string, margin: string, isKept: boolean];

function byBytes(first: string, second: string): number {
	return Buffer.compare(Buffer.from(first, 'utf8'), Buffer.from(second, 'utf8'));
}

// Orders defeats as trace/1 does: the largest margin first, then by winner, then by loser.
function byMargin(first: Taken, second: Taken): number {
	return (
		Number(second[2]) - Number(first[2]) ||
		byBytes(first[0], second[0]) ||
		byBytes(first[1], second[1])
	);
}

/**
Gives the defeats Ranked Pairs takes, in the order its trace gives them, from a table of the
head-to-head counts: largest margin first, and defeats with the same margin by winner, then by
loser, comparing their identifiers' UTF-8 bytes, as trace/1 orders them where the spec version
leaves the order open.
@param beats - Each two options of which one beats the other.
@param notKept - The defeats the count sets aside, each as its winner and loser.
@returns Each defeat, as the trace's `DefeatKept` and `DefeatSetAside` events give it.
*/
export function defeatsTaken(
	beats: readonly Beat[],
	notKept: readonly (readonly [winner: string, loser: string])[] = [],
): Taken[] {
	return beats
		.map(([winner, loser, above, below]): Taken => {
			const isKept = notKept.every(([one, other]) => one !== winner || other !== loser);
			return [winner, loser, String(above - below), isKept];
		})
		.toSorted(byMargin);
}

/** The defeats a Ranked Pairs count's trace takes, in order. */
export function defeatsIn(counted: Count): Taken[] {
	const taken: Taken[] = [];
	for (const event of counted.trace.events) {
		if (event.type === 'DefeatKept' || event.type === 'DefeatSetAside') {
			taken.push([event.winner, event.loser, event.margin, event.type === 'DefeatKept']);
		}
	}
	return taken;
}

/** Each option's total, or its score, as a count's single `TotalsComputed` gives it. */
export function totalsIn(counted: Count): unknown {
	const [computed] = eventsOf(counted, 'TotalsComputed');
	return computed?.totals;
}

/**
Writes a table of scores, an option and its score on each row, as a trace's totals.
@param scores - Each option's score.
@returns Each option's score, as a decimal string.
*/
export function scoresOf(
	scores: readonly (readonly [option: string, score: number])[],
): Record<string, string> {
	return Object.fromEntries(scores.map(([option, score]) => [option, String(score)]));
}

/** A row of a table of instant-runoff rounds: an option, or `Exhausted`, then its total in each round, or `undefined` once it's eliminated. */
export type RoundsRow = readonly [option: string, ...totals: (number | undefined)[]];

/** A round's totals and exhausted ballots, as its `TotalsComputed` gives them. */
export interface RoundTotals {
	readonly totals: Readonly<Record<string, string>>;
	readonly exhaustedBallots: string | undefined;
}

/**
Writes a table of instant-runoff rounds as each round's totals, of the options still continuing,
and its exhausted ballots, which its last row gives.
@param table - The rows, the options' first and `Exhausted` last.
@returns Each round's totals and exhausted ballots.
@throws An {@link AssertionError} when the table's last row isn't `Exhausted`.
*/
export function roundsOf(table: readonly RoundsRow[]): RoundTotals[] {
	const rounds: RoundTotals[] = [];
	const last = table.at(-1);
	assert.ok(
		last?.[0] === 'Exhausted',
		'A table of rounds ends with its row of exhausted ballots.',
	);
	const exhausted = last.slice(1);
	const options = table.slice(0, -1);
	for (const [index, ballots] of exhausted.entries()) {
		const totals: Record<string, string> = {};
		for (const [option, ...each] of options) {
			const total = each[index];
			if (total !== undefined) {
				totals[option] = String(total);
			}
		}
		rounds.push({ totals, exhaustedBallots: String(ballots) });
	}
	return rounds;
}

/** Each round's totals and exhausted ballots in an instant-runoff count's trace. */
export function roundsIn(counted: Count): RoundTotals[] {
	const rounds: RoundTotals[] = [];
	for (const { totals, exhaustedBallots } of eventsOf(counted, 'TotalsComputed')) {
		rounds.push({ totals, exhaustedBallots });
	}
	return rounds;
}
