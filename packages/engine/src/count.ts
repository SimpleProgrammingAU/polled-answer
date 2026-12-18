// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier, Result, Trace } from '@polledanswer/schemas/trace/1';

import manifest from '../package.json' with { type: 'json' };
import { InvalidInputError } from './invalid-input.ts';
import type { BallotInput, CountInput, Rules } from './rules.ts';
import { specVersionOf } from './spec-versions.ts';
import { ballotChecker, type BallotProblem } from './validity.ts';

export type {
	GradedBallot,
	MultiChoiceBallot,
	RankedBallot,
	ScoredBallot,
	SingleChoiceBallot,
} from './ballots.ts';
export type {
	ApprovalParameters,
	ApprovalRules,
	AustralianSenateStvParameters,
	AustralianSenateStvRules,
	BallotInput,
	BallotOf,
	BallotTypes,
	BordaParameters,
	BordaRules,
	CopelandParameters,
	CopelandRules,
	CountInput,
	CountValue,
	InstantRunoffParameters,
	InstantRunoffRules,
	PluralityRules,
	RangeValue,
	RankedPairsParameters,
	RankedPairsRules,
	Rules,
	SchulzeParameters,
	SchulzeRules,
	ScoreParameters,
	ScoreRules,
} from './rules.ts';
export {
	senateBallotPaperReader,
	type SenateBallotPaperLayout,
	type SenateBallotPaperMarks,
	type SenateBallotPaperReading,
} from './methods/au-stv-senate/1-papers.ts';
export type { BallotProblem, BallotTypeId, ValidityRule } from './validity.ts';
export { countedSpecVersions, type CountedSpecVersion } from './spec-versions.ts';
export { InvalidInputError, type InvalidInputOptions } from './invalid-input.ts';

/** A count: the result it gives, and the trace that explains it step by step. */
export interface Count {
	/** The options elected, and the engine version that counted them. */
	readonly result: Result;
	/** The count's events, ending with its result, as trace schema v1 gives them. */
	readonly trace: Trace;
}

/** Which of a count's ballots is invalid, and why, as an {@link InvalidBallotError} holds them. */
export interface InvalidBallotOptions extends ErrorOptions {
	/** The ballot's place in the count's ballots, counting from 0. */
	readonly index: number;
	/** Every rule the ballot breaks, as {@link checkBallot} gives them. */
	readonly problems: readonly BallotProblem[];
}

/**
What a count throws when one of its ballots is invalid, so that it fails rather than counting the
ballot or skipping it (ADR 0013). It's an {@link InvalidInputError} at the ballot, `/ballots/<index>`,
whose problems each say where in the ballot they are.
@example
```ts
const error = new InvalidBallotError({ index: 2, problems: [{ rule: 'shape', path: '', message: 'A single-choice ballot is a string, not an array.' }] });
const { index } = error; // 2
const { path } = error; // '/ballots/2'
```
*/
export class InvalidBallotError extends InvalidInputError {
	/** The ballot's place in the count's ballots, counting from 0. */
	readonly index: number;
	/** Every rule the ballot breaks, as {@link checkBallot} gives them. */
	readonly problems: readonly BallotProblem[];

	/**
	Makes the error for an invalid ballot.
	@param options - Which ballot it is, and every rule it breaks.
	*/
	constructor(options: InvalidBallotOptions) {
		const why = options.problems.map(({ message }) => message).join(' ');
		const at = String(options.index);
		super({
			...options,
			path: `/ballots/${at}`,
			message: `The ballot at index ${at} is invalid. ${why}`,
		});
		this.name = 'InvalidBallotError';
		this.index = options.index;
		this.problems = options.problems;
	}
}

