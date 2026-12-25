// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { countByHighestTotal } from '../../highest-total.ts';
import type { SpecVersion } from '../../method-count.ts';
import type { ApprovalRules } from '../../rules.ts';
import { sumTotals } from '../../totals.ts';

/**
Approval's spec version 1 (docs/methods/specs/approval/1.md), as the engine counts it: multi-choice
ballots, with no parameter fixed or added. Each option's total is the number of ballots that select
it, and the option with the highest total is elected. At its tie-break point Tie for first, the lot
order alone breaks the tie.
@example
```ts
import { count } from '@polledanswer/engine';
const { result } = count({ rules: { method: 'approval', specVersion: 1, parameters: { marked: { min: 1, max: 'all' } } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['bob'], ['carol']], lotOrder: ['carol', 'alice', 'bob'] });
const { elected } = result; // ['bob']
```
@since 0.1.0
*/
export const approval1: SpecVersion<ApprovalRules> = {
	ballotType: 'multi-choice',
	fixedParameters: {},
	addedParameters: [],
	count({ options, ballots }) {
		const totals = sumTotals({
			options,
			ballots,
			marksOf: (ballot) => ballot.map((option) => [option, 1] as const),
			unmarked: 0,
		});
		return (lotOrder) => countByHighestTotal(totals, lotOrder);
	},
};
