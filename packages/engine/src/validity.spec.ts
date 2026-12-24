// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Ballot types version 1's validity rules (docs/methods/ballot-types/1.md): every example it gives, copied from each ballot type's section as it's written there, then each rule where the examples leave a gap, the parameters' own rules, and properties that hold for any ballot.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import ballotTypesFile from '../../../docs/methods/ballot-types/1.json' with { type: 'json' };
import { integer } from './integer.ts';
import { InvalidBallotError } from './invalid-ballot.ts';
import { InvalidInputError } from './invalid-input.ts';
import {
	ballotChecker,
	parametersOf,
	validBallots,
	type BallotProblem,
	type BallotTypeId,
	type CountedBallots,
	type ValidBallots,
	type ValidityRule,
} from './validity.ts';

/* eslint-disable unicorn/no-null -- A ballot is a JSON value, which can be null. */

// The example poll's options (docs/methods/ballot-types/1.md, "The example poll").
const options = ['alice', 'bob', 'carol', 'dave'];

// Checks a ballot of a ballot type, with the parameters given and none fixed, in a poll with the
// example poll's options unless it's given its own.
function check(
	ballotType: BallotTypeId,
	parameters: unknown,
	ballot: unknown,
	pollOptions: readonly string[] = options,
): readonly BallotProblem[] {
	return ballotChecker({ counted: counted(ballotType), parameters, options: pollOptions })(
		ballot,
	);
}

// The ballots a spec version counts, of a ballot type, with any parameters it fixes and none it adds
// unless it's given them.
function counted(
	ballotType: BallotTypeId,
	fixedParameters: CountedBallots['fixedParameters'] = {},
	addedParameters: CountedBallots['addedParameters'] = [],
): CountedBallots {
	return { ballotType, fixedParameters, addedParameters };
}

// Each rule a ballot breaks, and where.
function brokenAt(problems: readonly BallotProblem[]): (readonly [ValidityRule, string])[] {
	return problems.map(({ rule, path }) => [rule, path] as const);
}

// The examples given with one set of parameters: each valid ballot, and each invalid one with the
// rule its "Why" gives and where in the ballot it breaks it.
interface Examples {
	readonly section: string;
	readonly ballotType: BallotTypeId;
	readonly parameters: Readonly<Record<string, unknown>>;
	readonly valid: readonly unknown[];
	readonly invalid: readonly (readonly [ballot: unknown, rule: ValidityRule, path: string])[];
}

const anyNumber = { min: 1, max: 'all' };
const every = { min: 'all', max: 'all' };
const grades = ['Excellent', 'Good', 'Acceptable', 'Poor', 'Reject'];

