// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Counts a poll for a test, and always checks its trace against trace schema v1, with the poll that the spec versions' worked examples share. The engine's tests compile that schema only here.

import assert from 'node:assert/strict';

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';
import traceSchema from '@polledanswer/schemas/trace/1.json' with { type: 'json' };
import { Ajv2020 } from 'ajv/dist/2020.js';

import {
	count,
	type Count,
	type CountInput,
	type CountValue,
	type RankedBallot,
	type Rules,
} from '../src/count.ts';

const ajv = new Ajv2020({ strict: true, allErrors: true });
const validTrace = ajv.compile(traceSchema);

/**
Counts a poll, as `count` does, and checks its trace against trace schema v1. It throws rather than
calling `expect`, so that a test that counts and checks nothing else still fails for having no
assertion.
@typeParam R - The poll's rules, which say what its ballots are.
@param input - The poll, as `count` takes it.
@returns The count.
@throws An {@link Error} when the trace isn't valid, saying why, or whatever `count` throws.
*/
export function countAndCheckTrace<R extends Rules>(input: CountInput<R>): Count {
	const counted = count(input);
	assert.ok(
		validTrace(counted.trace),
		`The trace breaks trace schema v1: ${ajv.errorsText(validTrace.errors)}`,
	);
	return counted;
}

/** The options of the poll that each worked example counts, unless it says otherwise. */
export const exampleOptions: readonly OptionIdentifier[] = ['alice', 'bob', 'carol', 'dave'];

/** The lot order that each worked example's seed gives its options. */
export const exampleLotOrder: readonly OptionIdentifier[] = ['bob', 'alice', 'carol', 'dave'];

/** Full preferences: every ballot ranks every option. */
export const fullPreferences: CountValue = { min: 'all', max: 'all' };

/** Optional preferences: a ballot ranks as few options as its voter likes. */
export const optionalPreferences: CountValue = { min: 1, max: 'all' };

/** What a poll has in place of the worked examples' own. */
export interface ExamplePoll {
	/** Its options, or the worked examples'. */
	readonly options?: readonly OptionIdentifier[];
	/** Its lot order, or the worked examples', without those that aren't its options. */
	readonly lotOrder?: readonly OptionIdentifier[];
}

/** What a poll of ranked ballots has in place of the worked examples' own, under a voting method that lets a poll allow equal rankings. */
export interface RankedExamplePoll extends ExamplePoll {
	/** How many options each ballot ranks. */
	readonly marked?: CountValue;
	/** Whether a ballot may rank two options or more equally. */
	readonly canRankEqually?: boolean;
}

/**
Counts a poll with the worked examples' options and lot order, unless it's given its own, and checks
its trace, as {@link countAndCheckTrace} does.
@typeParam R - The poll's rules, which say what its ballots are.
@param rules - The poll's rules.
@param ballots - The poll's ballots.
@param poll - Its options and lot order, where they aren't the worked examples'.
@returns The count.
*/
export function countExample<R extends Rules>(
	rules: R,
	ballots: CountInput<R>['ballots'],
	poll: ExamplePoll = {},
): Count {
	const { options = exampleOptions } = poll;
	const { lotOrder = exampleLotOrder.filter((option) => options.includes(option)) } = poll;
	return countAndCheckTrace({ rules, options, ballots, lotOrder });
}

// Rules that let a poll allow equal rankings, and the spec version they name.
type EqualRankingsRules = Extract<Rules, { parameters: { equalRankings: boolean } }>;
type VersionOf<R extends Rules> = R extends Rules ? Pick<R, 'method' | 'specVersion'> : never;

/**
Makes what counts a spec version's worked examples, for a voting method that lets a poll allow equal
rankings. Each poll takes optional preferences and no equal rankings, unless it's given its own.
@param version - The spec version.
@returns A function that counts a poll of these ballots, as {@link countExample} does.
*/
export function rankedExampleCounter(
	version: VersionOf<EqualRankingsRules>,
): (ballots: readonly RankedBallot[], poll?: RankedExamplePoll) => Count {
	return (ballots, poll = {}) => {
		const { marked = optionalPreferences, canRankEqually = false, ...rest } = poll;
		const parameters = { marked, equalRankings: canRankEqually };
		return countExample({ ...version, parameters }, ballots, rest);
	};
}

/**
Writes a ballot as many times as voters cast it, as a worked example's table does.
@typeParam Ballot - What the ballot is.
@param ballot - The ballot.
@param times - How many voters cast it.
@returns That many of it.
*/
export function repeated<Ballot>(ballot: Ballot, times: number): Ballot[] {
	return Array.from({ length: times }, () => ballot);
}
