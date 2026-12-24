// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The count a test expects, and those of its trace's events that several voting methods write, each built from what a worked example's tables and steps give. An event that only one voting method writes is built in its own spec.

import type {
	HeadToHeadCountsComputed,
	OptionElected,
	OptionExcluded,
	RoundStarted,
	TieBroken,
	TotalsComputed,
} from '@polledanswer/schemas/trace/1';

import manifest from '../package.json' with { type: 'json' };
import type { Count } from '../src/count.ts';

/**
A table of a worked example's, which gives each row's option a value over each column's.
@typeParam Cell - What each cell holds.
*/
export type Table<Cell> = Readonly<Record<string, Readonly<Record<string, Cell>>>>;

/**
Writes each cell of a table as a trace does.
@typeParam Cell - What each cell of the table holds.
@typeParam Value - What the trace holds for it.
@param rows - The table.
@param valueOf - Writes a cell as the trace does.
@returns The table, with each cell written.
*/
export function tabled<Cell, Value>(
	rows: Table<Cell>,
	valueOf: (cell: Cell) => Value,
): Record<string, Record<string, Value>> {
	const built = new Map<string, Record<string, Value>>();
	for (const [option, row] of Object.entries(rows)) {
		const cells = Object.entries(row).map(([other, cell]) => [other, valueOf(cell)] as const);
		built.set(option, Object.fromEntries(cells));
	}
	return Object.fromEntries(built);
}

/** The totals, or the scores, of a count that has no rounds, each written as a decimal string. */
export function totalled(totals: Readonly<Record<string, string>>): TotalsComputed {
	return { type: 'TotalsComputed', totals };
}

/** The head-to-head counts, from a table that gives each row's count over each column. */
export function headToHead(rows: Table<number>): HeadToHeadCountsComputed {
	return { type: 'HeadToHeadCountsComputed', headToHeadCounts: tabled(rows, String) };
}

/** A tie for first that the lot order alone breaks, with the tied options in its order. */
export function tieForFirst(...order: readonly string[]): TieBroken {
	return {
		type: 'TieBroken',
		tieBreakPoint: 'tie-for-first',
		choosing: 1,
		order: order.map((option) => ({ option, settledBy: 'lotOrder' })),
	};
}

/** The start of a round. */
export function started(round: number): RoundStarted {
	return { type: 'RoundStarted', round };
}

/** The exclusion of an option. */
export function excluded(option: string): OptionExcluded {
	return { type: 'OptionExcluded', option };
}

/** The election of an option. */
export function elected(option: string): OptionElected {
	return { type: 'OptionElected', option };
}

/**
A count's result and trace, which ends with its result.
@param winners - The option elected, or those elected, in the order of election.
@param events - The trace's events before its last, which declares the result.
@returns The whole count.
*/
export function declared(
	winners: string | readonly string[],
	events: Count['trace']['events'],
): Count {
	const result = {
		engineVersion: manifest.version,
		elected: typeof winners === 'string' ? [winners] : winners,
	};
	return {
		result,
		trace: {
			schema: 'https://polledanswer.com/schemas/trace/1',
			events: [...events, { type: 'ResultDeclared', result }],
		},
	};
}
