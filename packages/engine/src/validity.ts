// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

/** A ballot type's identifier, as ballot types version 1's `1.json` gives it. */
export type BallotTypeId = 'single-choice' | 'multi-choice' | 'ranked' | 'scored' | 'graded';

/** A ballot type's parameter's identifier, as ballot types version 1's `1.json` gives it. */
export type ParameterId = 'marked' | 'equalRankings' | 'scale' | 'grades';

/** The parameters each ballot type takes, by its identifier, in the order its `1.json` lists them. */
export const parametersOf: Readonly<Record<BallotTypeId, readonly ParameterId[]>> = {
	'single-choice': [],
	'multi-choice': ['marked'],
	ranked: ['marked', 'equalRankings'],
	scored: ['marked', 'scale'],
	graded: ['marked', 'grades'],
};

/**
A rule of ballot types version 1 that a ballot can break, one for each rule it states
(docs/methods/ballot-types/1.md, "Validity" and each ballot type's section):

- `shape`: a ballot is the shape its ballot type gives, and holds an option's identifier, a string,
  wherever it names one;
- `option`: each option it names is one of its poll's options;
- `repeat`: no option appears in it more than once;
- `marked`: it marks as many options as `marked` allows;
- `safe-integer`: every integer in it is in JavaScript's safe range;
- `equal-rankings`: a ranked ballot's entry is a group only when `equalRankings` is `true`;
- `group`: a group holds two or more options' identifiers, and nothing else;
- `score`: each score is an integer from `scale`'s `min` to its `max`;
- `grade`: each grade is exactly one of `grades`.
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

/** One rule that a ballot breaks, and where in the ballot it breaks it. */
export interface BallotProblem {
	/** The rule it breaks, which never changes, for code to act on. */
	readonly rule: ValidityRule;
	/**
	Where in the ballot it breaks it, as a JSON Pointer (RFC 6901) into the ballot: `''` for the
	whole ballot, `/2` for an entry, `/1/0` for a group's member, or `/alice` for a scored or graded
	ballot's member.
	*/
	readonly path: string;
	/** Why the ballot breaks it, for a person to read. Its wording may change. */
	readonly message: string;
}

/** What {@link ballotChecker} checks a poll's ballots against. */
export interface CheckerInput {
	/** The ballot type that the poll's voting method counts. */
	readonly ballotType: BallotTypeId;
	/** Each of the ballot type's parameters that the poll's spec version fixes, at the value it fixes it, as its `<n>.json`'s `fixedParameters` gives them. */
	readonly fixedParameters: Readonly<Record<string, unknown>>;
	/** The poll's parameters, as its rules give them: each of the ballot type's that the spec version doesn't fix, and no others. */
	readonly parameters: unknown;
	/** The poll's options, each once. */
	readonly options: readonly OptionIdentifier[];
}

/**
Makes the check of a poll's ballots against its ballot type, with the parameters its rules give
and any its spec version fixes, as ballot types version 1 defines them
(docs/methods/ballot-types/1.md). The check takes a ballot of any shape, such as parsed JSON, and
gives every rule it breaks, in the order the ballot holds what each concerns, with those that
concern the whole ballot last. A ballot that isn't its ballot type's shape breaks only `shape`. A
ballot marks each option it names wherever an identifier may stand, once, whether or not it's one
of the poll's.
@param input - The ballot type, the parameters its spec version fixes, and the poll's parameters and options.
@returns The check, which gives a ballot's problems, or none when it's valid.
@throws A {@link RangeError} when the poll's parameters aren't an object, leave out one that the ballot type takes and the spec version doesn't fix, hold one that the ballot type doesn't take or the spec version fixes, or hold one that the parameter format refuses (docs/methods/README.md, "The parameter format").
@example
```ts
const check = ballotChecker({ ballotType: 'multi-choice', fixedParameters: {}, parameters: { marked: { min: 1, max: 'all' } }, options: ['alice', 'bob'] });
const problems = check(['bob', 'alice', 'bob']); // [{ rule: 'repeat', path: '/2', message: '"bob" appears in the ballot more than once.' }]
```
*/
export function ballotChecker({
	ballotType,
	fixedParameters,
	parameters,
	options,
}: CheckerInput): (ballot: unknown) => readonly BallotProblem[] {
	const read = parameterReader(ballotType, fixedParameters, parameters);
	const poll: Poll = { options: new Set(options), size: options.length };
	switch (ballotType) {
		case 'single-choice': {
			return (ballot) => checkSingleChoice(ballot, poll);
		}
		case 'multi-choice': {
			const marked = countOf('marked', read('marked'), poll.size);
			return (ballot) => checkMultiChoice(ballot, poll, marked);
		}
		case 'ranked': {
			const marked = countOf('marked', read('marked'), poll.size);
			const canRankEqually = isTrue('equalRankings', read('equalRankings'));
			return (ballot) => checkRanked(ballot, poll, marked, canRankEqually);
		}
		case 'scored': {
			const marked = countOf('marked', read('marked'), poll.size);
			const scale = rangeOf('scale', read('scale'));
			return (ballot) => checkScored(ballot, poll, marked, scale);
		}
		case 'graded': {
			const marked = countOf('marked', read('marked'), poll.size);
			const grades = labelsOf('grades', read('grades'));
			return (ballot) => checkGraded(ballot, poll, marked, grades);
		}
	}
}

