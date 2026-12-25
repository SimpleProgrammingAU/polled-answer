// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import {
	gradedKey,
	groupBallots,
	multiChoiceKey,
	rankedKey,
	scoredKey,
	singleChoiceKey,
	type GradedBallot,
	type IdenticalBallots,
	type MultiChoiceBallot,
	type RankedBallot,
	type ScoredBallot,
	type SingleChoiceBallot,
} from './ballots.ts';
import { InvalidBallotError } from './invalid-ballot.ts';
import { InvalidInputError } from './invalid-input.ts';

/**
A ballot type's identifier, as ballot types version 1's `1.json` gives it.
@since 0.1.0
*/
export type BallotTypeId = 'single-choice' | 'multi-choice' | 'ranked' | 'scored' | 'graded';

/**
A ballot type's parameter's identifier, as ballot types version 1's `1.json` gives it.
@since 0.1.0
*/
export type ParameterId = 'marked' | 'equalRankings' | 'scale' | 'grades';

/**
A kind of parameter, which says what values it takes (docs/methods/README.md, "The parameter format").
@since 0.1.0
*/
export type ParameterKind = 'boolean' | 'count' | 'range' | 'labels' | 'size';

/**
A parameter that a spec version adds to its ballot type's, as its `<n>.json`'s `parameters` defines it.
@since 0.1.0
*/
export interface AddedParameter {
	/** Its identifier, which the poll's parameters name it by. */
	readonly id: string;
	/** Its kind, which says what values it takes. */
	readonly kind: ParameterKind;
}

/**
A rule of ballot types version 1 that a ballot can break, one for each rule it states
(docs/methods/ballot-types/1.md, "Validity" and each ballot type's section):

- `shape`: a ballot is the shape its ballot type gives, and holds an option's identifier, a string,
  wherever it names one;
- `option`: each option it names is one of its poll's options;
- `repeat`: no option appears in it more than once;
- `marked`: it marks as many options as `marked` allows;
- `safe-integer`: every integer in it is in JavaScript's safe range. A score is the only integer
  that a ballot of version 1 holds, so only a score breaks it: a number anywhere else breaks the
  rule for what stands there;
- `equal-rankings`: a ranked ballot's entry is a group only when `equalRankings` is `true`;
- `group`: a group holds two or more options' identifiers, and nothing else;
- `score`: each score is an integer from `scale`'s `min` to its `max`;
- `grade`: each grade is exactly one of `grades`.
@since 0.1.0
*/
export type ValidityRule =
	| 'shape'
	| 'option'
	| 'repeat'
	| 'marked'
	| 'safe-integer'
	| 'equal-rankings'
	| 'group'
	| 'score'
	| 'grade';

/**
One rule that a ballot breaks, and where in the ballot it breaks it.
@since 0.1.0
*/
export interface BallotProblem {
	/** The rule it breaks, which never changes, for code to act on. */
	readonly rule: ValidityRule;
	/**
	Where in the ballot it breaks it, as a JSON Pointer (RFC 6901) into the ballot: `''` for the
	whole ballot, `/2` for an entry, `/1/0` for an option in a group, or `/alice` for a scored or
	graded ballot's member.
	*/
	readonly path: string;
	/** Why the ballot breaks it, for a person to read. Its wording may change. */
	readonly message: string;
}

/**
The ballots that a spec version counts, as a check reads them: their ballot type, the parameters of
it that the spec version fixes, and those it adds. A spec version's entry in the engine's table of
them is one.
@since 0.1.0
*/
export interface CountedBallots {
	/** The ballot type its voting method counts, as its catalogue entry, `method.json`, names it. */
	readonly ballotType: BallotTypeId;
	/** Each of the ballot type's parameters it fixes, at the value it fixes it, as its `<n>.json`'s `fixedParameters` gives them. */
	readonly fixedParameters: Readonly<Partial<Record<ParameterId, unknown>>>;
	/** Each parameter it adds to its ballot type's, such as `seats`, with its kind, as its `<n>.json`'s `parameters` gives them. A check of a ballot checks that the poll gives each a value of its kind, and its count reads them. */
	readonly addedParameters: readonly AddedParameter[];
}