/**
Counts a poll's ballots under its rules, exactly and deterministically: the same input gives the
same result and trace on any machine, whatever order the ballots come in. First it checks every
ballot, as {@link checkBallot} does, and fails on the first that's invalid rather than counting it
(ADR 0013).
@typeParam R - The poll's rules, which say what its ballots are.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The result, and the trace that explains it.
@throws An {@link InvalidBallotError} when a ballot breaks a rule of its ballot type, with the poll's parameters.
@throws An {@link InvalidInputError} when the poll has no options, repeats one or has an identifier that's empty or isn't a string, the lot order isn't the poll's options once each, the engine counts no such spec version of the voting method, or the poll's parameters aren't the ones its spec version takes, in the parameter format, saying where in the input.
@throws A {@link RangeError} of any other kind only from a bug in the engine.
@example
```ts
const { result } = count({ rules: { method: 'plurality', specVersion: 1, parameters: {} }, options: ['alice', 'bob', 'carol'], ballots: ['carol', 'alice', 'carol'], lotOrder: ['bob', 'alice', 'carol'] });
const { elected } = result; // ['carol']
```
*/
export function count<R extends Rules>(input: CountInput<R>): Count {
	const { rules, options, ballots, lotOrder } = input;
	checkOptions(options);
	checkLotOrder(options, lotOrder);
	const specVersion = specVersionOf(rules);
	const check = ballotChecker({ counted: specVersion, parameters: rules.parameters, options });
	for (const [index, ballot] of ballots.entries()) {
		const problems = check(ballot);
		if (problems.length > 0) {
			throw new InvalidBallotError({ index, problems });
		}
	}
	const { events, elected } = specVersion.count(input);
	const result: Result = { engineVersion: manifest.version, elected };
	return {
		result,
		trace: {
			schema: 'https://polledanswer.com/schemas/trace/1',
			events: [...events, { type: 'ResultDeclared', result }],
		},
	};
}

/**
Checks one ballot against a poll's rules, as ballot types version 1 defines its ballot type and its
spec version adds to it (docs/methods/ballot-types/1.md), before the poll accepts it. It gives every
rule the ballot breaks, each where in the ballot it breaks it, so that whoever sent the ballot can
be told what to fix. It checks the value it's given, so a repeated member name in JSON, which
parsing drops, is the parser's to refuse.
@param input - The poll's rules and options, and the ballot, which may be any value parsed from JSON.
@returns Every rule the ballot breaks, in the order the ballot holds what each concerns, which for an object is the order `Object.entries` gives, with names that are array indices first, and with those that concern the whole ballot last, or none when it's valid.
@throws An {@link InvalidInputError} when the poll has no options, repeats one or has an identifier that's empty or isn't a string, the engine counts no such spec version of the voting method, or the poll's parameters aren't the ones its spec version takes, in the parameter format, saying where in the input.
@example
```ts
const problems = checkBallot({ rules: { method: 'score', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, scale: { min: 0, max: 5 } } }, options: ['alice', 'bob'], ballot: { alice: 6 } }); // [{ rule: 'score', path: '/alice', message: '"alice"\'s score, 6, is above the scale, which ends at 5.' }]
```
*/
export function checkBallot({ rules, options, ballot }: BallotInput): readonly BallotProblem[] {
	checkOptions(options);
	const counted = specVersionOf(rules);
	return ballotChecker({ counted, parameters: rules.parameters, options })(ballot);
}

// The options are what the count elects from, and what a ballot may name, so each must be an
// identifier, once. A mistake is refused at the first option that makes it.
function checkOptions(options: readonly OptionIdentifier[]): void {
	if (options.length === 0) {
		throw new InvalidInputError({
			path: '/options',
			message: 'A poll needs at least one option.',
		});
	}
	const seen = new Set<unknown>();
	for (const [index, option] of options.entries()) {
		const path = `/options/${String(index)}`;
		if (!isIdentifier(option)) {
			throw new InvalidInputError({
				path,
				message: "An option's identifier is a string that isn't empty.",
			});
		}
		if (seen.has(option)) {
			throw new InvalidInputError({
				path,
				message: "A poll's options must each be different.",
			});
		}
		seen.add(option);
	}
}

// The lot order breaks the count's ties, so it must hold every option once. An entry that isn't
// one of the options, or repeats one, is refused where it is, and an option left out is refused at
// the whole lot order.
function checkLotOrder(
	options: readonly OptionIdentifier[],
	lotOrder: readonly OptionIdentifier[],
): void {
	const message = "The lot order must hold each of the poll's options once.";
	const unplaced = new Set<unknown>(options);
	for (const [index, option] of lotOrder.entries()) {
		if (!unplaced.delete(option)) {
			throw new InvalidInputError({ path: `/lotOrder/${String(index)}`, message });
		}
	}
	if (unplaced.size > 0) {
		throw new InvalidInputError({ path: '/lotOrder', message });
	}
}

// Whether a value is an option's identifier, as a trace writes one: a string that isn't empty. A
// caller in JavaScript, or with JSON, could pass anything.
function isIdentifier(value: unknown): boolean {
	return typeof value === 'string' && value !== '';
}
