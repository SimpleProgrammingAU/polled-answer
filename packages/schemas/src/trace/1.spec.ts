// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

import schema from '../../trace/1.json' with { type: 'json' };
import type {
	ByOption,
	IntegerString,
	OptionElected,
	OptionExcluded,
	ResultDeclared,
	RoundStarted,
	TieBreakPlace,
	Trace,
	TraceEvent,
} from './1.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validate = ajv.compile(schema);

// What the schema finds wrong with a value, one line each, or nothing when it's a valid trace.
function errorsIn(value: unknown): string[] {
	validate(value);
	return (validate.errors ?? []).map((error) => `${error.instancePath} ${String(error.message)}`);
}

// A copy of a value, and the object or array in it that holds what a JSON Pointer names, with the
// last key of the pointer, which names it there.
function copyAt(value: unknown, pointer: string): [unknown, Record<string, unknown>, string] {
	const copied: unknown = structuredClone(value);
	const keys = pointer.split('/').slice(1);
	const last = keys.pop() ?? '';
	let parent = copied as Record<string, unknown>;
	for (const key of keys) {
		parent = parent[key] as Record<string, unknown>;
	}
	return [copied, parent, last];
}

// A copy of a value with what a JSON Pointer names set to a replacement, added if it isn't there.
function withValue(value: unknown, pointer: string, replacement: unknown): unknown {
	const [copied, parent, last] = copyAt(value, pointer);
	parent[last] = replacement;
	return copied;
}

// A copy of a value without the property a JSON Pointer names.
function without(value: unknown, pointer: string): unknown {
	const [copied, parent, last] = copyAt(value, pointer);
	Reflect.deleteProperty(parent, last);
	return copied;
}

// A trace that may break the schema, which the types would refuse.
function anyTrace(...events: readonly unknown[]): unknown {
	return { schema: 'https://polledanswer.com/schemas/trace/1', events };
}

const engineVersion = '0.1.0';

function trace(...events: readonly TraceEvent[]): Trace {
	return { schema: 'https://polledanswer.com/schemas/trace/1', events };
}

function round(number: number): RoundStarted {
	return { type: 'RoundStarted', round: number };
}

function elected(option: string): OptionElected {
	return { type: 'OptionElected', option };
}

function excluded(option: string): OptionExcluded {
	return { type: 'OptionExcluded', option };
}

function declared(...options: readonly string[]): ResultDeclared {
	return { type: 'ResultDeclared', result: { engineVersion, elected: options } };
}

// The places of a tie-break's order, best first, each settled the same way.
function places(
	settledBy: TieBreakPlace['settledBy'],
	...options: readonly string[]
): TieBreakPlace[] {
	return options.map((option) => ({ option, settledBy }));
}

// A trace whose only total is the value, which the schema takes as a whole number.
function withTotal(total: unknown): unknown {
	return anyTrace({ type: 'TotalsComputed', totals: { alice: total } }, declared('alice'));
}

// A Senate STV transfer at the transfer value.
function atValue(transferValue: unknown): unknown {
	return anyTrace(
		{
			type: 'BallotsTransferred',
			from: 'alice',
			transferValue,
			received: { bob: '1' },
			exhausted: '0',
		},
		declared('bob'),
	);
}

// The head-to-head counts of the nine-ballot Condorcet cycle that Copeland's and Schulze's spec
// versions 1 count: four `alice, bob, carol, dave`, three `bob, carol, alice, dave` and two `carol,
// alice, bob, dave`.
const cycleCounts: ByOption<ByOption<IntegerString>> = {
	alice: { bob: '6', carol: '4', dave: '9' },
	bob: { alice: '3', carol: '7', dave: '9' },
	carol: { alice: '5', bob: '2', dave: '9' },
	dave: { alice: '0', bob: '0', carol: '0' },
};