/**
What {@link ballotChecker} checks a poll's ballots against.
@since 0.1.0
*/
export interface CheckerInput {
	/** The ballots that the poll's spec version counts. */
	readonly counted: CountedBallots;
	/** The poll's parameters, as its rules give them: each of the ballot type's that the spec version doesn't fix, and each it adds. */
	readonly parameters: unknown;
	/** The poll's options, each once. */
	readonly options: readonly OptionIdentifier[];
}

/**
Makes the check of a poll's ballots against its ballot type, with the parameters its rules give
and any its spec version fixes, as ballot types version 1 defines them
(docs/methods/ballot-types/1.md). The check takes any value parsed from JSON as a ballot, and
gives every rule it breaks, in the order the ballot holds what each concerns, with those that
concern the whole ballot last. That's an array's order, or an object's as `Object.entries` gives
it, which puts names that are array indices, such as `1`, first. A ballot that isn't its ballot
type's shape breaks only `shape`. A
ballot marks each option it names wherever an identifier may stand, once, whether or not it's one
of the poll's.
@param input - The ballots the poll's spec version counts, and the poll's parameters and options.
@returns The check, which gives a ballot's problems, or none when it's valid.
@throws An {@link InvalidInputError} when the poll's parameters aren't an object, leave out one that the ballot type takes and the spec version doesn't fix, or one that the spec version adds, hold one that neither the ballot type takes nor the spec version adds, hold one that the spec version fixes, or hold one that the parameter format refuses for its kind (docs/methods/README.md, "The parameter format"), at the parameter, as `/rules/parameters/<id>`, or at `/rules/parameters` when it's no object.
@throws A {@link RangeError} when the spec version fixes a parameter that the ballot type doesn't take, which is a bug in the engine.
@example
```ts
const check = ballotChecker({ counted: { ballotType: 'multi-choice', fixedParameters: {}, addedParameters: [] }, parameters: { marked: { min: 1, max: 'all' } }, options: ['alice', 'bob'] });
const problems = check(['bob', 'alice', 'bob']); // [{ rule: 'repeat', path: '/2', message: '"bob" appears in the ballot more than once.' }]
```
@since 0.1.0
*/
export function ballotChecker({
	counted,
	parameters,
	options,
}: CheckerInput): (ballot: unknown) => readonly BallotProblem[] {
	const ballotType = ballotTypes[counted.ballotType];
	const optionCount = options.length;
	const read = parameterReader(counted, ballotType.parameters, parameters, optionCount);
	const terms: Terms = {
		options: new Set(options),
		optionCount,
		marked: ballotType.parameters.includes('marked')
			? countOf('marked', read('marked'), optionCount)
			: { min: 1, max: 1 },
		verb: ballotType.verb,
	};
	const shape = ballotType.shape(read);
	return (ballot) => checkOne(ballot, counted.ballotType, shape, terms);
}

/**
A poll's ballots, every one of them valid, in groups that each mean the same. Only
{@link validBallots} makes them, so a spec version's count, which takes them, never meets an invalid
ballot, and never checks for one (ADR 0013).
@typeParam Ballot - The ballot type's shape.
@since 0.3.0
*/
export type ValidBallots<Ballot> = readonly IdenticalBallots<Ballot>[] & {
	/** Only in the type, never at runtime: what keeps ballots that nothing has checked from passing as {@link ValidBallots}. */
	readonly validBallotsBrand: never;
};

/**
What {@link validBallots} checks, and what it checks them against.
@typeParam Ballot - The ballot type's shape.
@since 0.3.0
*/
export interface ValidBallotsInput<Ballot> extends CheckerInput {
	/** The poll's ballots. */
	readonly ballots: readonly Ballot[];
}

