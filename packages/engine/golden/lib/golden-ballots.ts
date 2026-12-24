// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reads a golden dataset's ballots from its file, once, as its Conversion says (docs/methods/datasets.md), and makes the golden poll that each spec version naming it counts. The golden tests, the cross-checks and the script that times the largest Senate state's count all take their golden polls from here. It only reads a file that's already there: lib/files.ts fetches and checks one. It reaches nothing outside the engine's own files, since the script runs from a copy of them with no install (CONTRIBUTING.md, "The largest Senate state"). So it reads text without scripts/lib/workspace.ts's `readText`, which leaves out a byte-order mark: no golden dataset's file starts with one, and lib/files.ts checks each against its SHA-256.

import { createReadStream, readFileSync } from 'node:fs';

import type { CountValue, RankedBallot, Rules } from '../../src/count.ts';
import { alaskaOptions, alaskaPoll, type AlaskaPoll } from './alaska.ts';
import { burlingtonPoll, type BurlingtonPoll } from './burlington.ts';
import { linesIn, type ByteCount } from './csv.ts';
import { readDebianTally, type DebianTally } from './debian.ts';
import type { GoldenDataset, GoldenKey } from './golden-tests.ts';
import { lotOrderOf, workedExamplesSeed } from './lot-order.ts';
import { preflibBallots, readPreflib, type PreflibFile } from './preflib.ts';
import { preferencesCsv, senateSeats, type SenateState } from './senate-zips.ts';
import { readSenateBallots, type SenateBallots } from './senate.ts';
import { zipEntry } from './zip.ts';

/** The rules of each spec version that a golden dataset is counted under, by its key, such as `schulze/1`. */
export type GoldenRules = {
	readonly [R in Rules as Extract<`${R['method']}/${R['specVersion']}`, GoldenKey>]: R;
};

/**
A golden poll, as `count` takes it: a golden dataset's ballots, under a spec version that names it.
@typeParam R - The poll's rules.
*/
export interface GoldenPoll<R extends Rules> {
	/** The spec version, with the parameters the golden dataset is counted with. */
	readonly rules: R;
	/** The options, in the golden dataset's order. */
	readonly options: readonly string[];
	/** The ballots that count. */
	readonly ballots: readonly RankedBallot[];
	/** The lot order that the worked examples' seed draws. */
	readonly lotOrder: readonly string[];
}

/** What a state's or territory's formal preferences zip holds, and the seats it fills. */
export interface SenatePapers extends SenateBallots {
	/** The size of the formal preferences file in the zip, in bytes. */
	readonly csvBytes: number;
	/** How many seats the state or territory fills. */
	readonly seats: number;
}

/** What each golden dataset's file holds, as its own reader gives it, for its golden test to check. */
export interface GoldenReads {
	/** PrefLib's file, and the ballots its Conversion gives. */
	readonly 'burlington-mayoral-election-2009': BurlingtonPoll;
	/** The cast vote record's rows, and the ballots its Conversion gives. */
	readonly 'alaska-special-general-election-2022': AlaskaPoll;
	/** PrefLib's file. */
	readonly 'glasgow-city-council-election-govan-2007': PreflibFile;
	/** The tally sheet. */
	readonly 'debian-project-leader-election-2006': DebianTally;
	/** One state's or territory's papers. */
	readonly 'australian-senate-election-2025': SenatePapers;
}

/**
A golden dataset's ballot set, or one state's or territory's in the Senate's, read once and counted
under every spec version that names it.
@typeParam D - The golden dataset.
*/
export interface GoldenBallotSet<D extends GoldenDataset> {
	/** The options, in the golden dataset's order. */
	readonly options: readonly string[];
	/** The ballots that count. */
	readonly ballots: readonly RankedBallot[];
	/** The lot order that the worked examples' seed draws. */
	readonly lotOrder: readonly string[];
	/** What the file holds, as its own reader gives it. */
	readonly read: GoldenReads[D];
	/**
	Makes the golden poll that a spec version counts from these ballots.
	@typeParam K - The spec version.
	@param key - The spec version, one that names the golden dataset.
	@returns The poll.
	*/
	readonly pollUnder: <K extends GoldenKey<D>>(key: K) => GoldenPoll<GoldenRules[K]>;
}

/** A golden dataset whose ballots elect one, all in one file. */
export type SingleSeatDataset = Exclude<GoldenDataset, 'australian-senate-election-2025'>;

// What a golden dataset settles about its polls' parameters: whether its ballots can rank options
// equally, and how many it elects.
interface Terms {
	readonly canRankEqually: boolean;
	readonly seats: number;
}