// A trace for one of each method family's worked examples, from its spec version 1, so that the
// events are shown to cover every count.
const examples = {
	'Plurality, a tie for first': trace(
		{ type: 'TotalsComputed', totals: { alice: '3', bob: '3', carol: '1', dave: '0' } },
		{
			type: 'TieBroken',
			tieBreakPoint: 'tie-for-first',
			choosing: 1,
			order: places('lotOrder', 'bob', 'alice'),
		},
		elected('bob'),
		declared('bob'),
	),
	// No worked example has a total this large, but Score's can be (ADR 0014).
	'Score, a total beyond 2^53 − 1': trace(
		{ type: 'TotalsComputed', totals: { alice: '9007199254740993', bob: '-12', carol: '0' } },
		elected('alice'),
		declared('alice'),
	),
	'Borda, a Condorcet winner not elected': trace(
		{ type: 'TotalsComputed', totals: { alice: '7', bob: '9', carol: '-1', dave: '-15' } },
		elected('bob'),
		declared('bob'),
	),
	'Copeland, a Condorcet cycle broken by the lot order': trace(
		{ type: 'HeadToHeadCountsComputed', headToHeadCounts: cycleCounts },
		{ type: 'TotalsComputed', totals: { alice: '1', bob: '1', carol: '1', dave: '-3' } },
		{
			type: 'TieBroken',
			tieBreakPoint: 'tie-for-first',
			choosing: 1,
			order: places('lotOrder', 'bob', 'alice', 'carol'),
		},
		elected('bob'),
		declared('bob'),
	),
	'Schulze, a Condorcet cycle': trace(
		{ type: 'HeadToHeadCountsComputed', headToHeadCounts: cycleCounts },
		{
			type: 'StrengthsComputed',
			strengths: {
				alice: {
					bob: { winnerCount: '6', loserCount: '3' },
					carol: { winnerCount: '6', loserCount: '3' },
					dave: { winnerCount: '9', loserCount: '0' },
				},
				bob: {
					alice: { winnerCount: '5', loserCount: '4' },
					carol: { winnerCount: '7', loserCount: '2' },
					dave: { winnerCount: '9', loserCount: '0' },
				},
				carol: {
					alice: { winnerCount: '5', loserCount: '4' },
					bob: { winnerCount: '5', loserCount: '4' },
					dave: { winnerCount: '9', loserCount: '0' },
				},
				dave: { alice: null, bob: null, carol: null },
			},
		},
		elected('alice'),
		declared('alice'),
	),
	'Ranked Pairs, equally strong defeats ordered by the lot order': trace(
		{
			type: 'HeadToHeadCountsComputed',
			headToHeadCounts: {
				alice: { bob: '2', carol: '1', dave: '3' },
				bob: { alice: '1', carol: '2', dave: '3' },
				carol: { alice: '2', bob: '1', dave: '3' },
				dave: { alice: '0', bob: '0', carol: '0' },
			},
		},
		{ type: 'DefeatKept', winner: 'alice', loser: 'dave', margin: '3' },
		{ type: 'DefeatKept', winner: 'bob', loser: 'dave', margin: '3' },
		{ type: 'DefeatKept', winner: 'carol', loser: 'dave', margin: '3' },
		{
			type: 'TieBroken',
			tieBreakPoint: 'equally-strong-defeats',
			margin: '1',
			choosing: 3,
			order: places('lotOrder', 'bob', 'alice', 'carol'),
		},
		{ type: 'DefeatKept', winner: 'alice', loser: 'bob', margin: '1' },
		{ type: 'DefeatKept', winner: 'bob', loser: 'carol', margin: '1' },
		{ type: 'DefeatSetAside', winner: 'carol', loser: 'alice', margin: '1' },
		elected('alice'),
		declared('alice'),
	),
	'Instant-runoff, a tie for last broken by an earlier round': trace(
		round(1),
		{
			type: 'TotalsComputed',
			totals: { alice: '5', bob: '3', carol: '4', dave: '1' },
			exhaustedBallots: '0',
		},
		excluded('dave'),
		round(2),
		{
			type: 'BallotsTransferred',
			from: 'dave',
			received: { alice: '0', bob: '1', carol: '0' },
			exhausted: '0',
		},
		{
			type: 'TotalsComputed',
			totals: { alice: '5', bob: '4', carol: '4' },
			exhaustedBallots: '0',
		},
		{
			type: 'TieBroken',
			tieBreakPoint: 'tie-for-last',
			round: 2,
			choosing: 1,
			order: places('rules', 'carol', 'bob'),
		},
		excluded('bob'),
		round(3),
		{
			type: 'BallotsTransferred',
			from: 'bob',
			received: { alice: '0', carol: '4' },
			exhausted: '0',
		},
		{ type: 'TotalsComputed', totals: { alice: '5', carol: '8' }, exhaustedBallots: '0' },
		elected('carol'),
		declared('carol'),
	),
	'Australian Senate STV, an exclusion in two parcels': trace(
		{ type: 'QuotaComputed', quota: '10' },
		round(1),
		{
			type: 'TotalsComputed',
			totals: { alice: '16', bob: '8', carol: '7', dave: '5' },
			exhaustedVotes: '0',
			votesLostToRounding: '0',
		},
		elected('alice'),
		round(2),
		{
			type: 'BallotsTransferred',
			from: 'alice',
			transferValue: '3/8',
			received: { bob: '5', carol: '0', dave: '3' },
			exhausted: '8',
		},
		{
			type: 'TotalsComputed',
			totals: { alice: '10', bob: '9', carol: '7', dave: '6' },
			exhaustedVotes: '3',
			votesLostToRounding: '1',
		},
		excluded('dave'),
		round(3),
		{
			type: 'BallotsTransferred',
			from: 'dave',
			transferValue: '1/1',
			received: { bob: '3', carol: '0' },
			exhausted: '2',
		},
		{
			type: 'TotalsComputed',
			totals: { alice: '10', bob: '12', carol: '7', dave: '1' },
			exhaustedVotes: '5',
			votesLostToRounding: '1',
		},
		elected('bob'),
		round(4),
		{
			type: 'BallotsTransferred',
			from: 'dave',
			transferValue: '3/8',
			received: { carol: '3' },
			exhausted: '0',
		},
		{
			type: 'TotalsComputed',
			totals: { alice: '10', bob: '12', carol: '8' },
			exhaustedVotes: '5',
			votesLostToRounding: '1',
		},
		round(5),
		{
			type: 'BallotsTransferred',
			from: 'bob',
			transferValue: '1/8',
			received: { carol: '11' },
			exhausted: '5',
		},
		{
			type: 'TotalsComputed',
			totals: { alice: '10', bob: '10', carol: '9' },
			exhaustedVotes: '5',
			votesLostToRounding: '2',
		},
		elected('carol'),
		declared('alice', 'bob', 'carol'),
	),
	'Australian Senate STV, a tie in the order of election': trace(
		{ type: 'QuotaComputed', quota: '11' },
		round(1),
		{
			type: 'TotalsComputed',
			totals: { alice: '18', bob: '7', carol: '9', dave: '6' },
			exhaustedVotes: '0',
			votesLostToRounding: '0',
		},
		elected('alice'),
		round(2),
		{
			type: 'BallotsTransferred',
			from: 'alice',
			transferValue: '7/18',
			received: { bob: '12', carol: '6', dave: '0' },
			exhausted: '0',
		},
		{
			type: 'TotalsComputed',
			totals: { alice: '11', bob: '11', carol: '11', dave: '6' },
			exhaustedVotes: '0',
			votesLostToRounding: '1',
		},
		{
			type: 'TieBroken',
			tieBreakPoint: 'tie-in-the-order-of-election',
			round: 2,
			choosing: 2,
			order: places('rules', 'carol', 'bob'),
		},
		elected('carol'),
		elected('bob'),
		declared('alice', 'carol', 'bob'),
	),
	// Under a party-list method, which a later trace schema version brings, an option can fill
	// several seats.
	'an option that fills two seats': trace(
		elected('alice'),
		elected('alice'),
		elected('bob'),
		declared('alice', 'alice', 'bob'),
	),
} satisfies Readonly<Record<string, Trace>>;

