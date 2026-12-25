// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { countHeadToHead, defeatsIn, headToHeadCountsComputed } from '../../head-to-head.ts';
import { countByHighestTotal } from '../../highest-total.ts';
import { integer, subtract } from '../../integer.ts';
import type { SpecVersion } from '../../method-count.ts';
import type { CopelandRules } from '../../rules.ts';

/**
Copeland's spec version 1 (docs/methods/specs/copeland/1.md), as the engine counts it: ranked
ballots, with no parameter fixed or added. From each option's head-to-head count over each other,
one option beats another when its count over the other is greater. Each option's Copeland score, its
total, is the number of options it beats less the number it's beaten by, so two options of which
neither beats the other add nothing to either's score. The option with the highest score is elected.
Every score is a whole number, so the count needs no fractions. At its tie-break point Tie for
first, the lot order alone breaks the tie.
@example
```ts
import { count } from '@polledanswer/engine';
const { result } = count({ rules: { method: 'copeland', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, equalRankings: false } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['bob', 'carol'], ['carol', 'alice'], ['alice']], lotOrder: ['bob', 'alice', 'carol'] });
const { elected } = result; // ['alice']
```
@since 0.1.0
*/
export const copeland1: SpecVersion<CopelandRules> = {
	ballotType: 'ranked',
	fixedParameters: {},
	addedParameters: [],
	count({ options, ballots }) {
		const counts = countHeadToHead(options, ballots);
		const defeats = defeatsIn(counts);
		const scores = new Map(
			options.map((option) => {
				const beats = defeats.filter(({ winner }) => winner === option).length;
				const beatenBy = defeats.filter(({ loser }) => loser === option).length;
				return [option, subtract(integer(beats), integer(beatenBy))];
			}),
		);
		const computed = headToHeadCountsComputed(counts);
		return (lotOrder) => {
			const { events, elected } = countByHighestTotal(scores, lotOrder);
			return { events: [computed, ...events], elected };
		};
	},
};
