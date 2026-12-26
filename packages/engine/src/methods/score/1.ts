// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { countByHighestTotal } from '../../highest-total.ts';
import type { SpecVersion } from '../../method-count.ts';
import type { ScoreRules } from '../../rules.ts';
import { sumTotals } from '../../totals.ts';

/**
Score's spec version 1 (docs/methods/specs/score/1.md), as the engine counts it: scored ballots,
with no parameter fixed or added. Each option's total is the sum of its scores on every ballot,
where a ballot that leaves it unscored counts it as the scale's `min`. Every total is computed
exactly, however large it grows, and the option with the highest total is elected. At its tie-break
point Tie for first, the lot order alone breaks the tie.
@example
```ts
import { count } from '@polledanswer/engine';
const { result } = count({ rules: { method: 'score', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, scale: { min: -2, max: 2 } } }, options: ['alice', 'bob'], ballots: [{ alice: 2 }, { bob: 1 }, { bob: 1 }], lotOrder: ['alice', 'bob'] });
const { elected } = result; // ['bob']
```
@since 0.1.0
*/
export const score1: SpecVersion<ScoreRules> = {
	ballotType: 'scored',
	fixedParameters: {},
	addedParameters: [],
	count({ rules, options, ballots }) {
		const totals = sumTotals({
			options,
			ballots,
			marksOf: (ballot) => Object.entries(ballot),
			unmarked: rules.parameters.scale.min,
		});
		return (lotOrder) => countByHighestTotal(totals, lotOrder);
	},
};
