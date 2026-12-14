// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Burlington's conversion (docs/methods/datasets.md, "Burlington mayoral election, 2009"): PrefLib's copy writes an overvote as a group, which resolves as the official count treated it.

import type { RankedBallot } from '../../src/count.ts';
import { readPreflib, type PreflibFile, type PreflibRanking } from './preflib.ts';

/** The options the official count still had continuing in each of its rounds, from the golden dataset's Expected result. */
export const burlingtonContinuing: readonly ReadonlySet<string>[] = [
	new Set(['Kurt Wright', 'Bob Kiss', 'Andy Montroll', 'Dan Smith', 'Write-In', 'James Simpson']),
	new Set(['Kurt Wright', 'Bob Kiss', 'Andy Montroll']),
	new Set(['Kurt Wright', 'Bob Kiss']),
];

/** Burlington's poll, read from PrefLib's file and converted as the golden dataset's Conversion says. */
export interface BurlingtonPoll {
	/** The file, as PrefLib's copy writes it. */
	readonly file: PreflibFile;
	/** The options, the file's alternatives. */
	readonly options: readonly string[];
	/** The ballots that count. */
	readonly ballots: readonly RankedBallot[];
	/** How many of the file's ballots are informal. */
	readonly informal: number;
}

/**
Reads Burlington's poll from PrefLib's file, converting each ranking with {@link burlingtonBallot}
and the options {@link burlingtonContinuing} gives each round.
@param text - The file's text.
@returns The file, the options, the ballots that count and how many are informal.
*/
export function burlingtonPoll(text: string): BurlingtonPoll {
	const file = readPreflib(text);
	const ballots: RankedBallot[] = [];
	let informal = 0;
	for (const { count, ranking } of file.lines) {
		const ballot = burlingtonBallot(ranking, burlingtonContinuing);
		for (let each = 0; each < count; each += 1) {
			if (ballot === undefined) {
				informal += 1;
			} else {
				ballots.push(ballot);
			}
		}
	}
	return { file, options: file.alternatives, ballots, informal };
}

/**
Converts one of Burlington's rankings into a ranked ballot, as the golden dataset's Conversion
says. A group resolves as the official count treated it: if the count reached it while more than
one of its candidates was continuing, the ballot ends before it; if only one was, the group is that
candidate; if none was, or the count never reached it, the ballot ends before it. The count reaches
an entry in the first of its rounds in which every option ranked before it has been eliminated.
@param ranking - The ranking, as PrefLib's copy writes it.
@param continuing - The options the official count still had continuing in each of its rounds, from round 1.
@returns The ranked ballot, which ranks no options equally, or `undefined` when the ballot ends before it ranks any option, which makes it informal.
*/
export function burlingtonBallot(
	ranking: PreflibRanking,
	continuing: readonly ReadonlySet<string>[],
): string[] | undefined {
	const ballot: string[] = [];
	for (const entry of ranking) {
		if (typeof entry === 'string') {
			ballot.push(entry);
			continue;
		}
		const reached = continuing.find((options) =>
			ballot.every((option) => !options.has(option)),
		);
		const candidates = entry.filter((option) => reached?.has(option) === true);
		const [only] = candidates;
		if (only === undefined || candidates.length > 1) {
			break;
		}
		ballot.push(only);
	}
	return ballot.length > 0 ? ballot : undefined;
}