/**
Checks every one of a poll's ballots, as {@link ballotChecker} does, then groups those that mean the
same, as their ballot type says, for the poll's spec version to count each group once. It checks them
all before it groups any, and refuses the first that's invalid.
@typeParam Ballot - The ballot type's shape.
@param input - The poll's ballots, the ballots its spec version counts, and its parameters and options.
@returns Each group of ballots that mean the same, once, in the order in which each first appears.
@throws An {@link InvalidBallotError} when a ballot breaks a rule of its ballot type, for the first that does.
@throws An {@link InvalidInputError} when the poll's parameters aren't the ones its spec version takes, as {@link ballotChecker} says, or its ballots aren't an array.
@throws A {@link RangeError} when the spec version fixes a parameter that the ballot type doesn't take, which is a bug in the engine.
@example
```ts
const groups = validBallots({ counted: { ballotType: 'multi-choice', fixedParameters: {}, addedParameters: [] }, parameters: { marked: { min: 1, max: 'all' } }, options: ['alice', 'bob'], ballots: [['bob', 'alice'], ['bob'], ['alice', 'bob']] }); // [{ ballot: ['bob', 'alice'], size: 2n }, { ballot: ['bob'], size: 1n }]
```
@since 0.3.0
*/
export function validBallots<Ballot>({
	ballots,
	...against
}: ValidBallotsInput<Ballot>): ValidBallots<Ballot> {
	checkEvery(ballots, ballotChecker(against));
	// Each ballot has just been checked to be its ballot type's shape, which is what this takes.
	const keyOf = ballotTypes[against.counted.ballotType].keyOf as (ballot: Ballot) => string;
	const groups: readonly IdenticalBallots<Ballot>[] = groupBallots(ballots, keyOf);
	return groups as ValidBallots<Ballot>;
}

// Refuses the first of a poll's ballots that's invalid, and ballots that aren't an array: a Map's
// entries, which this would check, aren't what iterating it gives, which would then be grouped.
function checkEvery(ballots: unknown, check: ReturnType<typeof ballotChecker>): void {
	if (!isList(ballots)) {
		const message = `A poll's ballots are an array, not ${kindOf(ballots)}.`;
		throw new InvalidInputError({ path: '/ballots', message });
	}
	for (const [index, ballot] of ballots.entries()) {
		const problems = check(ballot);
		if (problems.length > 0) {
			throw new InvalidBallotError({ index, problems });
		}
	}
}

/**
The parameters a ballot type takes, in the order ballot types version 1's `1.json` lists them.
@param ballotType - Which of version 1's five ballot types.
@returns Each parameter's identifier.
@example
```ts
parametersOf('scored'); // ['marked', 'scale']
```
@since 0.1.0
*/
export function parametersOf(ballotType: BallotTypeId): readonly ParameterId[] {
	return ballotTypes[ballotType].parameters;
}

// The verb a message uses for a ballot of a ballot type marking an option.
type Verb = 'marks' | 'selects' | 'ranks' | 'scores' | 'grades';

// Each ballot type's ballots, once a check has found them valid.
interface Ballots {
	readonly 'single-choice': SingleChoiceBallot;
	readonly 'multi-choice': MultiChoiceBallot;
	readonly ranked: RankedBallot;
	readonly scored: ScoredBallot;
	readonly graded: GradedBallot;
}

// A ballot type as a check reads it: the parameters it takes, in its `1.json`'s order, the verb
// for marking an option, its shape, from the poll's parameters, and what a valid ballot means, as a
// key that it shares exactly with the ballots that mean the same.
interface BallotType<Ballot> {
	readonly parameters: readonly ParameterId[];
	readonly verb: Verb;
	readonly shape: (read: (id: ParameterId) => unknown) => Shape;
	readonly keyOf: (ballot: Ballot) => string;
}

// What a ballot of a ballot type is, and how a check reads what it holds besides the identifiers
// that stand in it: an array's other entries, or an object's values.
type Shape =
	| { readonly holds: 'string' }
	| {
			readonly holds: 'array';
			readonly entry: (reading: Reading, entry: unknown, path: string) => void;
	  }
	| {
			readonly holds: 'object';
			readonly value: (option: string, value: unknown) => Problem | undefined;
	  };

// A problem with a scored or graded ballot's value, which is at its member's path.
type Problem = Omit<BallotProblem, 'path'>;