// A poll's options, as a check looks them up, and how many there are.
interface Poll {
	readonly options: ReadonlySet<OptionIdentifier>;
	readonly size: number;
}

// A `count` or `range` parameter's bounds, as numbers: a `count`'s each read against the number of
// options, so `'all'` is that number.
interface Bounds {
	readonly min: number;
	readonly max: number;
}

// What a check has found in a ballot so far: the problems, and each option the ballot names.
interface Findings {
	readonly problems: BallotProblem[];
	readonly named: Set<string>;
}

// Gives each of the ballot type's parameters, from the poll's or the spec version's fixed ones,
// having refused parameters that the ballot type doesn't take or the spec version fixes.
function parameterReader(
	ballotType: BallotTypeId,
	fixedParameters: Readonly<Record<string, unknown>>,
	parameters: unknown,
): (id: ParameterId) => unknown {
	if (!isRecord(parameters)) {
		throw new RangeError(`A poll's parameters are an object, not ${kindOf(parameters)}.`);
	}
	const takes = new Set<string>(parametersOf[ballotType]);
	for (const id of Object.keys(parameters)) {
		if (!takes.has(id)) {
			throw new RangeError(
				`A ${ballotType} ballot takes no parameter ${JSON.stringify(id)}.`,
			);
		}
		if (Object.hasOwn(fixedParameters, id)) {
			throw new RangeError(
				`The poll's spec version fixes ${id}, so the poll's rules don't set it.`,
			);
		}
	}
	const all: Readonly<Record<string, unknown>> = { ...parameters, ...fixedParameters };
	return (id) => {
		if (!Object.hasOwn(all, id)) {
			throw new RangeError(
				`A ${ballotType} ballot takes the parameter ${id}, which is missing.`,
			);
		}
		return all[id];
	};
}

// A `count` parameter's value, with each bound read against the number of options.
function countOf(id: ParameterId, value: unknown, size: number): Bounds {
	if (!isRecord(value) || !hasOnly(value, ['min', 'max'])) {
		throw new RangeError(`The parameter ${id} must be an object holding only min and max.`);
	}
	const min = countBound(id, value.min, size);
	const max = countBound(id, value.max, size);
	if (min > max) {
		throw new RangeError(
			`The parameter ${id}'s min must be no more than its max, each read against the poll's ${String(size)} options.`,
		);
	}
	return { min, max };
}

// One bound of a `count` parameter: `'all'` or a safe integer of at least 1, which stands for the
// number of options when it's larger.
function countBound(id: ParameterId, value: unknown, size: number): number {
	if (value === 'all') {
		return size;
	}
	if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1) {
		return Math.min(value, size);
	}
	throw new RangeError(
		`The parameter ${id}'s min and max must each be a safe integer of at least 1, or "all", not ${describe(value)}.`,
	);
}

// Whether a `boolean` parameter is `true`.
function isTrue(id: ParameterId, value: unknown): boolean {
	if (typeof value !== 'boolean') {
		throw new RangeError(`The parameter ${id} must be true or false, not ${describe(value)}.`);
	}
	return value;
}

