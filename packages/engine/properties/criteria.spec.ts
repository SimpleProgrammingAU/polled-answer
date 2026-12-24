// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Each voting criterion that a counted spec version's voting method passes, as its catalogue entry lists them, checked in polls whose voters cast sincere ballots (docs/methods/criteria.md, "Voting criteria"). What each criterion asks is worked out here from the voters' preferences, not from the engine's counts.

import path from 'node:path';

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { specVersions } from '../src/spec-versions.ts';
import { countAndCheckTrace } from '../testing/counting.ts';
import {
	sincerePolls,
	type Preferences,
	type SincerePoll,
	type SincereRules,
} from './lib/polls.ts';

const specs = path.resolve(import.meta.dirname, '../../../docs/methods/specs');

// The voting criteria a catalogue entry lists, from its method.json (docs/methods/README.md,
// "A catalogue entry").
interface CatalogueEntry {
	readonly criteria: readonly { readonly criterion: string; readonly passes: boolean }[];
}

// Each spec version the engine counts, by its key, with each voting criterion its voting method
// passes.
const passed = Object.keys(specVersions).flatMap((key) => {
	const [method = ''] = key.split('/', 1);
	const file = path.join(specs, method, 'method.json');
	const entry = JSON.parse(readText(file)) as CatalogueEntry;
	return entry.criteria
		.filter(({ passes }) => passes)
		.map(({ criterion }) => [key, criterion] as const);
});

// What a voting criterion asks of a poll's result, from its voters' preferences: the options it lets
// the count elect, or `undefined` when it asks nothing of the poll.
type Criterion = (
	options: readonly OptionIdentifier[],
	preferences: Preferences,
) => ReadonlySet<OptionIdentifier> | undefined;

// Each voting criterion with a property, by its identifier in docs/methods/criteria.md. Each is for
// voting methods that elect one.
const criteria = new Map<string, Criterion>([
	[
		'condorcet-winner-criterion',
		(options, preferences) => {
			const winner = condorcetWinner(options, preferences);
			return winner === undefined ? undefined : new Set([winner]);
		},
	],
	[
		'condorcet-loser-criterion',
		(options, preferences) => {
			const loser = condorcetLoser(options, preferences);
			return loser === undefined
				? undefined
				: new Set(options.filter((option) => option !== loser));
		},
	],
	['mutual-majority-criterion', mutuallyPreferred],
]);

// The polls whose voters cast sincere ballots, by spec version.
const sincere = new Map<string, fc.Arbitrary<SincerePoll<SincereRules>>>(
	Object.entries(sincerePolls),
);

describe('the voting criteria', () => {
	it('include some that a counted spec version passes', () => {
		expect(passed.length).toBeGreaterThan(0);
	});

	// A tie is broken by the lot order, which is any order here, so every result breaking a tie
	// could give has to meet the criterion, as docs/methods/criteria.md says.
	it.each(passed)('are met under %s: the %s, whenever voters cast sincere ballots', (key, id) => {
		const criterion = criteria.get(id);
		const generator = sincere.get(key);
		if (criterion === undefined) {
			throw new Error(`${key} passes the ${id}, which has no property here.`);
		}
		if (generator === undefined) {
			throw new Error(`${key} passes the ${id}, but has no sincerePolls in lib/polls.ts.`);
		}
		fc.assert(
			fc.property(generator, ({ input, preferences }) => {
				const allowed = criterion(input.options, preferences);
				fc.pre(allowed !== undefined);
				const { elected } = countAndCheckTrace(input).result;
				expect(elected).toHaveLength(1);
				expect([...allowed]).toContain(elected[0]);
			}),
		);
	});
});

// How many voters prefer one option to another: its head-to-head count over the other, from the
// voters' preferences, in a bigint as the engine's rules ask of a vote quantity
// (packages/engine/README.md, "Rules").
function votersPreferring(
	preferences: Preferences,
	option: OptionIdentifier,
	other: OptionIdentifier,
): bigint {
	let voters = 0n;
	for (const order of preferences) {
		if (order.indexOf(option) < order.indexOf(other)) {
			voters += 1n;
		}
	}
	return voters;
}

// Whether more voters prefer one option to another than prefer the other to it.
function isPreferred(
	preferences: Preferences,
	option: OptionIdentifier,
	other: OptionIdentifier,
): boolean {
	return (
		votersPreferring(preferences, option, other) > votersPreferring(preferences, other, option)
	);
}

// The Condorcet winner, if there is one: the option that, for each other option, more voters prefer
// to that option than prefer that option to it (docs/methods/criteria.md, "Condorcet winner
// criterion").
function condorcetWinner(
	options: readonly OptionIdentifier[],
	preferences: Preferences,
): OptionIdentifier | undefined {
	return options.find((option) => {
		const others = options.filter((other) => other !== option);
		return others.every((other) => isPreferred(preferences, option, other));
	});
}

// The Condorcet loser, if there is one, in a poll with two options or more: the option that, for each
// other option, more voters prefer that option to than prefer it to that option
// (docs/methods/criteria.md, "Condorcet loser criterion").
function condorcetLoser(
	options: readonly OptionIdentifier[],
	preferences: Preferences,
): OptionIdentifier | undefined {
	if (options.length < 2) {
		return undefined;
	}
	return options.find((option) => {
		const others = options.filter((other) => other !== option);
		return others.every((other) => isPreferred(preferences, other, option));
	});
}

// The options that the mutual majority criterion lets a count elect: those in every set of options,
// smaller than all of them, that more than half the voters each prefer to every option outside it
// (docs/methods/criteria.md, "Mutual majority criterion"), or `undefined` when there's no such set.
// A voter prefers every option in a set to every option outside it when the set is the options at
// the top of their order, so each such set is the top of some voter's order.
function mutuallyPreferred(
	options: readonly OptionIdentifier[],
	preferences: Preferences,
): ReadonlySet<OptionIdentifier> | undefined {
	// How many voters have each set at the top of their order, by the set's options in the poll's
	// order, which is the same however a voter orders them.
	const votersFor = new Map<
		string,
		{ readonly set: ReadonlySet<OptionIdentifier>; voters: bigint }
	>();
	for (const order of preferences) {
		for (let size = 1; size < order.length; size += 1) {
			const top = new Set(order.slice(0, size));
			const key = JSON.stringify(options.filter((option) => top.has(option)));
			const backers = votersFor.get(key) ?? { set: top, voters: 0n };
			backers.voters += 1n;
			votersFor.set(key, backers);
		}
	}
	// More than half the voters have each of these sets at the top of their order.
	const allVoters = BigInt(preferences.length);
	const sets = votersFor
		.values()
		.filter(({ voters }) => voters * 2n > allVoters)
		.map(({ set }) => set)
		.toArray();
	return sets.length === 0
		? undefined
		: new Set(options.filter((option) => sets.every((set) => set.has(option))));
}
