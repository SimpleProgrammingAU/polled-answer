// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, Result, Trace, TraceEvent } from '@polledanswer/schemas/trace/1';

import manifest from '../package.json' with { type: 'json' };
import { countApproval } from './methods/approval/1.ts';
import { countPlurality } from './methods/plurality/1.ts';
import { countScore } from './methods/score/1.ts';
import type { ApprovalRules, BallotOf, PluralityRules, Rules, ScoreRules } from './rules.ts';

export type { MultiChoiceBallot, ScoredBallot, SingleChoiceBallot } from './ballots.ts';
export type {
	ApprovalParameters,
	ApprovalRules,
	BallotOf,
	BallotTypes,
	CountValue,
	PluralityRules,
	RangeValue,
	Rules,
	ScoreParameters,
	ScoreRules,
} from './rules.ts';

/**
What a count takes, as the tie-break framework's "What the engine receives" says
(docs/methods/tie-breaks/1.md): a poll's rules and options, its ballots, and its lot order.
@typeParam R - The poll's rules, which say what its ballots are.
*/
export interface CountInput<R extends Rules = Rules> {
	/** The poll's rules: its voting method, spec version and parameters. */
	readonly rules: R;
	/** The poll's options, each once, in the poll's own order, which the trace's totals follow. */
	readonly options: readonly OptionIdentifier[];
	/** The poll's ballots, each valid under its rules, in any order. */
	readonly ballots: readonly BallotOf<R>[];
	/** Every one of the poll's options, once each, in the lot order drawn from its seed, which breaks the ties its rules leave. */
	readonly lotOrder: readonly OptionIdentifier[];
}

/** A count: the result it gives, and the trace that explains it step by step. */
export interface Count {
	/** The options elected, and the engine version that counted them. */
	readonly result: Result;
	/** The count's events, ending with its result, as trace schema v1 gives them. */
	readonly trace: Trace;
}

/** What a voting method's count works out, for {@link count} to declare as its result. */
export interface MethodCount {
	/** The count's events, in the order it takes its steps, up to its result. */
	readonly events: readonly TraceEvent[];
	/** The options elected, one for each seat filled, in the order the spec version gives them. */
	readonly elected: readonly OptionIdentifier[];
}

/**
Counts a poll's ballots under its rules, exactly and deterministically: the same input gives the
same result and trace on any machine, whatever order the ballots come in. Each ballot must be valid
under the rules, as ballot types version 1 and the spec version say.
@typeParam R - The poll's rules, which say what its ballots are.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The result, and the trace that explains it.
@throws A {@link RangeError} when the poll has no options or repeats one, the lot order isn't the poll's options once each, a ballot marks an option that isn't one of them, or the engine counts no such spec version of the voting method.
@example
```ts
const { result } = count({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob', 'carol'], ballots: ['carol', 'alice', 'carol'], lotOrder: ['bob', 'alice', 'carol'] });
const { elected } = result; // ['carol']
```
*/
export function count<R extends Rules>(input: CountInput<R>): Count {
	checkOptions(input);
	const { events, elected } = countUnder(input);
	const result: Result = { engineVersion: manifest.version, elected };
	return {
		result,
		trace: {
			schema: 'https://polledanswer.com/schemas/trace/1',
			events: [...events, { type: 'ResultDeclared', result }],
		},
	};
}

// Each spec version that the engine counts, by its own module.
function countUnder(input: CountInput): MethodCount {
	if (isUnder<PluralityRules>(input, 'plurality/1')) {
		return countPlurality(input);
	}
	if (isUnder<ApprovalRules>(input, 'approval/1')) {
		return countApproval(input);
	}
	if (isUnder<ScoreRules>(input, 'score/1')) {
		return countScore(input);
	}
	const { method, specVersion } = input.rules;
	throw new RangeError(`The engine counts no spec version ${String(specVersion)} of ${method}.`);
}

// Whether a count is under a spec version of a voting method, named as its module's path under
// `methods` is, and so has that voting method's ballots.
function isUnder<R extends Rules>(
	input: CountInput,
	specVersion: `${R['method']}/${R['specVersion']}`,
): input is CountInput<R> {
	return `${input.rules.method}/${String(input.rules.specVersion)}` === specVersion;
}

// The options are what the count elects from, and the lot order breaks its ties, so both must hold
// every option once.
function checkOptions({ options, lotOrder }: CountInput): void {
	const distinct = new Set(options);
	if (distinct.size === 0) {
		throw new RangeError('A count needs at least one option.');
	}
	if (distinct.size !== options.length) {
		throw new RangeError("A poll's options must each be different.");
	}
	const lots = new Set(lotOrder);
	if (
		lotOrder.length !== options.length ||
		lots.size !== lotOrder.length ||
		options.some((option) => !lots.has(option))
	) {
		throw new RangeError("The lot order must hold each of the poll's options once.");
	}
}