const examples: readonly Examples[] = [
	{
		section: 'Single choice',
		ballotType: 'single-choice',
		parameters: {},
		valid: ['carol'],
		invalid: [
			['erin', 'option', ''],
			['', 'option', ''],
			[['carol'], 'shape', ''],
		],
	},
	{
		section: 'Multi-choice',
		ballotType: 'multi-choice',
		parameters: { marked: anyNumber },
		valid: [['carol'], ['bob', 'alice'], ['alice', 'bob', 'carol', 'dave']],
		invalid: [
			[[], 'marked', ''],
			[['alice', 'alice'], 'repeat', '/1'],
			[['alice', 'erin'], 'option', '/1'],
			['alice', 'shape', ''],
		],
	},
	{
		section: 'Multi-choice',
		ballotType: 'multi-choice',
		parameters: { marked: { min: 2, max: 2 } },
		valid: [['alice', 'dave']],
		invalid: [
			[['alice'], 'marked', ''],
			[['alice', 'bob', 'carol'], 'marked', ''],
		],
	},
	{
		section: 'Ranked',
		ballotType: 'ranked',
		parameters: { marked: anyNumber, equalRankings: false },
		valid: [['carol'], ['bob', 'alice', 'dave', 'carol']],
		invalid: [
			[[], 'marked', ''],
			[['alice', 'bob', 'alice'], 'repeat', '/2'],
			[['alice', ['bob', 'carol']], 'equal-rankings', '/1'],
		],
	},
	{
		section: 'Ranked',
		ballotType: 'ranked',
		parameters: { marked: every, equalRankings: true },
		valid: [
			['alice', ['bob', 'carol'], 'dave'],
			[
				['dave', 'alice'],
				['carol', 'bob'],
			],
			['dave', 'carol', 'bob', 'alice'],
		],
		invalid: [
			[['alice', ['bob', 'carol']], 'marked', ''],
			[['alice', ['bob'], 'carol', 'dave'], 'group', '/1'],
			[['alice', [], 'bob', 'carol', 'dave'], 'group', '/1'],
			[['alice', ['bob', ['carol', 'dave']]], 'group', '/1/1'],
		],
	},
	{
		section: 'Scored',
		ballotType: 'scored',
		parameters: { marked: anyNumber, scale: { min: 0, max: 5 } },
		valid: [{ carol: 3 }, { alice: 5, bob: 0, carol: 0, dave: 2 }],
		invalid: [
			[{}, 'marked', ''],
			[{ alice: 6 }, 'score', '/alice'],
			[{ alice: -1 }, 'score', '/alice'],
			[{ alice: 2.5 }, 'score', '/alice'],
			[{ alice: '5' }, 'score', '/alice'],
			[{ erin: 1 }, 'option', '/erin'],
		],
	},
	{
		section: 'Scored',
		ballotType: 'scored',
		parameters: { marked: every, scale: { min: -2, max: 2 } },
		valid: [{ alice: -2, bob: 0, carol: 2, dave: 1 }],
		invalid: [[{ alice: 2, bob: 1 }, 'marked', '']],
	},
	{
		section: 'Graded',
		ballotType: 'graded',
		parameters: { marked: every, grades },
		valid: [{ alice: 'Good', bob: 'Reject', carol: 'Excellent', dave: 'Good' }],
		invalid: [
			[{ alice: 'good', bob: 'Reject', carol: 'Excellent', dave: 'Good' }, 'grade', '/alice'],
			[
				{ alice: 'Great', bob: 'Reject', carol: 'Excellent', dave: 'Good' },
				'grade',
				'/alice',
			],
			[{ alice: 1, bob: 'Reject', carol: 'Excellent', dave: 'Good' }, 'grade', '/alice'],
			[{ alice: 'Good', bob: 'Reject', carol: 'Excellent' }, 'marked', ''],
		],
	},
];

describe("ballot types version 1's examples", () => {
	describe.each(examples)(
		'$section, with $parameters',
		({ ballotType, parameters, valid, invalid }) => {
			it.each(valid.map((ballot) => [JSON.stringify(ballot), ballot]))(
				'accepts %s',
				(_, ballot) => {
					expect(check(ballotType, parameters, ballot)).toStrictEqual([]);
				},
			);

			it.each(
				invalid.map(([ballot, rule, path]) => [JSON.stringify(ballot), ballot, rule, path]),
			)('refuses %s, which breaks %s at %j', (_, ballot, rule, path) => {
				expect(brokenAt(check(ballotType, parameters, ballot))).toContainEqual([
					rule,
					path,
				]);
			});
		},
	);
});

