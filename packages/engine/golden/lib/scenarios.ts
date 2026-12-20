// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the golden tests compare a scenario made from a golden dataset with (docs/methods/README.md, "A scenario"): how many ballots there are of each kind, whatever order they're in.

/** Ballots that are all the same, as a scenario's file writes them. */
export interface BallotGroup {
	/** How many of the ballots there are. */
	readonly count: number;
	/** The ballot. */
	readonly ballot: unknown;
}

/**
Counts a golden dataset's ballots of each kind, scaled down.
@param ballots - The ballots.
@param scale - How many of them each one counted stands for, such as 1,000.
@returns How many there are of each ballot, written as JSON, divided by the scale and rounded, leaving out any that rounds to none.
*/
export function scaledBallots(ballots: readonly unknown[], scale = 1): Map<string, number> {
	const totals = new Map<string, number>();
	for (const ballot of ballots) {
		const written = JSON.stringify(ballot);
		totals.set(written, (totals.get(written) ?? 0) + 1);
	}
	return new Map(
		[...totals]
			.map(([ballot, total]) => [ballot, Math.round(total / scale)] as const)
			.filter(([, total]) => total > 0),
	);
}

/**
Counts a scenario's ballots of each kind, from its file.
@param groups - Each different ballot in one of its ballot sets, with how many there are of it.
@returns How many there are of each ballot, written as JSON.
@throws A {@link RangeError} when two groups have the same ballot.
*/
export function groupedBallots(groups: readonly BallotGroup[]): Map<string, number> {
	const totals = new Map(groups.map(({ count, ballot }) => [JSON.stringify(ballot), count]));
	if (totals.size < groups.length) {
		throw new RangeError('A ballot set writes each different ballot once.');
	}
	return totals;
}
