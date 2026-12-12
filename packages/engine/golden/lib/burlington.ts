// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Burlington's conversion (docs/methods/datasets.md, "Burlington mayoral election, 2009"): PrefLib's copy writes an overvote as a group, which resolves as the official count treated it.

import type { PreflibRanking } from './preflib.ts';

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
