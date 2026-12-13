// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// ConcreteSTV's side of the cross-checks (docs/methods/cross-checks.md): a poll written as a .stv file, which images/concrete-stv counts under ConcreteSTV's rules FederalPost2021, and the transcript it writes read back. Its candidates are the poll's options in reverse lot order, so that ConcreteSTV, which breaks a tie its rules leave in favour of the candidate later on the ballot paper, breaks it as the lot order does.

import assert from 'node:assert/strict';

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import type { AustralianSenateStvRules, CountInput } from '../../src/count.ts';

/** A poll as ConcreteSTV counts it: its .stv file, on one line, and its candidates, in the file's order. */
export interface ConcreteStvPoll {
	/** The .stv file's JSON. */
	readonly stv: string;
	/** The poll's options in the file's order, which is the lot order reversed. */
	readonly candidates: readonly OptionIdentifier[];
}

/**
Writes a poll as a .stv file: its options, in reverse lot order, as the candidates, each ballot as
a paper marked below the line, identical ones grouped, and its seats as the vacancies.
@param input - The poll, as the engine counts it.
@returns The .stv file, and the candidates in its order.
*/
export function concreteStvPoll(input: CountInput<AustralianSenateStvRules>): ConcreteStvPoll {
	const candidates = input.lotOrder.toReversed();
	const indices = new Map(candidates.map((option, index) => [option, index]));
	const indexOf = (option: OptionIdentifier): number => {
		const index = indices.get(option);
		assert.ok(index !== undefined, `A ballot ranks ${option}, which isn't one of the options.`);
		return index;
	};
	const papers = new Map<string, { readonly candidates: readonly number[]; n: number }>();
	for (const ballot of input.ballots) {
		const ranked = ballot.map((entry) => {
			assert.ok(
				typeof entry === 'string',
				'An Australian Senate STV ballot ranks no options equally.',
			);
			return indexOf(entry);
		});
		const key = ranked.join(',');
		const paper = papers.get(key);
		if (paper === undefined) {
			papers.set(key, { candidates: ranked, n: 1 });
		} else {
			paper.n += 1;
		}
	}
	const stv = {
		metadata: {
			name: { year: '', authority: 'Polled Answer', name: 'Cross-check', electorate: '' },
			candidates: candidates.map((name) => ({ name })),
			vacancies: input.rules.parameters.seats,
		},
		atl: [],
		btl: papers.values().toArray(),
		informal: 0,
	};
	return { stv: JSON.stringify(stv), candidates };
}

/** One of ConcreteSTV's counts, a round of the engine's, with its candidates named by their options. */
export interface ConcreteStvCount {
	/** The option whose surplus or excluded ballots the count transfers, or `undefined` in its first count. */
	readonly from: OptionIdentifier | undefined;
	/** The transfer value it transfers ballots at, as a fraction in lowest terms such as `3/8`, or `undefined` when it transfers none. */
	readonly transferValue: string | undefined;
	/** Each option's votes once the count is done. */
	readonly votes: ReadonlyMap<OptionIdentifier, string>;
	/** Each option's ballots once the count is done. */
	readonly papers: ReadonlyMap<OptionIdentifier, string>;
	/** The exhausted votes once the count is done. */
	readonly exhaustedVotes: string;
	/** The exhausted ballots once the count is done. */
	readonly exhaustedPapers: string;
	/** The votes lost to rounding once the count is done. */
	readonly votesLostToRounding: string;
	/** The options it elects, in their order of election. */
	readonly elected: readonly OptionIdentifier[];
	/** The options it starts to exclude. */
	readonly excluded: readonly OptionIdentifier[];
}

/** A transcript of ConcreteSTV's count of a poll. */
export interface ConcreteStvTranscript {
	/** The quota. */
	readonly quota: string;
	/** Its counts, in order. */
	readonly counts: readonly ConcreteStvCount[];
	/** The options elected, in their order of election. */
	readonly elected: readonly OptionIdentifier[];
}

/**
Reads what images/concrete-stv writes for some polls: a line for each, its transcript's JSON or, when
ConcreteSTV couldn't count it, `!` and what it wrote to stderr.
@param text - What the image wrote.
@param polls - The polls, in the order they were given to it.
@returns Each poll's transcript, or the message of a poll ConcreteSTV couldn't count.
@throws A {@link RangeError} when there isn't a line for each poll, or a transcript isn't in ConcreteSTV's format.
*/
export function readConcreteStvTranscripts(
	text: string,
	polls: readonly ConcreteStvPoll[],
): (ConcreteStvTranscript | string)[] {
	const lines = text.split('\n');
	if (lines.at(-1) === '') {
		lines.pop();
	}
	if (lines.length !== polls.length) {
		throw new RangeError(
			`ConcreteSTV gives a line for each of the ${String(polls.length)} polls.`,
		);
	}
	return polls.map(({ candidates }, at) => {
		// Every poll has a line, as the length shows.
		const line = String(lines[at]);
		return line.startsWith('!')
			? line.slice(1).trim()
			: transcriptOf(JSON.parse(line), candidates);
	});
}