// A `range` parameter's value: two safe integers, with `min` less than `max`.
function rangeOf(id: ParameterId, value: unknown): Bounds {
	if (!isRecord(value) || !hasOnly(value, ['min', 'max'])) {
		throw new RangeError(`The parameter ${id} must be an object holding only min and max.`);
	}
	const min = rangeBound(id, value.min);
	const max = rangeBound(id, value.max);
	if (min >= max) {
		throw new RangeError(`The parameter ${id}'s min must be less than its max.`);
	}
	return { min, max };
}

// One bound of a `range` parameter: a safe integer.
function rangeBound(id: ParameterId, value: unknown): number {
	if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
		throw new RangeError(
			`The parameter ${id}'s min and max must each be a safe integer, not ${describe(value)}.`,
		);
	}
	return value;
}

// A `labels` parameter's value: two or more strings, all different and none empty.
function labelsOf(id: ParameterId, value: unknown): ReadonlySet<string> {
	if (!isList(value)) {
		throw new RangeError(`The parameter ${id} must be an array, not ${kindOf(value)}.`);
	}
	const labels = new Set<string>();
	for (const label of value) {
		if (typeof label !== 'string' || label === '' || labels.has(label)) {
			throw new RangeError(
				`The parameter ${id} must hold different strings, none of them empty, not ${describe(label)}.`,
			);
		}
		labels.add(label);
	}
	if (labels.size < 2) {
		throw new RangeError(`The parameter ${id} must hold two or more labels.`);
	}
	return labels;
}

function checkSingleChoice(ballot: unknown, poll: Poll): readonly BallotProblem[] {
	if (typeof ballot !== 'string') {
		return [shapeProblem('A single-choice ballot is a string', ballot)];
	}
	const findings = emptyFindings();
	name(ballot, '', poll, findings);
	return findings.problems;
}

function checkMultiChoice(ballot: unknown, poll: Poll, marked: Bounds): readonly BallotProblem[] {
	if (!isList(ballot)) {
		return [shapeProblem('A multi-choice ballot is an array', ballot)];
	}
	const findings = emptyFindings();
	for (const [index, entry] of ballot.entries()) {
		const path = `/${String(index)}`;
		if (typeof entry === 'string') {
			name(entry, path, poll, findings);
		} else {
			findings.problems.push({
				rule: 'shape',
				path,
				message: `An entry is an option's identifier, not ${kindOf(entry)}.`,
			});
		}
	}
	checkMarked(findings, marked, 'selects', poll);
	return findings.problems;
}

function checkRanked(
	ballot: unknown,
	poll: Poll,
	marked: Bounds,
	canRankEqually: boolean,
): readonly BallotProblem[] {
	if (!isList(ballot)) {
		return [shapeProblem('A ranked ballot is an array', ballot)];
	}
	const findings = emptyFindings();
	for (const [index, entry] of ballot.entries()) {
		const path = `/${String(index)}`;
		if (typeof entry === 'string') {
			name(entry, path, poll, findings);
		} else if (isList(entry)) {
			checkGroup(entry, path, poll, findings, canRankEqually);
		} else {
			findings.problems.push({
				rule: 'shape',
				path,
				message: `An entry is an option's identifier or a group, not ${kindOf(entry)}.`,
			});
		}
	}
	checkMarked(findings, marked, 'ranks', poll);
	return findings.problems;
}

// A ranked ballot's group: its own problems, then its members'.
function checkGroup(
	group: readonly unknown[],
	path: string,
	poll: Poll,
	findings: Findings,
	canRankEqually: boolean,
): void {
	if (!canRankEqually) {
		findings.problems.push({
			rule: 'equal-rankings',
			path,
			message: "It ranks options equally, which the poll's rules don't allow.",
		});
	}
	if (group.length < 2) {
		findings.problems.push({
			rule: 'group',
			path,
			message: `A group holds two or more options, not ${String(group.length)}.`,
		});
	}
	for (const [place, member] of group.entries()) {
		const memberPath = `${path}/${String(place)}`;
		if (typeof member === 'string') {
			name(member, memberPath, poll, findings);
		} else {
			findings.problems.push({
				rule: 'group',
				path: memberPath,
				message: `A group holds only options' identifiers, not ${kindOf(member)}.`,
			});
		}
	}
}