// Each ballot type of ballot types version 1, by its identifier.
const ballotTypes: { readonly [Id in BallotTypeId]: BallotType<Ballots[Id]> } = {
	'single-choice': {
		parameters: [],
		verb: 'marks',
		shape: () => ({ holds: 'string' }),
		keyOf: singleChoiceKey,
	},
	'multi-choice': {
		parameters: ['marked'],
		verb: 'selects',
		shape: () => ({ holds: 'array', entry: checkNonIdentifier }),
		keyOf: multiChoiceKey,
	},
	ranked: {
		parameters: ['marked', 'equalRankings'],
		verb: 'ranks',
		shape: (read) => {
			const canRankEqually = isTrue('equalRankings', read('equalRankings'));
			return {
				holds: 'array',
				entry: (reading, entry, path) => {
					checkRankedEntry(reading, entry, path, canRankEqually);
				},
			};
		},
		keyOf: rankedKey,
	},
	scored: {
		parameters: ['marked', 'scale'],
		verb: 'scores',
		shape: (read) => {
			const scale = rangeOf('scale', read('scale'));
			return {
				holds: 'object',
				value: (option, score) => scoreProblem(option, score, scale),
			};
		},
		keyOf: scoredKey,
	},
	graded: {
		parameters: ['marked', 'grades'],
		verb: 'grades',
		shape: (read) => {
			const grades = labelsOf('grades', read('grades'));
			return {
				holds: 'object',
				value: (option, grade) => gradeProblem(option, grade, grades),
			};
		},
		keyOf: gradedKey,
	},
};

// What every ballot of a poll is checked against: the poll's options, how many of them a ballot
// marks, and the verb for marking one.
interface Terms {
	readonly options: ReadonlySet<OptionIdentifier>;
	readonly optionCount: number;
	readonly marked: Bounds;
	readonly verb: Verb;
}

// A `count` or `range` parameter's bounds, as numbers: a `count`'s each read against the number of
// options, so `'all'` is that number.
interface Bounds {
	readonly min: number;
	readonly max: number;
}

// A check of one ballot as it goes: what it's checked against, the problems found, and each option
// the ballot marks.
interface Reading {
	readonly terms: Terms;
	readonly problems: BallotProblem[];
	readonly marks: Set<OptionIdentifier>;
}

// Checks one ballot: its shape, then what it holds, in order, then how many options it marks.
function checkOne(
	ballot: unknown,
	ballotType: BallotTypeId,
	shape: Shape,
	terms: Terms,
): readonly BallotProblem[] {
	const reading: Reading = { terms, problems: [], marks: new Set() };
	// Built only for a ballot of another shape, which is its only problem.
	const wrongShape = (): BallotProblem => {
		return {
			rule: 'shape',
			path: '',
			message: `A ${ballotType} ballot is ${shapeNames[shape.holds]}, not ${kindOf(ballot)}.`,
		};
	};
	switch (shape.holds) {
		case 'string': {
			if (typeof ballot !== 'string') {
				return [wrongShape()];
			}
			mark(reading, ballot, '');
			break;
		}
		case 'array': {
			if (!isList(ballot)) {
				return [wrongShape()];
			}
			for (const [index, entry] of ballot.entries()) {
				const path = `/${String(index)}`;
				if (typeof entry === 'string') {
					mark(reading, entry, path);
				} else {
					shape.entry(reading, entry, path);
				}
			}
			break;
		}
		case 'object': {
			if (!isPlainObject(ballot)) {
				return [wrongShape()];
			}
			for (const [option, value] of Object.entries(ballot)) {
				const path = pointerTo(option);
				mark(reading, option, path);
				const problem = shape.value(option, value);
				if (problem !== undefined) {
					reading.problems.push({ ...problem, path });
				}
			}
			break;
		}
	}
	checkMarked(reading);
	return reading.problems;
}

const shapeNames = { string: 'a string', array: 'an array', object: 'an object' } as const;

// An option that a ballot names, where an identifier may stand: it must be one of the poll's, and
// named only once. Either way, the ballot marks it.
function mark(reading: Reading, option: string, path: string): void {
	if (!reading.terms.options.has(option)) {
		reading.problems.push({
			rule: 'option',
			path,
			message:
				option === ''
					? 'An empty string names no option.'
					: `${JSON.stringify(option)} isn't one of the poll's options.`,
		});
	}
	if (reading.marks.has(option)) {
		reading.problems.push({
			rule: 'repeat',
			path,
			message: `${JSON.stringify(option)} appears in the ballot more than once.`,
		});
	}
	reading.marks.add(option);
}

