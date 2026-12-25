// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { countByHighestTotal } from '../../highest-total.ts';
import type { SpecVersion } from '../../method-count.ts';
import type { PluralityRules } from '../../rules.ts';
import { sumTotals } from '../../totals.ts';

/**
Plurality's spec version 1 (docs/methods/specs/plurality/1.md), as the engine counts it:
single-choice ballots, with no parameter fixed or added. Each option's total is the number of
ballots that mark it, and the option with the highest total is elected. At its tie-break point Tie
for first, the lot order alone breaks the tie.
@example
```ts
import { count } from '@polledanswer/engine';
const { result } = count({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob'], ballots: ['bob', 'alice', 'bob'], lotOrder: ['alice', 'bob'] });
const { elected } = result; // ['bob']
```
@since 0.1.0
*/
export const plurality1: SpecVersion<PluralityRules> = {
	ballotType: 'single-choice',
	fixedParameters: {},
	addedParameters: [],
	count({ options, ballots }) {
		const totals = sumTotals({
			options,
			ballots,
			marksOf: (ballot) => [[ballot, 1]],
			unmarked: 0,
		});
		return (lotOrder) => countByHighestTotal(totals, lotOrder);
	},
};