function checkScored(
	ballot: unknown,
	poll: Poll,
	marked: Bounds,
	scale: Bounds,
): readonly BallotProblem[] {
	if (!isRecord(ballot)) {
		return [shapeProblem('A scored ballot is an object', ballot)];
	}
	const findings = emptyFindings();
	for (const [option, score] of Object.entries(ballot)) {
		const path = pointerTo(option);
		name(option, path, poll, findings);
		const problem = scoreProblem(option, score, scale);
		if (problem !== undefined) {
			findings.problems.push({ ...problem, path });
		}
	}
	checkMarked(findings, marked, 'scores', poll);
	return findings.problems;
}

// Why a score breaks a rule, if it does.
function scoreProblem(
	option: string,
	score: unknown,
	scale: Bounds,
): Omit<BallotProblem, 'path'> | undefined {
	const whose = `${JSON.stringify(option)}'s score`;
	if (typeof score !== 'number') {
		return { rule: 'score', message: `${whose} is ${kindOf(score)}, not an integer.` };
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

function checkGraded(
	ballot: unknown,
	poll: Poll,
	marked: Bounds,
	grades: ReadonlySet<string>,
): readonly BallotProblem[] {
	if (!isRecord(ballot)) {
		return [shapeProblem('A graded ballot is an object', ballot)];
	}
	const findings = emptyFindings();
	for (const [option, grade] of Object.entries(ballot)) {
		const path = pointerTo(option);
		name(option, path, poll, findings);
		const whose = `${JSON.stringify(option)}'s grade`;
		if (typeof grade !== 'string') {
			findings.problems.push({
				rule: 'grade',
				path,
				message: `${whose} is ${kindOf(grade)}, not one of the poll's grades.`,
			});
		} else if (!grades.has(grade)) {
			findings.problems.push({
				rule: 'grade',
				path,
				message: `${whose}, ${JSON.stringify(grade)}, isn't one of the poll's grades.`,
			});
		}
	}
	checkMarked(findings, marked, 'grades', poll);
	return findings.problems;
}

function emptyFindings(): Findings {
	return { problems: [], named: new Set() };
}

// An option that a ballot names, where an identifier may stand: it must be one of the poll's, and
// named only once. Either way, the ballot marks it.
function name(option: string, path: string, poll: Poll, findings: Findings): void {
	if (!poll.options.has(option)) {
		findings.problems.push({
			rule: 'option',
			path,
			message:
				option === ''
					? 'An empty string names no option.'
					: `${JSON.stringify(option)} isn't one of the poll's options.`,
		});
	}
	if (findings.named.has(option)) {
		findings.problems.push({
			rule: 'repeat',
			path,
			message: `${JSON.stringify(option)} appears in the ballot more than once.`,
		});
	}
	findings.named.add(option);
}

// Whether a ballot marks as many options as `marked` allows.
function checkMarked(findings: Findings, marked: Bounds, verb: string, poll: Poll): void {
	const { size } = findings.named;
	if (size >= marked.min && size <= marked.max) {
		return;
	}
	findings.problems.push({
		rule: 'marked',
		path: '',
		message: markedMessage(size, marked, verb, poll),
	});
}

function markedMessage(size: number, marked: Bounds, verb: string, poll: Poll): string {
	if (size === 0) {
		return `It ${verb} no option.`;
	}
	let expected: string;
	if (marked.min === marked.max) {
		expected =
			marked.max === poll.size && poll.size > 1
				? `all ${String(poll.size)}`
				: String(marked.max);
	} else if (size < marked.min) {
		expected = `at least ${String(marked.min)}`;
	} else {
		expected = `at most ${String(marked.max)}`;
	}
	return `It ${verb} ${String(size)} ${size === 1 ? 'option' : 'options'}, not ${expected}.`;
}

// A ballot that isn't its ballot type's shape, which is its only problem.
function shapeProblem(expected: string, ballot: unknown): BallotProblem {
	return { rule: 'shape', path: '', message: `${expected}, not ${kindOf(ballot)}.` };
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
	return Array.isArray(value) ? 'an array' : kinds[typeof value];
}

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
