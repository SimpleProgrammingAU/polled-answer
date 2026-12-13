// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Alaska's conversion (docs/methods/datasets.md, "Alaska special general election, 2022"), which reproduces the official count from the cast vote record's rankings.

import type { RankedBallot } from '../../src/count.ts';
import { csvFields } from './csv.ts';

/** The candidates, as the file writes them, which the Conversion makes the options. */
export const alaskaOptions: readonly string[] = [
	'Begich, Nick',
	'Palin, Sarah',
	'Peltola, Mary S.',
];

/** The columns of Alaska's file that hold a ballot's rankings, in order. */
export const alaskaRankColumns = ['rank1', 'rank2', 'rank3', 'rank4'] as const;

/**
Converts one of Alaska's ballots into a ranked ballot, as the golden dataset's Conversion's five
rules say. Read in order, a candidate's name not read yet is ranked next. `skipped`, or a name
already read, is a skipped ranking, and two in a row end the ballot. `overvote` ends the ballot.
`Write-in` is passed over, and ends a run of skipped rankings, but a second `Write-in` is a name
already read.
@param ranks - The ballot's `rank1` to `rank4`, in order.
@returns The ranked ballot, or `undefined` when it ends before it ranks any option, which makes it informal.
*/
export function alaskaBallot(ranks: readonly string[]): string[] | undefined {
	const ballot: string[] = [];
	const read = new Set<string>();
	let skipped = 0;
	for (const rank of ranks) {
		if (rank === 'overvote') {
			break;
		}
		if (rank === 'skipped' || read.has(rank)) {
			skipped += 1;
			if (skipped === 2) {
				break;
			}
			continue;
		}
		read.add(rank);
		skipped = 0;
		if (rank !== 'Write-in') {
			ballot.push(rank);
		}
	}
	return ballot.length > 0 ? ballot : undefined;
}

/** Alaska's poll, read from the cast vote record's rows and converted by the golden dataset's Conversion. */
export interface AlaskaPoll {
	/** How many rows the file has below its header, one per ballot. */
	readonly rows: number;
	/** How many of them are informal. */
	readonly informal: number;
	/** The ballots that count. */
	readonly ballots: readonly RankedBallot[];
}

/**
Reads Alaska's poll from its file's lines, converting each row's rankings with {@link alaskaBallot}.
@param lines - The file's lines, its header first.
@returns How many rows it has, how many are informal, and the ballots that count.
@throws A {@link RangeError} when the header lacks one of {@link alaskaRankColumns}, or a row is too short to hold them.
*/
export async function alaskaPoll(lines: AsyncIterable<string>): Promise<AlaskaPoll> {
	const ballots: RankedBallot[] = [];
	let rows = 0;
	let informal = 0;
	let rankColumns: number[] | undefined;
	for await (const line of lines) {
		const fields = csvFields(line);
		if (rankColumns === undefined) {
			rankColumns = alaskaRankColumns.map((column) => fields.indexOf(column));
			if (rankColumns.includes(-1)) {
				throw new RangeError(
					`Alaska's file has the columns ${alaskaRankColumns.join(', ')}.`,
				);
			}
			continue;
		}
		rows += 1;
		if (fields.length <= Math.max(...rankColumns)) {
			throw new RangeError(`Row ${String(rows)} of Alaska's file has every rank column.`);
		}
		const ballot = alaskaBallot(rankColumns.map((column) => String(fields[column])));
		if (ballot === undefined) {
			informal += 1;
		} else {
			ballots.push(ballot);
		}
	}
	return { rows, informal, ballots };
}