describe('the rules every ballot type has', () => {
	it("refuses an option that isn't the poll's, or that is empty, wherever it is named", () => {
		expect(check('multi-choice', { marked: anyNumber }, ['erin', ''])).toStrictEqual([
			{ rule: 'option', path: '/0', message: '"erin" isn\'t one of the poll\'s options.' },
			{ rule: 'option', path: '/1', message: 'An empty string names no option.' },
		]);
		expect(check('graded', { marked: anyNumber, grades }, { '': 'Good' })).toStrictEqual([
			{ rule: 'option', path: '/', message: 'An empty string names no option.' },
		]);
	});

	it('refuses an option named twice, in a group as anywhere else', () => {
		expect(
			check('ranked', { marked: anyNumber, equalRankings: true }, [
				'alice',
				['bob', 'alice'],
			]),
		).toStrictEqual([
			{
				rule: 'repeat',
				path: '/1/1',
				message: '"alice" appears in the ballot more than once.',
			},
		]);
	});

	describe('marks', () => {
		it('each distinct option a ballot names, so a repeat marks one, and an unknown one marks one', () => {
			const twice = check('multi-choice', { marked: { min: 2, max: 2 } }, ['alice', 'alice']);
			expect(twice.map(({ rule }) => rule)).toStrictEqual(['repeat', 'marked']);
			const unknown = check('multi-choice', { marked: { min: 2, max: 2 } }, [
				'alice',
				'erin',
			]);
			expect(unknown.map(({ rule }) => rule)).toStrictEqual(['option']);
		});

		it('the options in a group, even one that breaks a rule, but nothing nested in it', () => {
			const ofOne = check('ranked', { marked: every, equalRankings: true }, [
				'alice',
				['bob'],
				'carol',
				'dave',
			]);
			expect(ofOne.map(({ rule }) => rule)).toStrictEqual(['group']);
			const nested = check('ranked', { marked: every, equalRankings: true }, [
				'alice',
				['bob', ['carol', 'dave']],
			]);
			expect(nested).toStrictEqual([
				{
					rule: 'group',
					path: '/1/1',
					message: "A group holds only options' identifiers, not an array.",
				},
				{ rule: 'marked', path: '', message: 'It ranks 2 options, not all 4.' },
			]);
		});

		it.each([
			['at least six, of four options', { min: 6, max: 'all' }, 4, []],
			['at least six, of four options, but three', { min: 6, max: 'all' }, 3, ['marked']],
			['up to five, of four options', { min: 1, max: 5 }, 4, []],
			['exactly three, of four options', { min: 3, max: 3 }, 3, []],
			['exactly three, of four options, but two', { min: 3, max: 3 }, 2, ['marked']],
			['from five to four, which is four to four', { min: 5, max: 4 }, 4, []],
		])(
			'as many options as %s allows, read against the poll',
			(_, marked, howMany: number, rules) => {
				const ballot = options.slice(0, howMany);
				expect(
					check('ranked', { marked, equalRankings: false }, ballot).map(
						({ rule }) => rule,
					),
				).toStrictEqual(rules);
			},
		);

		it.each([
			[[], { min: 1, max: 'all' }, options, 'It selects no option.'],
			[['alice'], { min: 2, max: 3 }, options, 'It selects 1 option, not at least 2.'],
			[options, { min: 1, max: 3 }, options, 'It selects 4 options, not at most 3.'],
			[['alice', 'bob'], { min: 3, max: 3 }, options, 'It selects 2 options, not 3.'],
			[['alice'], every, options, 'It selects 1 option, not all 4.'],
			[['alice', 'erin'], every, ['alice'], 'It selects 2 options, not 1.'],
		])('and says why %j breaks marked of %j', (ballot, marked, pollOptions, message) => {
			const problems = check('multi-choice', { marked }, ballot, pollOptions);
			expect(problems.at(-1)).toStrictEqual({ rule: 'marked', path: '', message });
		});

		it('scores and grades as ranks, in their own words', () => {
			expect(
				check('scored', { marked: every, scale: { min: 0, max: 5 } }, { alice: 1 }),
			).toStrictEqual([
				{ rule: 'marked', path: '', message: 'It scores 1 option, not all 4.' },
			]);
			expect(check('graded', { marked: every, grades }, { alice: 'Good' })).toStrictEqual([
				{ rule: 'marked', path: '', message: 'It grades 1 option, not all 4.' },
			]);
		});
	});

	it('refuses an integer score outside the safe range, as that alone', () => {
		const largest = Number.MAX_SAFE_INTEGER;
		const scale = { min: -largest, max: largest };
		expect(check('scored', { marked: anyNumber, scale }, { alice: largest + 1 })).toStrictEqual(
			[
				{
					rule: 'safe-integer',
					path: '/alice',
					message: '"alice"\'s score, 9007199254740992, isn\'t a safe integer.',
				},
			],
		);
		expect(check('scored', { marked: anyNumber, scale }, { alice: largest })).toStrictEqual([]);
	});
});

