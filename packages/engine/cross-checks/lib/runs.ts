// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What a cross-check run does with what an implementation gives (CONTRIBUTING.md, "Cross-checks"): compares each poll's count with it, adds up how fully each poll was compared, and reports the polls that differ and the summary each run prints.

import assert from 'node:assert/strict';

import type { CountInput } from '../../src/count.ts';
import type { Check, Comparison } from './comparisons.ts';
import { seedVariable } from './samples.ts';

/** A poll the engine and an implementation count differently, with each difference. */
export interface Failure {
	/** The poll. */
	readonly poll: CountInput;
	/** A message for each difference. */
	readonly differences: readonly string[];
}

/** How many polls got each check. */
export type Checks = Record<Check, number>;

/**
Finds a spec version's {@link Checks} in a run's, adding them when it has none yet.
@param checks - Each spec version's checks, so far.
@param key - The spec version.
@returns Its checks, to add to.
*/
export function checksOf(checks: Map<string, Checks>, key: string): Checks {
	const found = checks.get(key) ?? { full: 0, weaker: 0, none: 0 };
	checks.set(key, found);
	return found;
}

/**
Compares each poll's count by the engine with an implementation's result, and adds up how fully
each was compared.
@param inputs - The polls.
@param results - The implementation's result for each, in the same order.
@param compare - Counts a poll with the engine, and compares the count with the poll's result.
@param checks - The checks to add each poll's to.
@returns Each poll that differs, with its differences.
*/
export function compareEach<Input extends CountInput, Result>(
	inputs: readonly Input[],
	results: readonly Result[],
	compare: (input: Input, result: Result) => Comparison,
	checks: Checks,
): Failure[] {
	assert.equal(results.length, inputs.length, 'The implementation gives a result for each poll.');
	return inputs.flatMap((input, at) => {
		const result = results[at];
		assert.ok(result !== undefined);
		const { check, differences } = compare(input, result);
		checks[check] += 1;
		return differences.length > 0 ? [{ poll: input, differences }] : [];
	});
}

/**
The polls a failing cross-check shows: the first five that differ, each as JSON, which can be
counted again as it is, with its differences.
@param failures - Each poll that differs.
@returns The first five.
*/
export function shownFailures(
	failures: readonly Failure[],
): { readonly poll: string; readonly differences: readonly string[] }[] {
	return failures
		.slice(0, 5)
		.map(({ poll, differences }) => ({ poll: JSON.stringify(poll), differences }));
}

/**
Says how many of a cross-check's polls differ, as a failing cross-check's message.
@param failures - Each poll that differs.
@param polls - How many polls it compared.
@returns The message.
*/
export function failuresMessage(failures: readonly Failure[], polls: number): string {
	return `${String(failures.length)} of ${String(polls)} polls differ`;
}

/**
The summary a run prints: its seed, and how many of each spec version's polls got each check.
@param implementation - The implementation the run compared, such as `pref_voting`.
@param seed - The run's seed.
@param checks - Each spec version's checks.
@returns The summary, on lines of its own.
*/
export function summaryOf(
	implementation: string,
	seed: number,
	checks: ReadonlyMap<string, Checks>,
): string {
	const lines = [...checks].map(
		([key, { full, weaker, none }]) =>
			`${key}: ${String(full)} compared fully, ${String(weaker)} weaker, ${String(none)} not compared`,
	);
	return `\n${implementation} cross-checks, seed ${String(seed)} (${seedVariable}):\n${lines.join('\n')}\n`;
}
