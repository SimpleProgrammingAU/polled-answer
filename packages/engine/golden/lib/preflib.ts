// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reads a file in PrefLib's format (https://preflib.github.io/PrefLib-Jekyll/format), as Burlington's and Glasgow's golden datasets hold their ballots (docs/methods/datasets.md).

import assert from 'node:assert/strict';

import type { RankedBallot } from '../../src/count.ts';

/** A ranking in a PrefLib file: each entry an alternative's name, or a group of them ranked equally. */
export type PreflibRanking = readonly (string | readonly string[])[];

/** One `n: ranking` line of a PrefLib file: a ranking, and how many ballots rank it. */
export interface PreflibLine {
	/** How many ballots it stands for. */
	readonly count: number;
	/** The alternatives they rank, most preferred first. */
	readonly ranking: PreflibRanking;
}

/** What a PrefLib file holds: its alternatives' names, in their numbers' order, and its rankings. */
export interface PreflibFile {
	/** Each alternative's name, the first being alternative 1. */
	readonly alternatives: readonly string[];
	/** Each ranking line, in the file's order. */
	readonly lines: readonly PreflibLine[];
}

const alternativeLine = /^# ALTERNATIVE NAME (?<number>\d+): (?<name>.+)$/v;
const rankingLine = /^(?<count>\d+): (?<ranking>.+)$/v;
// A ranking's entries: a group in braces, or one alternative's number.
const entry = /\{(?<group>[\d,]+)\}|(?<number>\d+)/gv;

/**
Reads a PrefLib file: its alternatives, from its `# ALTERNATIVE NAME n: name` lines, and its
`n: ranking` lines, each ranking's alternatives by number, separated by commas, a group ranked
equally in braces.
@param text - The file's text.
@returns Its alternatives and rankings.
@throws A {@link RangeError} when a ranking names an alternative the file doesn't, or a line is neither a comment nor a ranking.
*/
export function readPreflib(text: string): PreflibFile {
	const alternatives: string[] = [];
	const lines: PreflibLine[] = [];
	const nameOf = (number: string | undefined): string => {
		const name = alternatives[Number(number) - 1];
		if (name === undefined) {
			throw new RangeError(
				`A ranking names alternative ${String(number)}, which the file doesn't name.`,
			);
		}
		return name;
	};
	for (const untrimmed of text.split('\n')) {
		const line = untrimmed.trimEnd();
		const alternative = alternativeLine.exec(line)?.groups;
		if (alternative !== undefined) {
			const { number, name } = alternative;
			assert.ok(name !== undefined);
			alternatives[Number(number) - 1] = name;
			continue;
		}
		if (line === '' || line.startsWith('#')) {
			continue;
		}
		const ranked = rankingLine.exec(line)?.groups;
		if (ranked === undefined) {
			throw new RangeError(`A PrefLib line is neither a comment nor a ranking: ${line}`);
		}
		assert.ok(ranked.ranking !== undefined);
		const ranking = ranked.ranking
			.matchAll(entry)
			.map(({ groups }) => {
				const group = groups?.group;
				return group === undefined
					? nameOf(groups?.number)
					: group.split(',').map((number) => nameOf(number));
			})
			.toArray();
		lines.push({ count: Number(ranked.count), ranking });
	}
	return { alternatives, lines };
}

/**
Gives each ballot a PrefLib file's rankings stand for, as Glasgow's Conversion reads them: each line
`n: ranking` gives `n` ballots, ranking the alternatives it names in order, a group ranking its
alternatives equally.
@param file - The file, as {@link readPreflib} reads it.
@returns A ballot for each that a line stands for, in the file's order.
*/
export function preflibBallots(file: PreflibFile): RankedBallot[] {
	const ballots: RankedBallot[] = [];
	for (const { count, ranking } of file.lines) {
		for (let each = 0; each < count; each += 1) {
			ballots.push(ranking);
		}
	}
	return ballots;
}