describe('the shape of a ballot', () => {
	it.each([
		['single-choice', {}, null, 'A single-choice ballot is a string, not null.'],
		[
			'multi-choice',
			{ marked: anyNumber },
			{ alice: true },
			'A multi-choice ballot is an array, not an object.',
		],
		[
			'ranked',
			{ marked: anyNumber, equalRankings: true },
			'alice',
			'A ranked ballot is an array, not a string.',
		],
		[
			'scored',
			{ marked: anyNumber, scale: { min: 0, max: 5 } },
			[],
			'A scored ballot is an object, not an array.',
		],
		['graded', { marked: anyNumber, grades }, 3, 'A graded ballot is an object, not a number.'],
	] as const)(
		'refuses a %s ballot of another shape, as that alone',
		(ballotType, parameters, ballot, message) => {
			expect(check(ballotType, parameters, ballot)).toStrictEqual([
				{ rule: 'shape', path: '', message },
			]);
		},
	);

	it('refuses an entry that is not an identifier, or in a ranked ballot a group', () => {
		expect(check('multi-choice', { marked: anyNumber }, ['alice', 1])).toStrictEqual([
			{
				rule: 'shape',
				path: '/1',
				message: "An entry is an option's identifier, not a number.",
			},
		]);
		expect(
			check('ranked', { marked: anyNumber, equalRankings: true }, [null, 'alice']),
		).toStrictEqual([
			{
				rule: 'shape',
				path: '/0',
				message: "An entry is an option's identifier or a group, not null.",
			},
		]);
	});

	it('refuses a group of one that equal rankings would forbid anyway, for both, before its options', () => {
		expect(
			check('ranked', { marked: anyNumber, equalRankings: false }, [['erin']]),
		).toStrictEqual([
			{
				rule: 'equal-rankings',
				path: '/0',
				message: "It ranks options equally, which the poll's rules don't allow.",
			},
			{ rule: 'group', path: '/0', message: 'A group holds two or more options, not 1.' },
			{ rule: 'option', path: '/0/0', message: '"erin" isn\'t one of the poll\'s options.' },
		]);
	});

	it.each([
		[NaN, '"alice"\'s score, NaN, isn\'t an integer.'],
		[Infinity, '"alice"\'s score, Infinity, isn\'t an integer.'],
		[6, '"alice"\'s score, 6, is above the scale, which ends at 5.'],
		[-1, '"alice"\'s score, -1, is below the scale, which starts at 0.'],
		[true, '"alice"\'s score is a boolean, not a number.'],
		[5n, '"alice"\'s score is a bigint, not a number.'],
	])('refuses a score of %s', (score, message) => {
		const ballot = Object.fromEntries([['alice', score]]);
		expect(
			check('scored', { marked: anyNumber, scale: { min: 0, max: 5 } }, ballot),
		).toStrictEqual([{ rule: 'score', path: '/alice', message }]);
	});

	it.each([
		[
			'a string, by its case',
			'good',
			'"alice"\'s grade, "good", isn\'t one of the poll\'s grades.',
		],
		['a number', 1, '"alice"\'s grade is a number, not one of the poll\'s grades.'],
		['a bigint', 1n, '"alice"\'s grade is a bigint, not one of the poll\'s grades.'],
		[
			'a symbol',
			Symbol('Good'),
			'"alice"\'s grade is a symbol, not one of the poll\'s grades.',
		],
		['undefined', undefined, '"alice"\'s grade is undefined, not one of the poll\'s grades.'],
		['an object', { Good: 1 }, '"alice"\'s grade is an object, not one of the poll\'s grades.'],
		[
			'a function',
			() => 'Good',
			'"alice"\'s grade is a function, not one of the poll\'s grades.',
		],
		['an array', ['Good'], '"alice"\'s grade is an array, not one of the poll\'s grades.'],
		['null', null, '"alice"\'s grade is null, not one of the poll\'s grades.'],
	])('refuses a grade that is %s', (_, grade, message) => {
		const ballot = Object.fromEntries([['alice', grade]]);
		expect(check('graded', { marked: anyNumber, grades }, ballot)).toStrictEqual([
			{ rule: 'grade', path: '/alice', message },
		]);
	});

	it('refuses an object that JSON would not make, such as a Map, as a scored ballot', () => {
		const parameters = { marked: anyNumber, scale: { min: 0, max: 5 } };
		for (const [ballot, kind] of [
			[new Map([['alice', 1]]), 'a Map'],
			[new Set(['alice']), 'a Set'],
			[new Error('alice'), 'an Error'],
		] as const) {
			expect(check('scored', parameters, ballot)).toStrictEqual([
				{ rule: 'shape', path: '', message: `A scored ballot is an object, not ${kind}.` },
			]);
		}
		const bare = Object.assign(Object.create(null) as Record<string, unknown>, { alice: 1 });
		expect(check('scored', parameters, bare)).toStrictEqual([]);
	});

	it("points at a member whose name holds JSON Pointer's own characters", () => {
		const ballot = { 'a/b': 1, 'c~d': 1 };
		expect(
			check('scored', { marked: anyNumber, scale: { min: 0, max: 5 } }, ballot).map(
				({ path }) => path,
			),
		).toStrictEqual(['/a~1b', '/c~0d']);
	});

	it("takes identifiers named like an object's own properties, or an array index, as any other", () => {
		const named = ['__proto__', 'constructor', 'toString', '1'];
		const ballot = JSON.parse(
			'{ "__proto__": 2, "constructor": 1, "toString": 0, "1": 3 }',
		) as unknown;
		const parameters = { marked: anyNumber, scale: { min: 0, max: 5 } };
		expect(check('scored', parameters, ballot, named)).toStrictEqual([]);
		expect(brokenAt(check('scored', parameters, ballot))).toStrictEqual([
			['option', '/1'],
			['option', '/__proto__'],
			['option', '/constructor'],
			['option', '/toString'],
		]);
		expect(check('multi-choice', { marked: anyNumber }, ['__proto__'], named)).toStrictEqual(
			[],
		);
	});

	it('lists the problems in the order the ballot holds what they concern, with the whole ballot last', () => {
		const problems = check('ranked', { marked: { min: 1, max: 1 }, equalRankings: false }, [
			'erin',
			['alice', 'alice'],
			3,
		]);
		expect(brokenAt(problems)).toStrictEqual([
			['option', '/0'],
			['equal-rankings', '/1'],
			['repeat', '/1/1'],
			['shape', '/2'],
			['marked', ''],
		]);
	});
});

