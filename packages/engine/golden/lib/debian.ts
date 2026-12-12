// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Debian's tally sheet (docs/methods/datasets.md, "Debian Project Leader election, 2006"): a header that lists the options, then a `V: marks hash` line for each ballot, whose marks are a character for each option, its rank or `-`.

import assert from 'node:assert/strict';

import type { RankedBallot } from '../../src/count.ts';

/** What a tally sheet holds: its options, in the header's order, and a ballot for each `V:` line. */
export interface DebianTally {
	/** Each option's name, as the header gives it. */
	readonly options: readonly string[];
	/** Each line's ballot, in the sheet's order. */
	readonly ballots: readonly RankedBallot[];
}

const optionLine = /Option (?<number>\d+)-+>: (?<name>.+)$/v;
const voteLine = /^V: (?<marks>\S+)\s/v;

/**
Reads a Debian tally sheet, converting each `V:` line as the golden dataset's Conversion says:
its options in order of rank, lowest first, those that share a rank as a group, and an option
marked `-` left unmarked. A rank is a digit, or a letter after 9.
@param text - The tally sheet's text.
@returns Its options and ballots.
@throws A {@link RangeError} when a line's marks aren't one for each option, or it marks no option, which would make it informal.
*/
export function readDebianTally(text: string): DebianTally {
	const options: string[] = [];
	const ballots: RankedBallot[] = [];
	for (const line of text.split('\n')) {
		const option = optionLine.exec(line)?.groups;
		if (option !== undefined) {
			const { number, name } = option;
			assert.ok(name !== undefined);
			options[Number(number) - 1] = name.trim();
			continue;
		}
		const marks = voteLine.exec(line)?.groups?.marks;
		if (marks === undefined) {
			continue;
		}
		if (marks.length !== options.length) {
			throw new RangeError(
				`A ballot has ${String(marks.length)} marks, for ${String(options.length)} options: ${line}`,
			);
		}
		const byRank = Map.groupBy(
			options.flatMap((option, index) => {
				const mark = marks.charAt(index);
				return mark === '-' ? [] : [{ rank: Number.parseInt(mark, 36), option }];
			}),
			({ rank }) => rank,
		);
		if (byRank.size === 0) {
			throw new RangeError(`A ballot marks no option, so it would be informal: ${line}`);
		}
		ballots.push(
			[...byRank]
				.toSorted(([first], [second]) => first - second)
				.map(([, marked]) => {
					const [first, ...others] = marked.map(({ option }) => option);
					assert.ok(first !== undefined);
					return others.length === 0 ? first : [first, ...others];
				}),
		);
	}
	return { options, ballots };
}
