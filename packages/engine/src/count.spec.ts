// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import manifest from '../package.json' with { type: 'json' };
import {
	checkBallot,
	count,
	InvalidBallotError,
	type ApprovalRules,
	type AustralianSenateStvRules,
	type BallotOf,
	type BordaRules,
	type CopelandRules,
	type CountInput,
	type CountValue,
	type InstantRunoffRules,
	type MultiChoiceBallot,
	type PluralityRules,
	type RangeValue,
	type RankedBallot,
	type RankedPairsRules,
	type Rules,
	type SchulzeRules,
	type ScoredBallot,
	type ScoreRules,
} from './count.ts';

const plurality: PluralityRules = { method: 'plurality', specVersion: 1, parameters: {} };

function pluralityCount(input: Partial<CountInput<PluralityRules>>): CountInput<PluralityRules> {
	return {
		rules: plurality,
		options: ['alice', 'bob', 'carol'],
		ballots: ['alice', 'bob', 'alice'],
		lotOrder: ['carol', 'bob', 'alice'],
		...input,
	};
}

describe('count', () => {
	it("declares a result that records the engine's version, as the trace's last event", () => {
		const { result, trace } = count(pluralityCount({}));
		expect(result).toStrictEqual({ engineVersion: manifest.version, elected: ['alice'] });
		expect(trace.events.at(-1)).toStrictEqual({ type: 'ResultDeclared', result });
	});

	it('elects the only option of a poll with one, with no tie-break', () => {
		const { trace } = count(
			pluralityCount({ options: ['alice'], ballots: [], lotOrder: ['alice'] }),
		);
		expect(trace.events.map(({ type }) => type)).toStrictEqual([
			'TotalsComputed',
			'OptionElected',
			'ResultDeclared',
		]);
	});

	it.each([
		['the poll lists them', ['carol', 'alice', 'bob'], '{"carol":"0","alice":"0","bob":"0"}'],
		[
			'the poll lists them, but array indices first',
			['carol', '1', 'alice'],
			'{"1":"0","carol":"0","alice":"0"}',
		],
	])('lists the totals in the order %s, whatever the lot order', (_, options, written) => {
		const { trace } = count(
			pluralityCount({ options, ballots: [], lotOrder: options.toReversed() }),
		);
		expect(JSON.stringify(trace.events[0])).toBe(
			`{"type":"TotalsComputed","totals":${written}}`,
		);
	});

	it.each([
		['no options', { options: [], ballots: [], lotOrder: [] }],
		[
			'an option twice',
			{ options: ['alice', 'bob', 'alice'], lotOrder: ['alice', 'bob', 'alice'] },
		],
		['a lot order missing an option', { lotOrder: ['carol', 'bob'] }],
		['a lot order with an option twice', { lotOrder: ['carol', 'bob', 'bob'] }],
		['a lot order with an option the poll lacks', { lotOrder: ['carol', 'bob', 'erin'] }],
		['a lot order with an option more', { lotOrder: ['carol', 'bob', 'alice', 'erin'] }],
		['a ballot that marks an option the poll lacks', { ballots: ['alice', 'erin'] }],
		[
			'an empty identifier',
			{ options: ['', 'bob', 'carol'], ballots: [], lotOrder: ['', 'bob', 'carol'] },
		],
		[
			'an identifier that is not a string',
			{
				options: [1, 'bob'] as unknown as string[],
				ballots: [],
				lotOrder: [1, 'bob'] as unknown as string[],
			},
		],
	])('refuses %s', (_, input: Partial<CountInput<PluralityRules>>) => {
		expect(() => count(pluralityCount(input))).toThrow(RangeError);
	});

	it('refuses an Approval ballot that selects an option twice, rather than counting it once', () => {
		const approval: ApprovalRules = {
			method: 'approval',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' } },
		};
		const options = ['alice', 'bob'];
		expect(() =>
			count({ rules: approval, options, ballots: [['alice', 'alice']], lotOrder: options }),
		).toThrow(RangeError);
	});

	describe('a Score count', () => {
		const options = ['alice', 'bob'];

		function scoreCount(
			ballots: readonly ScoredBallot[],
			scale: RangeValue,
		): CountInput<ScoreRules> {
			return {
				rules: {
					method: 'score',
					specVersion: 1,
					parameters: { marked: { min: 1, max: 'all' }, scale },
				},
				options,
				ballots,
				lotOrder: options,
			};
		}

		it.each([
			['a score that is a string', [{ alice: '5' }], { min: 0, max: 5 }],
			[
				'a score that is null',
				[JSON.parse('{ "alice": null }') as unknown],
				{ min: 0, max: 5 },
			],
			['a scale whose min is a string', [{ alice: 5 }], { min: '-2', max: 5 }],
		])('refuses %s, though BigInt would take it', (_, ballots, scale) => {
			const input = scoreCount(
				ballots as unknown as ScoredBallot[],
				scale as unknown as RangeValue,
			);
			expect(() => count(input)).toThrow(RangeError);
		});

		it('refuses a score that is undefined or null, whichever comes first', () => {
			// Two ballots with one key, since JSON writes both scores as null.
			const undefinedScore = { bob: 1, alice: undefined };
			const nullScore = JSON.parse('{ "bob": 1, "alice": null }') as unknown;
			for (const ballots of [
				[undefinedScore, nullScore],
				[nullScore, undefinedScore],
			]) {
				const input = scoreCount(ballots as unknown as ScoredBallot[], { min: 0, max: 5 });
				expect(() => count(input)).toThrow(RangeError);
			}
		});
	});

	it.each([
		['a voting method', { method: 'sortition', specVersion: 1, parameters: {} }],
		['a spec version', { method: 'plurality', specVersion: 2, parameters: {} }],
		[
			'a spec version written as a string',
			{ method: 'plurality', specVersion: '1', parameters: {} },
		],
	])('refuses %s that the engine does not count', (_, rules) => {
		const input = { ...pluralityCount({}), rules: rules as unknown as Rules };
		expect(() => count(input)).toThrow(
			/^The engine counts no spec version (?:\d|"\d") of \w+\.$/v,
		);
	});

	it('checks every ballot before counting, and fails on the first that is invalid, saying why', () => {
		const ballots = ['alice', 'erin', ['bob']] as unknown as string[];
		let thrown: unknown;
		try {
			count(pluralityCount({ ballots }));
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(InvalidBallotError);
		expect(thrown).toBeInstanceOf(RangeError);
		const problem = {
			rule: 'option',
			path: '',
			message: '"erin" isn\'t one of the poll\'s options.',
		};
		expect(thrown).toMatchObject({
			name: 'InvalidBallotError',
			message: `The ballot at index 1 is invalid. ${problem.message}`,
			index: 1,
			problems: [problem],
		});
	});

	it('fails on a Score ballot with a score above the scale, at that score', () => {
		const rules: ScoreRules = {
			method: 'score',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' }, scale: { min: 0, max: 5 } },
		};
		const options = ['alice', 'bob', 'carol', 'dave'];
		expect(() => count({ rules, options, ballots: [{ alice: 6 }], lotOrder: options })).toThrow(
			expect.objectContaining({
				index: 0,
				problems: [
					{
						rule: 'score',
						path: '/alice',
						message: '"alice"\'s score, 6, is above the scale, which ends at 5.',
					},
				],
			}),
		);
	});

	describe('an Instant-runoff count', () => {
		const instantRunoff: InstantRunoffRules = {
			method: 'instant-runoff',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' } },
		};
		const options = ['alice', 'bob', 'carol'];

		it('fails on a ballot that ranks options equally, since its spec version fixes equalRankings at false', () => {
			const ballots = [['carol'], ['carol', ['alice', 'bob']]];
			expect(() =>
				count({ rules: instantRunoff, options, ballots, lotOrder: options }),
			).toThrow(
				expect.objectContaining({
					index: 1,
					problems: [
						{
							rule: 'equal-rankings',
							path: '/1',
							message:
								"It ranks options equally, which the poll's rules don't allow.",
						},
					],
				}),
			);
		});

		it('refuses a poll whose rules set equalRankings, which its spec version fixes', () => {
			const rules = {
				...instantRunoff,
				parameters: { ...instantRunoff.parameters, equalRankings: true },
			};
			expect(() => count({ rules, options, ballots: [], lotOrder: options })).toThrow(
				"The poll's spec version fixes equalRankings, so the poll's rules don't set it.",
			);
		});
	});

	it('refuses parameters that its spec version does not take', () => {
		const rules = { ...plurality, parameters: { marked: { min: 1, max: 'all' } } };
		expect(() => count(pluralityCount({ rules: rules as unknown as PluralityRules }))).toThrow(
			'A single-choice ballot takes no parameter "marked", and the poll\'s spec version adds none of that name.',
		);
	});
});

describe('checkBallot', () => {
	const score: ScoreRules = {
		method: 'score',
		specVersion: 1,
		parameters: { marked: { min: 1, max: 'all' }, scale: { min: 0, max: 5 } },
	};
	const options = ['alice', 'bob'];

	it('gives no problem for a valid ballot', () => {
		expect(checkBallot({ rules: score, options, ballot: { alice: 5 } })).toStrictEqual([]);
	});

	it('gives every rule an invalid ballot breaks, each where it breaks it', () => {
		const ballot = JSON.parse('{ "alice": 6, "erin": 2 }') as unknown;
		expect(checkBallot({ rules: score, options, ballot })).toStrictEqual([
			{
				rule: 'score',
				path: '/alice',
				message: '"alice"\'s score, 6, is above the scale, which ends at 5.',
			},
			{ rule: 'option', path: '/erin', message: '"erin" isn\'t one of the poll\'s options.' },
		]);
	});

	it.each([
		['no options', score, []],
		['an option twice', score, ['alice', 'alice']],
		['an empty identifier', score, ['alice', '']],
		['a voting method the engine does not count', { ...score, method: 'sortition' }, options],
		[
			'parameters that leave one out',
			{ ...score, parameters: { marked: { min: 1, max: 'all' } } },
			options,
		],
	])('refuses a poll with %s', (_, rules, pollOptions) => {
		expect(() =>
			checkBallot({ rules: rules as unknown as Rules, options: pollOptions, ballot: {} }),
		).toThrow(RangeError);
	});
});

describe('ballot order', () => {
	const ajv = new Ajv2020({ strict: true, allErrors: true });
	const validTrace = ajv.compile(traceSchema);

	// Counts a poll, which must give a valid trace, then counts its ballots in another order, which
	// must give the same count, trace and all, written the same way, with its totals in one order.
	function neverChanges<R extends Rules>(arbitrary: fc.Arbitrary<Reordered<R>>): void {
		fc.assert(
			fc.property(arbitrary, ({ input, reordered }) => {
				const counted = count(input);
				expect(validTrace(counted.trace), JSON.stringify(validTrace.errors)).toBe(true);
				const recounted = count({ ...input, ballots: reordered });
				// As JSON, which a trace is published as, since Vitest's strict equality takes an option
				// named `constructor`, whose value can be an object, for an object's type.
				expect(recounted).toEqual(counted);
				expect(JSON.stringify(recounted)).toBe(JSON.stringify(counted));
			}),
		);
	}

	it('never changes a Plurality count', () => {
		neverChanges(polls(fc.constant(plurality), (options) => fc.constantFrom(...options)));
	});

	it('never changes an Approval count', () => {
		const approval: Rules = {
			method: 'approval',
			specVersion: 1,
			parameters: { marked: { min: 1, max: 'all' } },
		};
		neverChanges(polls(fc.constant(approval), (options) => someOf(options)));
	});

	it('never changes a Score count, even with totals beyond the safe integer range', () => {
		const largest = Number.MAX_SAFE_INTEGER;
		const scales: RangeValue[] = [
			{ min: 0, max: 5 },
			{ min: -2, max: 2 },
			{ min: -largest, max: largest },
		];
		const rules = scales.map((scale): ScoreRules => {
			return {
				method: 'score',
				specVersion: 1,
				parameters: { marked: { min: 1, max: 'all' }, scale },
			};
		});
		neverChanges(
			polls(fc.constantFrom(...rules), (options, { parameters }) =>
				scoredBallot(options, parameters.scale),
			),
		);
	});

	it('never changes an Instant-runoff count, with full or optional preferences', () => {
		const full: InstantRunoffRules = {
			method: 'instant-runoff',
			specVersion: 1,
			parameters: { marked: { min: 'all', max: 'all' } },
		};
		const optional: InstantRunoffRules = {
			...full,
			parameters: { marked: { min: 1, max: 'all' } },
		};
		neverChanges(
			polls(fc.constantFrom(full, optional), (options, { parameters }) =>
				rankedBallot(options, parameters),
			),
		);
	});

	it.each(rankedMethods)(
		'never changes a count under %s, with full or optional preferences, with or without equal rankings',
		(method) => {
			neverChanges(rankedPolls(method));
		},
	);

	it('never changes an Australian Senate STV count, with full or optional preferences, for any number of seats', () => {
		neverChanges(senatePolls());
	});
});

describe('Australian Senate STV counts', () => {
	it("add up, at the end of every round, the options' votes, the exhausted votes and the votes lost to rounding to the ballots", () => {
		fc.assert(
			fc.property(senatePolls(), ({ input }) => {
				const ballots = BigInt(input.ballots.length);
				for (const event of count(input).trace.events) {
					if (event.type !== 'TotalsComputed') {
						continue;
					}
					// An option the event leaves out has transferred its last ballot, and has no votes.
					const votes = Object.values(event.totals).map(BigInt);
					const kept = votes.reduce((sum, each) => sum + each, 0n);
					const left =
						BigInt(event.exhaustedVotes ?? '') +
						BigInt(event.votesLostToRounding ?? '');
					expect(kept + left).toBe(ballots);
				}
			}),
		);
	});

	it('elect as many options as there are seats, or every option when there are no more, each once', () => {
		fc.assert(
			fc.property(senatePolls(), ({ input }) => {
				const { elected } = count(input).result;
				const { seats } = input.rules.parameters;
				expect(elected).toHaveLength(Math.min(seats, input.options.length));
				const distinct = new Set(elected);
				expect(distinct.size).toBe(elected.length);
			}),
		);
	});
});

describe('Borda and Copeland scores', () => {
	it.each(['borda', 'copeland'] as const)('add up to 0 in every count under %s', (method) => {
		fc.assert(
			fc.property(rankedPolls(method), ({ input }) => {
				const scores = Object.values(totalsOf(input)).map(BigInt);
				expect(scores.reduce((sum, score) => sum + score, 0n)).toBe(0n);
			}),
		);
	});

	it("are, under Borda, each option's head-to-head counts over the others, less theirs over it, added up", () => {
		fc.assert(
			fc.property(rankedPolls('borda'), ({ input }) => {
				const { options, ballots } = input;
				const over = headToHeadCounts(options, ballots);
				const scores = options.map((option): [string, string] => {
					let score = 0n;
					for (const other of options) {
						score += countOver(over, option, other) - countOver(over, other, option);
					}
					return [option, String(score)];
				});
				expect(totalsOf(input)).toStrictEqual(Object.fromEntries(scores));
			}),
		);
	});
});

describe('Schulze strengths', () => {
	it("are each option's strongest path of defeats to each other, found by trying every path", () => {
		fc.assert(
			fc.property(rankedPolls('schulze'), ({ input }) => {
				const { options, ballots } = input;
				const over = headToHeadCounts(options, ballots);
				const expected = new Map<string, Record<string, WrittenStrength>>();
				for (const from of options) {
					const others = options.filter((to) => to !== from);
					const row = others.map(
						(to) => [to, written(strongestPath(over, options, from, to))] as const,
					);
					expected.set(from, Object.fromEntries(row));
				}
				const strengths = count(input).trace.events.find(
					({ type }) => type === 'StrengthsComputed',
				);
				const event = {
					type: 'StrengthsComputed',
					strengths: Object.fromEntries(expected),
				};
				// As JSON, as the ballot order's properties compare counts.
				expect(strengths).toEqual(event);
				expect(JSON.stringify(strengths)).toBe(JSON.stringify(event));
			}),
		);
	});
});

describe('head-to-head counts', () => {
	it.each(condorcetMethods)(
		'are, in a count under %s, how many ballots rank each option above each other, every pair included',
		(method) => {
			fc.assert(
				fc.property(rankedPolls(method), ({ input }) => {
					const { options, ballots } = input;
					const over = headToHeadCounts(options, ballots);
					const expected = new Map<string, Record<string, string>>();
					for (const option of options) {
						const others = options.filter((other) => other !== option);
						const row = others.map(
							(other) => [other, String(countOver(over, option, other))] as const,
						);
						expected.set(option, Object.fromEntries(row));
					}
					const [first] = count(input).trace.events;
					const event = {
						type: 'HeadToHeadCountsComputed',
						headToHeadCounts: Object.fromEntries(expected),
					};
					// As JSON, as the ballot order's properties compare counts.
					expect(first).toEqual(event);
					expect(JSON.stringify(first)).toBe(JSON.stringify(event));
				}),
			);
		},
	);
});

// Options named like those in the worked examples, like an object's own properties, and like an
// array index, which an object lists before its other keys.
const identifiers = ['alice', 'bob', 'carol', 'dave', '__proto__', 'constructor', 'toString', '1'];

// A poll to count, and its ballots in another order.
interface Reordered<R extends Rules> {
	readonly input: CountInput<R>;
	readonly reordered: readonly BallotOf<R>[];
}

// Polls under the given rules, each with options and a lot order of its own and ballots that
// `ballotOf` makes, and those ballots in another order.
function polls<R extends Rules>(
	rules: fc.Arbitrary<R>,
	ballotOf: (options: readonly string[], rules: R) => fc.Arbitrary<BallotOf<R>>,
): fc.Arbitrary<Reordered<R>> {
	const options = fc.uniqueArray(fc.constantFrom(...identifiers), { minLength: 1, maxLength: 6 });
	return fc.record({ rules, options }).chain(({ rules: chosen, options: pollOptions }) => {
		const ballots = fc.array(ballotOf(pollOptions, chosen), { maxLength: 40 });
		return fc
			.record({ lotOrder: anyOrderOf(pollOptions), ballots })
			.chain(({ lotOrder, ballots: cast }) => {
				const input: CountInput<R> = {
					rules: chosen,
					options: pollOptions,
					ballots: cast,
					lotOrder,
				};
				return anyOrderOf(cast).map((reordered) => ({ input, reordered }));
			});
	});
}

// Every item of a list, in any order.
function anyOrderOf<Item>(items: readonly Item[]): fc.Arbitrary<Item[]> {
	return fc.shuffledSubarray([...items], { minLength: items.length, maxLength: items.length });
}

// One or more of the options, in any order, as a multi-choice ballot selects them.
function someOf(options: readonly string[]): fc.Arbitrary<MultiChoiceBallot> {
	return fc.shuffledSubarray([...options], { minLength: 1 });
}

// A ranked ballot under a poll's parameters: every option, with full preferences, or else one or
// more, in any order. When the poll allows equal rankings, it cuts the order into places, each an
// option or a group of two or more ranked equally.
function rankedBallot(
	options: readonly string[],
	{
		marked,
		equalRankings = false,
	}: { readonly marked: CountValue; readonly equalRankings?: boolean },
): fc.Arbitrary<RankedBallot> {
	const ranked = marked.min === 'all' ? anyOrderOf(options) : someOf(options);
	if (!equalRankings) {
		return ranked;
	}
	return ranked.chain((order) => {
		const joins = fc.array(fc.boolean(), { minLength: order.length, maxLength: order.length });
		return joins.map((joined) => placesOf(order, joined));
	});
}

// Cuts an order of options into places: each option starts a place of its own, unless `joined`
// says it joins the place before it, so that a place of two or more is a group ranked equally.
function placesOf(order: readonly string[], joined: readonly boolean[]): RankedBallot {
	const places: [string, ...string[]][] = [];
	for (const [at, option] of order.entries()) {
		const place = places.at(-1);
		if (place !== undefined && joined[at] === true) {
			place.push(option);
		} else {
			places.push([option]);
		}
	}
	return places.map(([first, ...rest]) => (rest.length === 0 ? first : [first, ...rest]));
}

// The voting methods that count ranked ballots and whose spec versions 1 fix neither of a ranked
// ballot's parameters, so that a poll sets both.
type RankedRules = BordaRules | SchulzeRules | RankedPairsRules | CopelandRules;
// The Condorcet methods among them, which count from the head-to-head counts.
const condorcetMethods = ['schulze', 'ranked-pairs', 'copeland'] as const;
const rankedMethods: readonly RankedRules['method'][] = ['borda', ...condorcetMethods];

// Polls under one of those voting methods, with full or optional preferences, with or without equal
// rankings, and their ballots in another order.
function rankedPolls(method: RankedRules['method']): fc.Arbitrary<Reordered<RankedRules>> {
	const rules = [false, true].flatMap((canRankEqually) => {
		return [{ min: 'all', max: 'all' } as const, { min: 1, max: 'all' } as const].map(
			(marked): RankedRules => {
				return {
					method,
					specVersion: 1,
					parameters: { marked, equalRankings: canRankEqually },
				};
			},
		);
	});
	return polls(fc.constantFrom(...rules), (options, { parameters }) =>
		rankedBallot(options, parameters),
	);
}

// Polls under Australian Senate STV, with full or optional preferences, filling from 1 to 7 seats,
// more than some polls have options, and their ballots in another order.
function senatePolls(): fc.Arbitrary<Reordered<AustralianSenateStvRules>> {
	const method = 'au-stv-senate';
	const markings = [{ min: 'all', max: 'all' } as const, { min: 1, max: 'all' } as const];
	const parameters = fc.record({
		marked: fc.constantFrom(...markings),
		seats: fc.integer({ min: 1, max: 7 }),
	});
	const rules = parameters.map(
		(chosen) => ({ method, specVersion: 1, parameters: chosen }) as const,
	);
	return polls(rules, (options, { parameters: chosen }) => rankedBallot(options, chosen));
}

// The totals of a count whose trace has one `TotalsComputed`: the Borda scores, or the Copeland
// scores.
function totalsOf(input: CountInput): Readonly<Record<string, string>> {
	const event = count(input).trace.events.find(({ type }) => type === 'TotalsComputed');
	if (event?.type !== 'TotalsComputed') {
		throw new Error("The count's trace has no TotalsComputed.");
	}
	return event.totals;
}

// Each option's head-to-head count over each other: how many ballots rank it above that option,
// where a ballot ranks an option above each option it ranks lower and each it leaves unranked
// (docs/methods/specs/borda/1.md, "Counting"), as Schulze's, Ranked Pairs' and Copeland's spec
// versions 1 say too. Built from each ballot's places, one ballot at a time, not from Borda's points
// or the engine's head-to-head counts.
function headToHeadCounts(
	options: readonly string[],
	ballots: readonly RankedBallot[],
): Map<string, Map<string, bigint>> {
	const over = new Map(options.map((option) => [option, new Map<string, bigint>()]));
	for (const ballot of ballots) {
		const placeOf = new Map<string, number>();
		for (const [at, entry] of ballot.entries()) {
			const place = typeof entry === 'string' ? [entry] : entry;
			for (const option of place) {
				placeOf.set(option, at);
			}
		}
		for (const [option, place] of placeOf) {
			for (const other of options) {
				const otherPlace = placeOf.get(other);
				if (otherPlace !== undefined && otherPlace <= place) {
					continue;
				}
				const counts = over.get(option);
				counts?.set(other, (counts.get(other) ?? 0n) + 1n);
			}
		}
	}
	return over;
}

// One option's head-to-head count over another, 0 when no ballot ranks it above the other.
function countOver(
	over: ReadonlyMap<string, ReadonlyMap<string, bigint>>,
	option: string,
	other: string,
): bigint {
	return over.get(option)?.get(other) ?? 0n;
}

// A defeat's two head-to-head counts, its winner's and its loser's, as a Schulze strength is.
interface PathStrength {
	readonly winnerCount: bigint;
	readonly loserCount: bigint;
}

// A strength as a trace writes it, or `null` for nothing.
type WrittenStrength = { readonly winnerCount: string; readonly loserCount: string } | null;

// The strongest path of defeats from one option to another, by trying every path that passes
// through no option twice, a path being as strong as its weakest defeat
// (docs/methods/specs/schulze/1.md, "Counting"), or `undefined` when there's no path.
function strongestPath(
	over: ReadonlyMap<string, ReadonlyMap<string, bigint>>,
	options: readonly string[],
	from: string,
	to: string,
): PathStrength | undefined {
	let strongest: PathStrength | undefined;
	const walk = (at: string, passed: ReadonlySet<string>, weakest?: PathStrength): void => {
		for (const next of options) {
			const winnerCount = countOver(over, at, next);
			const loserCount = countOver(over, next, at);
			if (passed.has(next) || winnerCount <= loserCount) {
				continue;
			}
			const defeat = { winnerCount, loserCount };
			const path = weakest === undefined || isStronger(weakest, defeat) ? defeat : weakest;
			if (next !== to) {
				walk(next, new Set([...passed, next]), path);
			} else if (strongest === undefined || isStronger(path, strongest)) {
				strongest = path;
			}
		}
	};
	walk(from, new Set([from]));
	return strongest;
}

// Whether one strength is stronger than another: its winner's count is greater, or, when those are
// equal, its loser's count is smaller.
function isStronger(strength: PathStrength, other: PathStrength): boolean {
	return (
		strength.winnerCount > other.winnerCount ||
		(strength.winnerCount === other.winnerCount && strength.loserCount < other.loserCount)
	);
}

// A strength as a trace writes it.
function written(strength: PathStrength | undefined): WrittenStrength {
	if (strength === undefined) {
		// eslint-disable-next-line unicorn/no-null -- Trace schema v1 writes a strength that's nothing as null.
		return null;
	}
	return { winnerCount: String(strength.winnerCount), loserCount: String(strength.loserCount) };
}

// A scored ballot: one or more of the options, each with a score on the scale.
function scoredBallot(options: readonly string[], scale: RangeValue): fc.Arbitrary<ScoredBallot> {
	const score = fc.integer(scale);
	const marks = someOf(options).chain((scored) =>
		fc.tuple(...scored.map((option) => fc.tuple(fc.constant(option), score))),
	);
	return marks.map((pairs) => Object.fromEntries(pairs));
}