describe('the parameters', () => {
	it('are those each ballot type takes in its 1.json', () => {
		const taken = Object.fromEntries(
			ballotTypesFile.ballotTypes.map(({ id, parameters }) => [id, parameters]),
		);
		const ballotTypes = ballotTypesFile.ballotTypes.map(({ id }) => id as BallotTypeId);
		expect(Object.fromEntries(ballotTypes.map((id) => [id, parametersOf(id)]))).toStrictEqual(
			taken,
		);
	});

	it('apply those a spec version fixes', () => {
		const fixed = ballotChecker({
			counted: counted('ranked', { equalRankings: false }),
			parameters: { marked: anyNumber },
			options,
		});
		expect(fixed(['alice', ['bob', 'carol']]).map(({ rule }) => rule)).toStrictEqual([
			'equal-rankings',
		]);
	});

	it.each([
		['are not an object', 'ranked', null],
		['are an array', 'single-choice', []],
		['leave one out', 'multi-choice', {}],
		['hold one the ballot type does not take', 'single-choice', { marked: anyNumber }],
		['hold one no ballot type takes', 'multi-choice', { marked: anyNumber, seats: 1 }],
		[
			'hold __proto__',
			'single-choice',
			JSON.parse('{ "__proto__": { "marked": 1 } }') as unknown,
		],
		['give marked as a number', 'multi-choice', { marked: 1 }],
		['give marked a member more', 'multi-choice', { marked: { min: 1, max: 2, exactly: 2 } }],
		['give marked no max', 'multi-choice', { marked: { min: 1 } }],
		['give marked a min of 0', 'multi-choice', { marked: { min: 0, max: 'all' } }],
		[
			'give marked a min that is a fraction',
			'multi-choice',
			{ marked: { min: 1.5, max: 'all' } },
		],
		[
			'give marked a min that is a string',
			'multi-choice',
			{ marked: { min: '1', max: 'all' } },
		],
		['give marked a max of "any"', 'multi-choice', { marked: { min: 1, max: 'any' } }],
		[
			'give marked a max beyond the safe range',
			'multi-choice',
			{ marked: { min: 1, max: 2 ** 53 } },
		],
		['give marked a max of null', 'multi-choice', { marked: { min: 1, max: null } }],
		['give marked a min more than its max', 'multi-choice', { marked: { min: 3, max: 2 } }],
		['give equalRankings as a string', 'ranked', { marked: anyNumber, equalRankings: 'yes' }],
		['give scale as an array', 'scored', { marked: anyNumber, scale: [0, 5] }],
		[
			'give scale a member more',
			'scored',
			{ marked: anyNumber, scale: { min: 0, max: 5, step: 1 } },
		],
		[
			'give scale a min that is a string',
			'scored',
			{ marked: anyNumber, scale: { min: '0', max: 5 } },
		],
		[
			'give scale a max that is a fraction',
			'scored',
			{ marked: anyNumber, scale: { min: 0, max: 5.5 } },
		],
		[
			'give scale a min equal to its max',
			'scored',
			{ marked: anyNumber, scale: { min: 5, max: 5 } },
		],
		[
			'give scale a min more than its max',
			'scored',
			{ marked: anyNumber, scale: { min: 5, max: 0 } },
		],
		['give grades as an object', 'graded', { marked: anyNumber, grades: { Good: 1 } }],
		['give one grade', 'graded', { marked: anyNumber, grades: ['Good'] }],
		['give a grade twice', 'graded', { marked: anyNumber, grades: ['Good', 'Poor', 'Good'] }],
		['give an empty grade', 'graded', { marked: anyNumber, grades: ['Good', ''] }],
		['give a grade that is a number', 'graded', { marked: anyNumber, grades: ['Good', 1] }],
	] as const)('are refused when they %s', (_, ballotType, parameters) => {
		expect(() => check(ballotType, parameters, [])).toThrow(InvalidInputError);
		expect(() => check(ballotType, parameters, [])).toThrow(
			expect.objectContaining({
				path: expect.stringMatching(/^\/rules\/parameters(?:\/|$)/v) as unknown,
			}),
		);
	});

	it.each([
		['the parameters, when they are not an object', 'ranked', [], ''],
		['one that is missing', 'multi-choice', {}, '/marked'],
		['one the ballot type does not take', 'single-choice', { marked: anyNumber }, '/marked'],
		[
			'one named __proto__',
			'single-choice',
			JSON.parse('{ "__proto__": 1 }') as unknown,
			'/__proto__',
		],
		['one whose name needs escaping', 'single-choice', { 'a/b~c': 1 }, '/a~1b~0c'],
		['one whose value is wrong', 'multi-choice', { marked: { min: 0, max: 2 } }, '/marked'],
	] as const)('are refused at %s', (_, ballotType, parameters, at) => {
		expect(() => check(ballotType, parameters, [])).toThrow(
			expect.objectContaining({ path: `/rules/parameters${at}` }),
		);
	});

	it('are refused when they set one that the spec version fixes', () => {
		expect(() => {
			return ballotChecker({
				counted: counted('ranked', { equalRankings: false }),
				parameters: { marked: anyNumber, equalRankings: false },
				options,
			});
		}).toThrow(
			new InvalidInputError({
				path: '/rules/parameters/equalRankings',
				message:
					"The poll's spec version fixes equalRankings, so the poll's rules don't set it.",
			}),
		);
	});

	it('are refused, as a bug, when the spec version fixes one that the ballot type does not take', () => {
		let thrown: unknown;
		try {
			ballotChecker({
				counted: counted('multi-choice', { equalRankings: false }),
				parameters: { marked: anyNumber },
				options,
			});
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(RangeError);
		expect(thrown).not.toBeInstanceOf(InvalidInputError);
		expect(thrown).toHaveProperty(
			'message',
			"The poll's spec version fixes equalRankings, which a multi-choice ballot doesn't take.",
		);
	});

	describe('that the spec version adds', () => {
		const seats = { id: 'seats', kind: 'size' } as const;

		// Makes the check of ranked ballots for a spec version that fixes equal rankings and adds
		// `seats`, as Australian Senate STV's does.
		function senate(parameters: Readonly<Record<string, unknown>>): void {
			ballotChecker({
				counted: counted('ranked', { equalRankings: false }, [seats]),
				parameters: { marked: anyNumber, ...parameters },
				options,
			});
		}

		it('are taken, and left to its count to read', () => {
			const check = ballotChecker({
				counted: counted('ranked', { equalRankings: false }, [seats]),
				parameters: { marked: anyNumber, seats: 12 },
				options,
			});
			expect(check(['alice', 'bob'])).toStrictEqual([]);
		});

		it('are refused when one is missing', () => {
			expect(() => {
				senate({});
			}).toThrow(
				new InvalidInputError({
					path: '/rules/parameters/seats',
					message: "The poll's spec version adds the parameter seats, which is missing.",
				}),
			);
		});

		it('do not stand for any other parameter', () => {
			expect(() => {
				senate({ seats: 2, quota: 'droop' });
			}).toThrow(
				'A ranked ballot takes no parameter "quota", and the poll\'s spec version adds none of that name.',
			);
		});

		it.each([
			['boolean', true, 'yes'],
			['count', { min: 1, max: 'all' }, { min: 0, max: 'all' }],
			['range', { min: 0, max: 5 }, { min: 5, max: 0 }],
			['labels', ['Good', 'Poor'], ['Good']],
			['size', 12, 0],
			['size', 2 ** 52, 2.5],
			['size', 1, '1'],
		] as const)('are checked as their kind, %s', (kind, valid, invalid) => {
			const make = (value: unknown) => {
				return ballotChecker({
					counted: counted('single-choice', {}, [{ id: 'added', kind }]),
					parameters: { added: value },
					options,
				});
			};
			expect(make(valid)('alice')).toStrictEqual([]);
			expect(() => make(invalid)).toThrow(
				expect.objectContaining({ path: '/rules/parameters/added' }),
			);
		});
	});
});

describe('the check', () => {
	const parameterSets: readonly (readonly [BallotTypeId, Readonly<Record<string, unknown>>])[] = [
		['single-choice', {}],
		['multi-choice', { marked: { min: 2, max: 3 } }],
		['ranked', { marked: anyNumber, equalRankings: true }],
		['ranked', { marked: every, equalRankings: false }],
		['scored', { marked: anyNumber, scale: { min: -2, max: 2 } }],
		['graded', { marked: anyNumber, grades }],
	];
	const rules = new Set<string>([
		'shape',
		'option',
		'repeat',
		'marked',
		'safe-integer',
		'equal-rankings',
		'group',
		'score',
		'grade',
	]);

	it.each(parameterSets)(
		'never throws on any JSON value, or other plain data, as a %s ballot, and gives only the rules there are',
		(ballotType, parameters) => {
			const checkBallot = ballotChecker({
				counted: counted(ballotType),
				parameters,
				options,
			});
			const anyValue = fc.oneof(fc.jsonValue(), fc.anything());
			fc.assert(
				fc.property(anyValue, (ballot) => {
					for (const problem of checkBallot(ballot)) {
						expect(rules.has(problem.rule)).toBe(true);
						expect(problem.path === '' || problem.path.startsWith('/')).toBe(true);
					}
				}),
			);
		},
	);

	it('accepts every ballot made as ballot types version 1 defines its ballot type', () => {
		fc.assert(
			fc.property(anyValidBallot(), ({ ballotType, parameters, pollOptions, ballot }) => {
				expect(check(ballotType, parameters, ballot, pollOptions)).toStrictEqual([]);
			}),
		);
	});
});

describe('validBallots', () => {
	// Each ballot type's ballots, two of them written differently but meaning the same, and the size of
	// each group.
	it.each<readonly [BallotTypeId, Readonly<Record<string, unknown>>, unknown[], bigint[]]>([
		['single-choice', {}, ['bob', 'alice', 'bob'], [2n, 1n]],
		[
			'multi-choice',
			{ marked: anyNumber },
			[['bob', 'alice'], ['bob'], ['alice', 'bob']],
			[2n, 1n],
		],
		[
			'ranked',
			{ marked: anyNumber, equalRankings: true },
			[[['bob', 'alice']], ['bob', 'alice'], ['alice', 'bob'], [['alice', 'bob']]],
			[2n, 1n, 1n],
		],
		[
			'scored',
			{ marked: anyNumber, scale: { min: 0, max: 5 } },
			[
				{ alice: 1, bob: 2 },
				{ alice: 2, bob: 1 },
				{ bob: 2, alice: 1 },
			],
			[2n, 1n],
		],
		[
			'graded',
			{ marked: anyNumber, grades },
			[{ alice: 'Good', bob: 'Poor' }, { alice: 'Good' }, { bob: 'Poor', alice: 'Good' }],
			[2n, 1n],
		],
	])('groups the %s ballots that mean the same, as their ballot type says', (...poll) => {
		const [ballotType, parameters, ballots, sizes] = poll;
		const groups = validBallots({
			counted: counted(ballotType),
			parameters,
			options,
			ballots,
		});
		expect(groups).toStrictEqual(
			sizes.map((size, index) => ({ ballot: ballots[index], size })),
		);
	});

	it('refuses the first invalid ballot, saying which it is and every rule it breaks', () => {
		const ballots = [['alice'], ['alice', 'erin', 'alice'], ['frank']];
		const input = {
			counted: counted('multi-choice'),
			parameters: { marked: anyNumber },
			options,
			ballots,
		};
		const problems = check('multi-choice', input.parameters, ballots[1]);
		expect(brokenAt(problems)).toStrictEqual([
			['option', '/1'],
			['repeat', '/2'],
		]);
		expect(() => validBallots(input)).toThrow(new InvalidBallotError({ index: 1, problems }));
		expect(() => validBallots(input)).toThrow(expect.objectContaining({ index: 1, problems }));
	});

	it.each([
		['a Map', new Map([[0, 'alice']])],
		['a Set', new Set(['alice'])],
		['a string', 'alice'],
		['undefined', undefined],
	])('refuses ballots in %s, whatever it holds', (kind, held) => {
		const input = {
			counted: counted('single-choice'),
			parameters: {},
			options,
			ballots: held as unknown as readonly string[],
		};
		const message = `A poll's ballots are an array, not ${kind}.`;
		expect(() => validBallots(input)).toThrow(
			new InvalidInputError({ path: '/ballots', message }),
		);
		expect(() => validBallots(input)).toThrow(expect.objectContaining({ path: '/ballots' }));
	});

	it('is the only maker of what a spec version counts, so ballots that nothing has checked are a type error', () => {
		const unchecked = [{ ballot: 'erin', size: integer(1) }];
		// @ts-expect-error -- Nothing has checked these ballots, whose shape is right.
		const ballots: ValidBallots<string> = unchecked;
		expect(ballots).toBe(unchecked);
	});
});

// A poll's options, named like the examples' and like an object's own properties and an array index.
const identifiers = ['alice', 'bob', 'carol', 'dave', '__proto__', 'constructor', 'toString', '1'];

// A ballot type with parameters, a poll's options and a valid ballot of that ballot type.
interface ValidBallot {
	readonly ballotType: BallotTypeId;
	readonly parameters: Readonly<Record<string, unknown>>;
	readonly pollOptions: readonly string[];
	readonly ballot: unknown;
}

function anyValidBallot(): fc.Arbitrary<ValidBallot> {
	const pollOptions = fc.uniqueArray(fc.constantFrom(...identifiers), {
		minLength: 1,
		maxLength: 6,
	});
	return pollOptions.chain((chosen) => {
		const bound = fc.oneof(fc.constant('all' as const), fc.integer({ min: 1, max: 8 }));
		const read = (value: number | 'all'): number =>
			value === 'all' ? chosen.length : Math.min(value, chosen.length);
		const marked = fc
			.record({ min: bound, max: bound })
			.filter(({ min, max }) => read(min) <= read(max));
		return fc
			.record({
				marked,
				ballotType: fc.constantFrom<BallotTypeId>(
					'single-choice',
					'multi-choice',
					'ranked',
					'scored',
					'graded',
				),
			})
			.chain(({ marked: count, ballotType }) => {
				const marks = fc
					.integer({ min: read(count.min), max: read(count.max) })
					.chain((size) =>
						fc.shuffledSubarray([...chosen], { minLength: size, maxLength: size }),
					);
				return ballotOf(ballotType, count, marks, chosen).map(({ parameters, ballot }) => {
					return {
						ballotType,
						parameters,
						pollOptions: chosen,
						ballot,
					};
				});
			});
	});
}

// Parameters for a ballot type, and a valid ballot that marks the options given.
function ballotOf(
	ballotType: BallotTypeId,
	marked: Readonly<Record<string, unknown>>,
	marks: fc.Arbitrary<string[]>,
	pollOptions: readonly string[],
): fc.Arbitrary<{
	readonly parameters: Readonly<Record<string, unknown>>;
	readonly ballot: unknown;
}> {
	switch (ballotType) {
		case 'single-choice': {
			return fc.constantFrom(...pollOptions).map((ballot) => ({ parameters: {}, ballot }));
		}
		case 'multi-choice': {
			return marks.map((ballot) => ({ parameters: { marked }, ballot }));
		}
		case 'ranked': {
			return fc
				.record({
					marks,
					canRankEqually: fc.boolean(),
					cuts: fc.array(fc.boolean(), { maxLength: 8 }),
				})
				.map(({ marks: ranked, canRankEqually, cuts }) => {
					return {
						parameters: { marked, equalRankings: canRankEqually },
						ballot: canRankEqually ? grouped(ranked, cuts) : ranked,
					};
				});
		}
		case 'scored': {
			return fc
				.record({
					marks,
					low: fc.integer({ min: -5, max: 0 }),
					span: fc.integer({ min: 1, max: 5 }),
				})
				.chain(({ marks: scored, low, span }) => {
					const scale = { min: low, max: low + span };
					return fc.tuple(...scored.map(() => fc.integer(scale))).map((scores) => {
						return {
							parameters: { marked, scale },
							ballot: Object.fromEntries(
								scored.map((option, index) => [option, scores[index]]),
							),
						};
					});
				});
		}
		case 'graded': {
			return fc
				.record({
					marks,
					labels: fc.uniqueArray(fc.string({ minLength: 1 }), {
						minLength: 2,
						maxLength: 5,
					}),
				})
				.chain(({ marks: graded, labels }) => {
					return fc
						.tuple(...graded.map(() => fc.constantFrom(...labels)))
						.map((given) => {
							return {
								parameters: { marked, grades: labels },
								ballot: Object.fromEntries(
									graded.map((option, index) => [option, given[index]]),
								),
							};
						});
				});
		}
	}
}

// A ranking with equal rankings: the options in order, cut into entries where `cuts` says, each
// entry of one option written as itself and each of more as a group.
function grouped(ranked: readonly string[], cuts: readonly boolean[]): unknown[] {
	const entries: string[][] = [];
	for (const [index, option] of ranked.entries()) {
		const last = entries.at(-1);
		if (last === undefined || (cuts[index] ?? true)) {
			entries.push([option]);
		} else {
			last.push(option);
		}
	}
	return entries.map((entry) => (entry.length === 1 ? entry[0] : entry));
}