// What a schema or one of its `$defs` lists, to find each one's description.
interface Definition {
	readonly description?: string;
	readonly properties?: Readonly<
		Record<string, { readonly description?: string; readonly $ref?: string }>
	>;
}

const definitions: Readonly<Record<string, Definition>> = schema.$defs;

// Where a schema or one of its `$defs` has no description: itself, or a property that isn't a `$ref`.
function undescribedIn(where: string, definition: Definition): string[] {
	const properties = Object.entries(definition.properties ?? {});
	const bare = properties.filter(
		([, property]) => property.description === undefined && property.$ref === undefined,
	);
	return [
		...(definition.description === undefined ? [where] : []),
		...bare.map(([name]) => `${where}/properties/${name}`),
	];
}

describe('trace schema v1', () => {
	it('names itself as ADRs 0009, 0010 and 0016 say', () => {
		expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
		expect(schema.$id).toBe('https://polledanswer.com/schemas/trace/1');
		expect(schema.properties.schema.const).toBe(schema.$id);
	});

	it('describes itself, each definition and each property', () => {
		const inDefinitions = Object.entries(definitions).flatMap(([name, definition]) =>
			undescribedIn(`#/$defs/${name}`, definition),
		);
		expect([...undescribedIn('', schema), ...inDefinitions]).toEqual([]);
	});

	it('lists the same events as the types', () => {
		// `satisfies` fails type-checking when this misses one of the types' events or adds another.
		const types = {
			RoundStarted: true,
			QuotaComputed: true,
			TotalsComputed: true,
			HeadToHeadCountsComputed: true,
			StrengthsComputed: true,
			DefeatKept: true,
			DefeatSetAside: true,
			BallotsTransferred: true,
			OptionElected: true,
			OptionExcluded: true,
			TieBroken: true,
			ResultDeclared: true,
		} satisfies Record<TraceEvent['type'], true>;
		const listed = schema.$defs.Event.oneOf.map(({ $ref }) => $ref.replace('#/$defs/', ''));
		expect(new Set(listed)).toEqual(new Set(Object.keys(types)));
		for (const name of listed) {
			expect(definitions[name]?.properties?.type).toMatchObject({ const: name });
		}
	});

	it('takes any identifier that isn’t empty as a key, a line break included', () => {
		const tied = examples['Plurality, a tie for first'];
		expect(errorsIn(withValue(tied, '/events/0/totals/carol\ndave', '0'))).toEqual([]);
	});

	it('takes identifiers such as __proto__ as keys, parsed as JSON parses them', () => {
		const parsed: unknown = JSON.parse(`{
			"schema": "https://polledanswer.com/schemas/trace/1",
			"events": [
				{ "type": "TotalsComputed", "totals": { "__proto__": "3", "constructor": "2", "prototype": "1" } },
				{ "type": "OptionElected", "option": "__proto__" },
				{ "type": "ResultDeclared", "result": { "engineVersion": "0.1.0", "elected": ["__proto__"] } }
			]
		}`);
		expect(errorsIn(parsed)).toEqual([]);
	});

	// A verifier checks these itself, since ADR 0009's keywords can't say so.
	it('allows a second ResultDeclared, or events after one, which a verifier rejects itself', () => {
		const tied = examples['Plurality, a tie for first'];
		const twice = trace(...tied.events, elected('alice'), declared('alice'));
		expect(errorsIn(twice)).toEqual([]);
	});

	it.each(Object.entries(examples))('accepts a trace of %s', (_, example) => {
		expect(errorsIn(example)).toEqual([]);
	});
});

