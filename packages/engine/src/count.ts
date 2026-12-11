// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Result, Trace } from '@polledanswer/schemas/trace/1';

import manifest from '../package.json' with { type: 'json' };
import type { MethodCount } from './method-count.ts';
import { countApproval } from './methods/approval/1.ts';
import { countPlurality } from './methods/plurality/1.ts';
import { countScore } from './methods/score/1.ts';
import type { ApprovalRules, CountInput, PluralityRules, Rules, ScoreRules } from './rules.ts';

export type { MultiChoiceBallot, ScoredBallot, SingleChoiceBallot } from './ballots.ts';
export type {
	ApprovalParameters,
	ApprovalRules,
	BallotOf,
	BallotTypes,
	CountInput,
	CountValue,
	PluralityRules,
	RangeValue,
	Rules,
	ScoreParameters,
	ScoreRules,
} from './rules.ts';

/** A count: the result it gives, and the trace that explains it step by step. */
export interface Count {
	/** The options elected, and the engine version that counted them. */
	readonly result: Result;
	/** The count's events, ending with its result, as trace schema v1 gives them. */
	readonly trace: Trace;
}

/**
Counts a poll's ballots under its rules, exactly and deterministically: the same input gives the
same result and trace on any machine, whatever order the ballots come in. Each ballot must be valid
under the rules, as ballot types version 1 and the spec version say. The engine doesn't check that
yet: phase 3 of the roadmap adds the check, so that a count fails on an invalid ballot rather than
counting it (ADR 0013).
@typeParam R - The poll's rules, which say what its ballots are.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The result, and the trace that explains it.
@throws A {@link RangeError} when the poll has no options, repeats one or has an identifier that's empty or isn't a string, the lot order isn't the poll's options once each, a ballot marks an option that isn't one of them or marks one twice, a score or a scale's `min` isn't a safe integer, or the engine counts no such spec version of the voting method.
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
	throw new RangeError(
		`The engine counts no spec version ${JSON.stringify(specVersion)} of ${method}.`,
	);
}

// Whether a count is under a spec version of a voting method, named as its module's path under
// `methods` is, and so has that voting method's ballots.
function isUnder<R extends Rules>(
	input: CountInput,
	specVersion: `${R['method']}/${R['specVersion']}`,
): input is CountInput<R> {
	// JSON, so that a spec version given as a string, such as `'1'`, names none.
	return `${input.rules.method}/${JSON.stringify(input.rules.specVersion)}` === specVersion;
}

// The options are what the count elects from, and the lot order breaks its ties, so both must hold
// every option once.
function checkOptions({ options, lotOrder }: CountInput): void {
	const distinct = new Set(options);
	if (distinct.size === 0) {
		throw new RangeError('A count needs at least one option.');
	}
	if (options.some((option) => !isIdentifier(option))) {
		throw new RangeError("An option's identifier is a string that isn't empty.");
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

// Whether a value is an option's identifier, as a trace writes one: a string that isn't empty. A
// caller in JavaScript, or with JSON, could pass anything.
function isIdentifier(value: unknown): boolean {
	return typeof value === 'string' && value !== '';
}