// A multi-choice ballot's entry that isn't a string, where only an identifier may stand.
function checkNonIdentifier(reading: Reading, entry: unknown, path: string): void {
	reading.problems.push({
		rule: 'shape',
		path,
		message: `An entry is an option's identifier, not ${kindOf(entry)}.`,
	});
}

// A ranked ballot's entry that isn't a string: a group, its own problems before its options', or
// something that may not stand there.
function checkRankedEntry(
	reading: Reading,
	entry: unknown,
	path: string,
	canRankEqually: boolean,
): void {
	if (!isList(entry)) {
		reading.problems.push({
			rule: 'shape',
			path,
			message: `An entry is an option's identifier or a group, not ${kindOf(entry)}.`,
		});
		return;
	}
	if (!canRankEqually) {
		reading.problems.push({
			rule: 'equal-rankings',
			path,
			message: "It ranks options equally, which the poll's rules don't allow.",
		});
	}
	if (entry.length < 2) {
		reading.problems.push({
			rule: 'group',
			path,
			message: `A group holds two or more options, not ${String(entry.length)}.`,
		});
	}
	for (const [place, inGroup] of entry.entries()) {
		const placePath = `${path}/${String(place)}`;
		if (typeof inGroup === 'string') {
			mark(reading, inGroup, placePath);
		} else {
			reading.problems.push({
				rule: 'group',
				path: placePath,
				message: `A group holds only options' identifiers, not ${kindOf(inGroup)}.`,
			});
		}
	}
}

// Why a score breaks a rule, if it does.
function scoreProblem(option: string, score: unknown, scale: Bounds): Problem | undefined {
	const whose = `${JSON.stringify(option)}'s score`;
	if (typeof score !== 'number') {
		return { rule: 'score', message: `${whose} is ${kindOf(score)}, not a number.` };
	}
	// eslint-disable-next-line unicorn/prefer-number-is-safe-integer -- An integer outside the safe range breaks a rule of its own, so this tells it from a fraction.
	if (!Number.isInteger(score)) {
		return { rule: 'score', message: `${whose}, ${String(score)}, isn't an integer.` };
	}
	if (!Number.isSafeInteger(score)) {
		return {
			rule: 'safe-integer',
			message: `${whose}, ${String(score)}, isn't a safe integer.`,
		};
	}
	if (score < scale.min) {
		return {
			rule: 'score',
			message: `${whose}, ${String(score)}, is below the scale, which starts at ${String(scale.min)}.`,
		};
	}
	if (score > scale.max) {
		return {
			rule: 'score',
			message: `${whose}, ${String(score)}, is above the scale, which ends at ${String(scale.max)}.`,
		};
	}
	return undefined;
}

// Why a grade breaks a rule, if it does.
function gradeProblem(
	option: string,
	grade: unknown,
	grades: ReadonlySet<string>,
): Problem | undefined {
	const whose = `${JSON.stringify(option)}'s grade`;
	if (typeof grade !== 'string') {
		return {
			rule: 'grade',
			message: `${whose} is ${kindOf(grade)}, not one of the poll's grades.`,
		};
	}
	if (!grades.has(grade)) {
		return {
			rule: 'grade',
			message: `${whose}, ${JSON.stringify(grade)}, isn't one of the poll's grades.`,
		};
	}
	return undefined;
}

// Whether a ballot marks as many options as `marked` allows.
function checkMarked(reading: Reading): void {
	const { size } = reading.marks;
	const { marked } = reading.terms;
	if (size < marked.min || size > marked.max) {
		reading.problems.push({ rule: 'marked', path: '', message: markedMessage(reading) });
	}
}

function markedMessage({ marks, terms }: Reading): string {
	const { size } = marks;
	const { marked, optionCount, verb } = terms;
	if (size === 0) {
		return `It ${verb} no option.`;
	}
	let expected: string;
	if (marked.min === marked.max) {
		expected =
			marked.max === optionCount && optionCount > 1
				? `all ${String(optionCount)}`
				: String(marked.max);
	} else if (size < marked.min) {
		expected = `at least ${String(marked.min)}`;
	} else {
		expected = `at most ${String(marked.max)}`;
	}
	return `It ${verb} ${String(size)} ${size === 1 ? 'option' : 'options'}, not ${expected}.`;
}