describe('numbers', () => {
	it.each(['0', '-12', '9007199254740993', '-9007199254740993'])(
		'accepts the total %s',
		(total) => {
			expect(errorsIn(withTotal(total))).toEqual([]);
		},
	);

	it.each(['007', '+5', '-0', '1e3', ' 5', '5 ', '5\n', '1.5', ''])(
		'rejects the total %j',
		(total) => {
			expect(errorsIn(withTotal(total))).not.toEqual([]);
		},
	);

	it('rejects a total written as a JSON number', () => {
		expect(errorsIn(withTotal(3))).not.toEqual([]);
	});

	it.each([
		['a quota of 0', { type: 'QuotaComputed', quota: '0' }],
		['a margin of 0', { type: 'DefeatSetAside', winner: 'alice', loser: 'bob', margin: '0' }],
		[
			'a strength whose winner has 0',
			{
				type: 'StrengthsComputed',
				strengths: {
					alice: { bob: { winnerCount: '0', loserCount: '0' } },
					bob: { alice: null },
				},
			},
		],
		[
			'a tie broken at a margin of 0',
			{
				type: 'TieBroken',
				tieBreakPoint: 'equally-strong-defeats',
				margin: '0',
				choosing: 2,
				order: places('lotOrder', 'bob', 'alice'),
			},
		],
		['totals for no option', { type: 'TotalsComputed', totals: {} }],
		[
			'head-to-head counts for no option',
			{ type: 'HeadToHeadCountsComputed', headToHeadCounts: {} },
		],
		['strengths for no option', { type: 'StrengthsComputed', strengths: {} }],
	])('rejects %s, which no count gives', (_, event) => {
		const value = anyTrace(event, declared('alice'));
		expect(errorsIn(value)).not.toEqual([]);
	});

	it.each([
		['the quota', { type: 'QuotaComputed', quota: '-1' }],
		['a margin', { type: 'DefeatKept', winner: 'alice', loser: 'bob', margin: '-1' }],
		[
			'exhausted votes',
			{ type: 'TotalsComputed', totals: { alice: '1' }, exhaustedVotes: '-1' },
		],
		[
			'the votes lost to rounding so far',
			{ type: 'TotalsComputed', totals: { alice: '1' }, votesLostToRounding: '-1' },
		],
		[
			"a transfer's ballots",
			{ type: 'BallotsTransferred', from: 'alice', received: { bob: '-1' }, exhausted: '0' },
		],
	])('rejects a negative number for %s', (_, event) => {
		const value = anyTrace(event, declared('alice'));
		expect(errorsIn(value)).not.toEqual([]);
	});

	it.each(['3/8', '1/1', '9007199254740993/9007199254740994'])(
		'accepts the transfer value %s',
		(value) => {
			expect(errorsIn(atValue(value))).toEqual([]);
		},
	);

	it.each(['0/1', '0/5', '-3/8', '3/0', '-0/1', '3', '03/8', '3/08', '3/-8', '3 / 8', '+3/8'])(
		'rejects the transfer value %j',
		(value) => {
			expect(errorsIn(atValue(value))).not.toEqual([]);
		},
	);
});