// A golden dataset's file, read: what the ballot set is made from.
interface Reading<D extends GoldenDataset> extends Terms {
	readonly options: readonly string[];
	readonly ballots: readonly RankedBallot[];
	readonly read: GoldenReads[D];
}

// Every golden dataset lets a ballot mark any number of its options.
const marked: CountValue = { min: 1, max: 'all' };

// The rules each spec version counts a golden dataset under. One that a golden test starts counting
// doesn't type-check until its rules are here.
function rulesFor({ canRankEqually, seats }: Terms): GoldenRules {
	const ranked = { marked, equalRankings: canRankEqually };
	return {
		'instant-runoff/1': { method: 'instant-runoff', specVersion: 1, parameters: { marked } },
		'schulze/1': { method: 'schulze', specVersion: 1, parameters: ranked },
		'ranked-pairs/1': { method: 'ranked-pairs', specVersion: 1, parameters: ranked },
		'copeland/1': { method: 'copeland', specVersion: 1, parameters: ranked },
		'borda/1': { method: 'borda', specVersion: 1, parameters: ranked },
		'au-stv-senate/1': {
			method: 'au-stv-senate',
			specVersion: 1,
			parameters: { marked, seats },
		},
	};
}

// Reads each single-seat golden dataset's file, as its Conversion says.
const readers: {
	readonly [D in SingleSeatDataset]: (file: string) => Reading<D> | Promise<Reading<D>>;
} = {
	'burlington-mayoral-election-2009': (file) => {
		const read = burlingtonPoll(readFileSync(file, 'utf8'));
		const { options, ballots } = read;
		return { options, ballots, read, canRankEqually: false, seats: 1 };
	},
	'alaska-special-general-election-2022': async (file) => {
		const read = await alaskaPoll(linesIn(createReadStream(file)));
		const { ballots } = read;
		return { options: alaskaOptions, ballots, read, canRankEqually: false, seats: 1 };
	},
	'glasgow-city-council-election-govan-2007': (file) => {
		const read = readPreflib(readFileSync(file, 'utf8'));
		const ballots = preflibBallots(read);
		return { options: read.alternatives, ballots, read, canRankEqually: false, seats: 1 };
	},
	'debian-project-leader-election-2006': (file) => {
		const read = readDebianTally(readFileSync(file, 'utf8'));
		const { options, ballots } = read;
		return { options, ballots, read, canRankEqually: true, seats: 1 };
	},
};

/** Every single-seat golden dataset. */
export const singleSeatDatasets = Object.keys(readers) as readonly SingleSeatDataset[];

/**
Reads a single-seat golden dataset's ballot set from its file.
@typeParam D - The golden dataset.
@param dataset - The golden dataset's identifier.
@param file - The path of its file, which is already there.
@returns The ballot set.
@throws An {@link Error} when the file can't be read.
@throws A {@link RangeError} when it isn't written as the golden dataset's file is.
*/
export async function goldenBallotSet<D extends SingleSeatDataset>(
	dataset: D,
	file: string,
): Promise<GoldenBallotSet<D>> {
	return ballotSetFrom<D>(await readers[dataset](file));
}

/**
Reads a state's or territory's ballot set in the Senate's golden dataset from its formal
preferences zip.
@param state - The state or territory.
@param zip - The path of its zip, which is already there.
@returns The ballot set.
@throws An {@link Error} when the zip can't be read, or doesn't hold the state's formal preferences.
@throws A {@link RangeError} when they aren't written as a formal preferences file is.
*/
export async function senateBallotSet(
	state: SenateState,
	zip: string,
): Promise<GoldenBallotSet<'australian-senate-election-2025'>> {
	const counted: ByteCount = { bytes: 0 };
	const entry = await zipEntry(zip, preferencesCsv(state));
	const papers = await readSenateBallots(linesIn(entry, counted));
	const seats = senateSeats[state];
	return ballotSetFrom<'australian-senate-election-2025'>({
		options: papers.layout.options,
		ballots: papers.ballots,
		read: { ...papers, csvBytes: counted.bytes, seats },
		canRankEqually: false,
		seats,
	});
}

// Makes a ballot set of a golden dataset's file, read, with the lot order and the rules that its polls
// take.
function ballotSetFrom<D extends GoldenDataset>(reading: Reading<D>): GoldenBallotSet<D> {
	const { options, ballots, read } = reading;
	const lotOrder = lotOrderOf(workedExamplesSeed, options);
	const rules = rulesFor(reading);
	return {
		options,
		ballots,
		lotOrder,
		read,
		pollUnder: (key) => ({ rules: rules[key], options, ballots, lotOrder }),
	};
}