// A transcript, checked against ConcreteSTV's format, with its candidates named by their options.
function transcriptOf(
	value: unknown,
	candidates: readonly OptionIdentifier[],
): ConcreteStvTranscript {
	const transcript = field(value, 'transcript');
	const optionAt = (index: unknown): OptionIdentifier => {
		const option = Number.isSafeInteger(index) ? candidates[index as number] : undefined;
		if (option === undefined) {
			throw new RangeError(
				`A ConcreteSTV transcript names a candidate ${String(index)}, which the poll hasn't.`,
			);
		}
		return option;
	};
	// ConcreteSTV lists an option as not continuing once it's excluded, and once it's elected,
	// though only from a later count, so the options excluded are those it lists that no count
	// so far has elected.
	const electedSoFar = new Set<OptionIdentifier>();
	const counts = listOf(field(transcript, 'counts')).map((count): ConcreteStvCount => {
		const reason = field(count, 'reason');
		const status = field(count, 'status');
		const tallies = field(status, 'tallies');
		const papers = field(status, 'papers');
		// A surplus's count gives the transfer value it makes, and its portion the value its ballots
		// had before. An exclusion's parcel keeps its ballots' value, which its portion gives.
		const created = field(count, 'created_transfer_value');
		const transferValue = field(
			created === null ? field(count, 'portion') : created,
			'transfer_value',
		);
		const elected = listOf(field(count, 'elected')).map((each) => optionAt(field(each, 'who')));
		for (const option of elected) {
			electedSoFar.add(option);
		}
		const notContinuing = listOf(field(count, 'not_continuing')).map((index) =>
			optionAt(index),
		);
		return {
			from: reason === 'FirstPreferenceCount' ? undefined : optionAt(fromOf(reason)),
			transferValue: transferValue === null ? undefined : fractionOf(transferValue),
			votes: perOption(field(tallies, 'candidate'), candidates),
			papers: perOption(field(papers, 'candidate'), candidates),
			exhaustedVotes: decimalOf(field(tallies, 'exhausted')),
			exhaustedPapers: decimalOf(field(papers, 'exhausted')),
			votesLostToRounding: decimalOf(field(tallies, 'rounding')),
			elected,
			excluded: notContinuing.filter((option) => !electedSoFar.has(option)),
		};
	});
	return {
		quota: decimalOf(field(field(transcript, 'quota'), 'quota')),
		counts,
		elected: listOf(field(transcript, 'elected')).map((index) => optionAt(index)),
	};
}

// The candidate whose ballots a count's reason transfers: an excess's, or the first of an elimination's.
function fromOf(reason: unknown): unknown {
	return isRecord(reason) && Object.hasOwn(reason, 'ExcessDistribution')
		? reason.ExcessDistribution
		: listOf(field(reason, 'Elimination'))[0];
}

// A field of an object in a transcript, or a failure when there's no such object.
function field(value: unknown, name: string): unknown {
	if (!isRecord(value) || !Object.hasOwn(value, name)) {
		throw new RangeError(`A ConcreteSTV transcript has ${name} where it's read.`);
	}
	return value[name];
}

// An array in a transcript.
function listOf(value: unknown): readonly unknown[] {
	if (!Array.isArray(value)) {
		throw new RangeError("A ConcreteSTV transcript has a list where it's read.");
	}
	return value;
}

// A whole number in a transcript, written as JSON's number or as a string, as a decimal string.
function decimalOf(value: unknown): string {
	const written =
		typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
	if (typeof written !== 'string' || !/^-?\d+$/v.test(written)) {
		throw new RangeError(
			`A ConcreteSTV transcript has ${String(value)} where a whole number is read.`,
		);
	}
	return written;
}

// A transfer value, which ConcreteSTV writes as `1` or as a fraction in lowest terms, as a fraction.
function fractionOf(value: unknown): string {
	if (typeof value !== 'string' || !/^\d+(?:\/\d+)?$/v.test(value)) {
		throw new RangeError(
			`A ConcreteSTV transcript has ${String(value)} where a transfer value is read.`,
		);
	}
	return value.includes('/') ? value : `${value}/1`;
}

// A whole number for each candidate, by option.
function perOption(
	value: unknown,
	candidates: readonly OptionIdentifier[],
): ReadonlyMap<OptionIdentifier, string> {
	const each = listOf(value);
	if (each.length !== candidates.length) {
		throw new RangeError('A ConcreteSTV transcript gives a number for each candidate.');
	}
	return new Map(candidates.map((option, index) => [option, decimalOf(each[index])]));
}

// Whether a value parsed from JSON is an object, rather than an array or another value.
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