describe('what the schema rejects', () => {
	// Its events: TotalsComputed, TieBroken, OptionElected and ResultDeclared.
	const tied = examples['Plurality, a tie for first'];
	// Its events: QuotaComputed, round 1's four, then round 2's RoundStarted, BallotsTransferred,
	// TotalsComputed, TieBroken and two OptionElected, and ResultDeclared.
	const senate = examples['Australian Senate STV, a tie in the order of election'];

	it.each([
		['the trace', '/extra'],
		['an event', '/events/0/extra'],
		['a place in a tie-break order', '/events/1/order/0/extra'],
		['the result', '/events/3/result/extra'],
	])('rejects a field it doesn’t list on %s', (_, pointer) => {
		expect(errorsIn(withValue(tied, pointer, '1'))).not.toEqual([]);
	});

	it('rejects a field it doesn’t list on a strength', () => {
		const strength = '/events/1/strengths/alice/bob/extra';
		expect(
			errorsIn(withValue(examples['Schulze, a Condorcet cycle'], strength, '1')),
		).not.toEqual([]);
	});

	it.each([
		['another schema', '/schema', 'https://polledanswer.com/schemas/trace/2'],
		['no events', '/events', []],
		['a trace without a result', '/events', tied.events.slice(0, 3)],
		['an unknown event', '/events/0', { type: 'TotalsCounted', totals: {} }],
		['a tie broken with one place', '/events/1/order', places('lotOrder', 'bob')],
		['a tie broken choosing none', '/events/1/choosing', 0],
		['a place settled by anything else', '/events/1/order/0/settledBy', 'organiser'],
		['a tie-break point that isn’t an identifier', '/events/1/tieBreakPoint', 'Tie for first'],
		['a tie-break point that starts with a digit', '/events/1/tieBreakPoint', '1st-place'],
		['an empty option identifier', '/events/2/option', ''],
		['an empty map key', '/events/0/totals/', '0'],
		['an empty result', '/events/3/result/elected', []],
	])('rejects %s', (_, pointer, replacement) => {
		expect(errorsIn(withValue(tied, pointer, replacement))).not.toEqual([]);
	});

	it.each([
		'1.2.0',
		'0.0.0',
		'1.3.0-rc.1',
		'1.3.0-alpha.0.x-y',
		'1.0.0+build.5',
		'1.0.0-rc.1+build.5',
	])('accepts the engine version %s', (version) => {
		expect(errorsIn(withValue(tied, '/events/3/result/engineVersion', version))).toEqual([]);
	});

	it.each(['0.1', '01.0.0', '1.0.0-', '1.0.0-01', '1.0.0+', 'v1.0.0', '1.0.0\n'])(
		'rejects the engine version %j',
		(version) => {
			expect(
				errorsIn(withValue(tied, '/events/3/result/engineVersion', version)),
			).not.toEqual([]);
		},
	);

	it.each([
		['round 0', '/events/1/round', 0],
		['a round that isn’t whole', '/events/1/round', 1.5],
		['a round written as a string', '/events/4/round', '2'],
		['a tie broken in round 0', '/events/7/round', 0],
	])('rejects %s', (_, pointer, replacement) => {
		expect(errorsIn(withValue(senate, pointer, replacement))).not.toEqual([]);
	});

	it.each([
		['a trace without its schema', '/schema'],
		['a transfer without the ballots it exhausts', '/events/5/exhausted'],
		['a tie broken without its order', '/events/7/order'],
		['a result without its engine version', '/events/10/result/engineVersion'],
	])('rejects %s', (_, pointer) => {
		expect(errorsIn(without(senate, pointer))).not.toEqual([]);
	});
});