// Gives each of the ballot type's parameters, from the poll's or the spec version's fixed ones,
// having checked each the spec version adds, and refused any that the ballot type doesn't take, the
// spec version doesn't add, or the spec version fixes.
function parameterReader(
	{ ballotType, fixedParameters, addedParameters }: CountedBallots,
	taken: readonly ParameterId[],
	parameters: unknown,
	optionCount: number,
): (id: ParameterId) => unknown {
	const takes = new Set<string>(taken);
	for (const id of Object.keys(fixedParameters)) {
		if (!takes.has(id)) {
			throw new RangeError(
				`The poll's spec version fixes ${id}, which a ${ballotType} ballot doesn't take.`,
			);
		}
	}
	if (!isRecord(parameters)) {
		throw parameterError(
			undefined,
			`A poll's parameters are an object, not ${kindOf(parameters)}.`,
		);
	}
	const adds = new Set(addedParameters.map(({ id }) => id));
	for (const { id, kind } of addedParameters) {
		if (!Object.hasOwn(parameters, id)) {
			throw parameterError(
				id,
				`The poll's spec version adds the parameter ${id}, which is missing.`,
			);
		}
		checkKind(id, kind, parameters[id], optionCount);
	}
	for (const id of Object.keys(parameters)) {
		if (!takes.has(id) && !adds.has(id)) {
			throw parameterError(
				id,
				`A ${ballotType} ballot takes no parameter ${JSON.stringify(id)}, and the poll's spec version adds none of that name.`,
			);
		}
		if (Object.hasOwn(fixedParameters, id)) {
			throw parameterError(
				id,
				`The poll's spec version fixes ${id}, so the poll's rules don't set it.`,
			);
		}
	}
	const all: Readonly<Record<string, unknown>> = { ...parameters, ...fixedParameters };
	return (id) => {
		if (!Object.hasOwn(all, id)) {
			throw parameterError(
				id,
				`A ${ballotType} ballot takes the parameter ${id}, which is missing.`,
			);
		}
		return all[id];
	};
}

// Refuses a parameter's value that the parameter format doesn't allow for its kind.
function checkKind(id: string, kind: ParameterKind, value: unknown, optionCount: number): void {
	switch (kind) {
		case 'boolean': {
			isTrue(id, value);
			break;
		}
		case 'count': {
			countOf(id, value, optionCount);
			break;
		}
		case 'range': {
			rangeOf(id, value);
			break;
		}
		case 'labels': {
			labelsOf(id, value);
			break;
		}
		case 'size': {
			sizeOf(id, value);
			break;
		}
	}
}

// A `size` parameter's value: a safe integer of at least 1, which the number of options doesn't
// bound.
function sizeOf(id: string, value: unknown): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
		throw parameterError(
			id,
			`The parameter ${id} must be a safe integer of at least 1, not ${describe(value)}.`,
		);
	}
	return value;
}

// A `count` parameter's value, with each bound read against the number of options.
function countOf(id: string, value: unknown, optionCount: number): Bounds {
	const bounds = minMaxOf(id, value);
	const min = countBound(id, bounds.min, optionCount);
	const max = countBound(id, bounds.max, optionCount);
	if (min > max) {
		throw parameterError(
			id,
			`The parameter ${id}'s min must be no more than its max, each read against the poll's ${String(optionCount)} options.`,
		);
	}
	return { min, max };
}

// One bound of a `count` parameter: `'all'` or a safe integer of at least 1, which stands for the
// number of options when it's larger.
function countBound(id: string, value: unknown, optionCount: number): number {
	if (value === 'all') {
		return optionCount;
	}
	if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) {
		return Math.min(value, optionCount);
	}
	throw parameterError(
		id,
		`The parameter ${id}'s min and max must each be a safe integer of at least 1, or "all", not ${describe(value)}.`,
	);
}

// Whether a `boolean` parameter is `true`.
function isTrue(id: string, value: unknown): boolean {
	if (typeof value !== 'boolean') {
		throw parameterError(
			id,
			`The parameter ${id} must be true or false, not ${describe(value)}.`,
		);
	}
	return value;
}

