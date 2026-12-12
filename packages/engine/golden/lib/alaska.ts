// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Alaska's conversion (docs/methods/datasets.md, "Alaska special general election, 2022"), which reproduces the official count from the cast vote record's rankings.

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