// A `range` parameter's value: two safe integers, with `min` less than `max`.
function rangeOf(id: string, value: unknown): Bounds {
	const bounds = minMaxOf(id, value);
	const min = rangeBound(id, bounds.min);
	const max = rangeBound(id, bounds.max);
	if (min >= max) {
		throw parameterError(id, `The parameter ${id}'s min must be less than its max.`);
	}
	return { min, max };
}

// One bound of a `range` parameter: a safe integer.
function rangeBound(id: string, value: unknown): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
		throw parameterError(
			id,
			`The parameter ${id}'s min and max must each be a safe integer, not ${describe(value)}.`,
		);
	}
	return value;
}

// A `count` or `range` parameter's value, as written: an object holding `min` and `max`, and
// nothing else.
function minMaxOf(id: string, value: unknown): { readonly min: unknown; readonly max: unknown } {
	if (!isRecord(value) || !hasOnly(value, ['min', 'max'])) {
		throw parameterError(id, `The parameter ${id} must be an object holding only min and max.`);
	}
	return { min: value.min, max: value.max };
}

// A `labels` parameter's value: two or more strings, all different and none empty.
function labelsOf(id: string, value: unknown): ReadonlySet<string> {
	if (!isList(value)) {
		throw parameterError(id, `The parameter ${id} must be an array, not ${kindOf(value)}.`);
	}
	const labels = new Set<string>();
	for (const label of value) {
		if (typeof label !== 'string' || label === '' || labels.has(label)) {
			throw parameterError(
				id,
				`The parameter ${id} must hold different strings, none of them empty, not ${describe(label)}.`,
			);
		}
		labels.add(label);
	}
	if (labels.size < 2) {
		throw parameterError(id, `The parameter ${id} must hold two or more labels.`);
	}
	return labels;
}

// What a check throws for a poll's parameters that can't be counted: an InvalidInputError at the
// parameter, or at the parameters when it names none, as they stand in a count's input.
function parameterError(id: string | undefined, message: string): InvalidInputError {
	const path = `/rules/parameters${id === undefined ? '' : pointerTo(id)}`;
	return new InvalidInputError({ path, message });
}

// A JSON Pointer to an object's member (RFC 6901): `~` and `/` in its name are escaped.
function pointerTo(member: string): string {
	return `/${member.replaceAll('~', '~0').replaceAll('/', '~1')}`;
}

// Whether a value is an object that holds members, as a scored or graded ballot, or a `count` or
// `range` value, does: not null, and not an array.
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Whether a value is an object as JSON makes one, with no prototype but `Object`'s, so not a Map,
// a Date or the like, whose members aren't what it holds.
function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
	if (!isRecord(value)) {
		return false;
	}
	const prototype: unknown = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function isList(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
}

// Whether an object holds these members and no others.
function hasOnly(value: Readonly<Record<string, unknown>>, members: readonly string[]): boolean {
	const own = Object.keys(value);
	return own.length === members.length && members.every((member) => Object.hasOwn(value, member));
}

// What kind of value something is, for a message, without writing the value itself, which could be
// of any size or shape.
function kindOf(value: unknown): string {
	if (value === null) {
		return 'null';
	}
	if (Array.isArray(value)) {
		return 'an array';
	}
	if (typeof value === 'object' && !isPlainObject(value)) {
		// Such as a Map or a Date, by the name its type gives it.
		const name = Object.prototype.toString.call(value).slice(8, -1);
		return `${vowels.has(name.charAt(0)) ? 'an' : 'a'} ${name}`;
	}
	return kinds[typeof value];
}

// The letters that a type's name takes `an` before, such as `an Error`.
const vowels = new Set(['A', 'E', 'I', 'O', 'U']);

// Each type that `typeof` gives, as a message names a value of that type.
const kinds: Readonly<
	Record<
		'string' | 'number' | 'bigint' | 'boolean' | 'symbol' | 'undefined' | 'object' | 'function',
		string
	>
> = {
	string: 'a string',
	number: 'a number',
	bigint: 'a bigint',
	boolean: 'a boolean',
	symbol: 'a symbol',
	undefined: 'undefined',
	object: 'an object',
	function: 'a function',
};

// A parameter's value, for a message: a string or number as itself, anything else by its kind.
function describe(value: unknown): string {
	if (typeof value === 'string') {
		return JSON.stringify(value);
	}
	return typeof value === 'number' ? String(value) : kindOf(value);
}
