// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The Senate's golden dataset (docs/methods/datasets.md, "Australian Senate election, 2025"): each state's formal preferences, which the engine's Senate ballot paper reader turns into ballots, and the AEC's distribution of preferences, which each count is checked against, count n against round n (docs/methods/specs/au-stv-senate/1.md, "Golden datasets").

// A candidate's column, as the Northern Territory's file names it.
// cspell:ignore CHIVERS

import assert from 'node:assert/strict';

import type {
	BallotsTransferred,
	OptionIdentifier,
	TotalsComputed,
	Trace,
	TraceEvent,
} from '@polledanswer/schemas/trace/1';

import {
	senateBallotPaperReader,
	type RankedBallot,
	type SenateBallotPaperLayout,
} from '../../src/count.ts';
import { csvFields } from './csv.ts';

/** The columns that start each row of a formal preferences file, before its marks. */
export const paperColumns = [
	'State',
	'Division',
	'Vote Collection Point Name',
	'Vote Collection Point ID',
	'Batch No',
	'Paper No',
] as const;

/** A state's ballot papers, as its formal preferences file lays them out. */
export interface SenateFileLayout extends SenateBallotPaperLayout {
	/** How many of the file's mark columns are squares above the line, one for each group. */
	readonly groupColumns: number;
}

// The code before the colon in a mark column's name, such as `A` in `A:CHIVERS Ian`.
function codeOf(column: string): string {
	return column.slice(0, column.indexOf(':'));
}

/**
Reads a formal preferences file's header: after its first six columns, a column for each group
above the line, then one for each candidate below it. A candidate's column names its group's code,
or `UG` for none. The candidates' columns start at the first column whose code an earlier one has.
@param header - The header row's fields.
@returns Each option, which is its candidate's column name, and each group's options, in the file's order.
@throws A {@link RangeError} when the header doesn't start with the six columns, has no candidates' columns after its groups', or a candidate names a group that has no column.
*/
export function senateFileLayout(header: readonly string[]): SenateFileLayout {
	const leading = header.slice(0, paperColumns.length).map((name) => name.trim());
	if (leading.join(',') !== paperColumns.join(',')) {
		throw new RangeError(`A formal preferences file starts with ${paperColumns.join(', ')}.`);
	}
	const columns = header.slice(paperColumns.length);
	const seen = new Set<string>();
	const groupColumns = columns.findIndex((column) => {
		const code = codeOf(column);
		const isRepeated = seen.has(code);
		seen.add(code);
		return isRepeated;
	});
	if (groupColumns === -1) {
		throw new RangeError(
			'A formal preferences file has a column for each candidate after its groups.',
		);
	}
	const options = columns.slice(groupColumns);
	const codes = columns.slice(0, groupColumns).map((column) => codeOf(column));
	for (const option of options) {
		const code = codeOf(option);
		if (code !== 'UG' && !codes.includes(code)) {
			throw new RangeError(`The candidate ${option} names a group that has no column.`);
		}
	}
	const groups = codes.map((code) => options.filter((option) => codeOf(option) === code));
	return { options, groups, groupColumns };
}

/** What a state's formal preferences give. */
export interface SenateBallots {
	/** How the papers are laid out. */
	readonly layout: SenateFileLayout;
	/** The ballot each formal paper gives, in the file's order, those that mean the same sharing one array. */
	readonly ballots: readonly RankedBallot[];
	/** How many papers are informal by the Senate ballot papers rules. */
	readonly informal: number;
}

/**
Reads a state's formal preferences file, a line at a time, turning each paper's marks into a ballot
with the engine's {@link senateBallotPaperReader}, as the golden dataset's Conversion says. Papers
whose ballots are the same share one array, which changes nothing that a count is given.
@param lines - The file's lines, its header first.
@returns The papers' layout and ballots, and how many are informal.
@throws A {@link RangeError} when the header isn't a formal preferences file's, a row has more marks than the paper has squares, or a mark isn't a whole number.
*/
export async function readSenateBallots(lines: AsyncIterable<string>): Promise<SenateBallots> {
	let read: ReturnType<typeof senateBallotPaperReader> | undefined;
	let layout: SenateFileLayout | undefined;
	// Each option's character in a ballot's key, so that a key is a character for each option.
	const characters = new Map<OptionIdentifier, string>();
	const ballots: RankedBallot[] = [];
	const shared = new Map<string, RankedBallot>();
	let informal = 0;
	for await (const line of lines) {
		const fields = csvFields(line);
		if (read === undefined || layout === undefined) {
			layout = senateFileLayout(fields);
			read = senateBallotPaperReader(layout);
			for (const [index, option] of layout.options.entries()) {
				characters.set(option, String.fromCodePoint(0x1_00 + index));
			}
			continue;
		}
		const marks = fields
			.slice(paperColumns.length)
			.map((mark) => (mark === '' ? undefined : Number(mark)));
		const reading = read({
			aboveTheLine: marks.slice(0, layout.groupColumns),
			belowTheLine: marks.slice(layout.groupColumns),
		});
		if (reading === undefined) {
			informal += 1;
			continue;
		}
		const key = reading.ballot.map((option) => characters.get(option)).join('');
		const ballot = shared.get(key) ?? reading.ballot;
		shared.set(key, ballot);
		ballots.push(ballot);
	}
	if (layout === undefined) {
		throw new RangeError('A formal preferences file has a header.');
	}
	return { layout, ballots, informal };
}

/** One row of a distribution of preferences: one candidate's, or the exhausted votes', or the votes lost to rounding, at one count. */
export interface DistributionRow {
	/** The count, from 1. */
	readonly count: number;
	/** The candidate's place among the paper's squares, from 1, or 1001 for exhausted votes and 1002 for votes lost to rounding. */
	readonly ballotPosition: number;
	/** The candidate's group's code, or `UG`, as the CSV writes it, with a leading space. */
	readonly ticket: string;
	/** The candidate's surname, or `Exhausted` or `Gain/Loss`. */
	readonly surname: string;
	/** The candidate's given names. */
	readonly givenName: string;
	/** The papers it gains or loses at the count. */
	readonly papers: string;
	/** The votes it gains or loses at the count. */
	readonly voteTransferred: string;
	/** Its votes, the exhausted votes, or the votes lost to rounding, by the end of the count. */
	readonly progressiveVoteTotal: string;
	/** The transfer value of the count's papers, to 27 decimal places. */
	readonly transferValue: string;
	/** `Elected`, `Excluded` or empty. */
	readonly status: string;
	/** `True` at the count where its status changes, and empty otherwise. */
	readonly changed: string;
	/** Its place in the order of election, from 1, or 0. */
	readonly orderElected: number;
}

/** A state's distribution of preferences. */
export interface Distribution {
	/** The seats it fills. */
	readonly vacancies: number;
	/** The formal papers it counts. */
	readonly totalFormalPapers: number;
	/** Its quota. */
	readonly quota: string;
	/** Each count's rows, by its number. */
	readonly counts: ReadonlyMap<number, readonly DistributionRow[]>;
}

/**
Reads a state's distribution of preferences, `SenateStateDOPDownload-31496-<state>.csv`, by the
names in its header row.
@param lines - The file's lines, its header first.
@returns Its seats, formal papers and quota, and each count's rows.
@throws A {@link RangeError} when it lacks a column or rows, or its rows disagree on the seats, the formal papers or the quota.
*/
export function readDistribution(lines: readonly string[]): Distribution {
	const [header, ...rows] = lines.filter((line) => line !== '').map((line) => csvFields(line));
	const [first] = rows;
	if (header === undefined || first === undefined) {
		throw new RangeError('A distribution of preferences has a header row, then rows.');
	}
	const columns = new Map(header.map((name, index) => [name, index]));
	const field = (row: readonly string[], name: string): string => {
		const index = columns.get(name);
		if (index === undefined) {
			throw new RangeError(`A distribution of preferences has a column ${name}.`);
		}
		return row[index] ?? '';
	};
	for (const row of rows) {
		for (const name of ['No Of Vacancies', 'Total Formal Papers', 'Quota']) {
			if (field(row, name) !== field(first, name)) {
				throw new RangeError(
					`A distribution of preferences gives one ${name} on every row.`,
				);
			}
		}
	}
	const rowOf = (row: readonly string[]): DistributionRow => {
		return {
			count: Number(field(row, 'Count')),
			ballotPosition: Number(field(row, 'Ballot Position')),
			ticket: field(row, 'Ticket'),
			surname: field(row, 'Surname'),
			givenName: field(row, 'GivenNm'),
			papers: field(row, 'Papers'),
			voteTransferred: field(row, 'VoteTransferred'),
			progressiveVoteTotal: field(row, 'ProgressiveVoteTotal'),
			transferValue: field(row, 'Transfer Value'),
			status: field(row, 'Status'),
			changed: field(row, 'Changed'),
			orderElected: Number(field(row, 'Order Elected')),
		};
	};
	const counts = Map.groupBy(
		rows.map((row) => rowOf(row)),
		({ count }) => count,
	);
	return {
		vacancies: Number(field(first, 'No Of Vacancies')),
		totalFormalPapers: Number(field(first, 'Total Formal Papers')),
		quota: field(first, 'Quota'),
		counts,
	};
}

// The transfer value of a row whose count moves none of its papers.
const noTransferValue = fifteenPlaces('0/1');

// The ballot positions of the rows that aren't a candidate's.
const exhaustedPosition = 1001;
const roundingPosition = 1002;

/** What one round of a Senate count's trace holds. */
export interface SenateRound {
	/** Its number, from 1. */
	readonly round: number;
	/** The ballots it transfers, which every round but the first does. */
	transfer?: BallotsTransferred;
	/** Each option's votes, the exhausted votes and the votes lost to rounding, once it's done. */
	totals?: TotalsComputed;
	/** The options elected after it, before the next round starts. */
	readonly elected: OptionIdentifier[];
	/** The options excluded after it, before the next round starts. */
	readonly excluded: OptionIdentifier[];
}

/**
Splits a Senate count's trace into its rounds: each from its `RoundStarted`, with its transfer, its
totals, and the options elected and excluded before the next round starts.
@param trace - The count's trace.
@returns Its quota and its rounds, in order.
*/
export function senateRounds(trace: Trace): {
	readonly quota: string;
	readonly rounds: readonly SenateRound[];
} {
	const quotas = trace.events.flatMap((event) =>
		event.type === 'QuotaComputed' ? [event.quota] : [],
	);
	const rounds: SenateRound[] = [];
	for (const event of trace.events) {
		if (event.type === 'RoundStarted') {
			rounds.push({ round: event.round, elected: [], excluded: [] });
		} else {
			addTo(rounds.at(-1), event);
		}
	}
	return { quota: quotas.join(', '), rounds };
}

// Adds an event to the round it's in, if it's one that a round holds.
function addTo(round: SenateRound | undefined, event: TraceEvent): void {
	switch (event.type) {
		case 'BallotsTransferred': {
			assert.ok(round !== undefined);
			round.transfer = event;
			break;
		}
		case 'TotalsComputed': {
			assert.ok(round !== undefined);
			round.totals = event;
			break;
		}
		case 'OptionElected': {
			round?.elected.push(event.option);
			break;
		}
		case 'OptionExcluded': {
			round?.excluded.push(event.option);
			break;
		}
		default: {
			break;
		}
	}
}

/**
Writes a transfer value as the AEC's distribution does: its integer part and its first 15 decimal
places, truncated, which are the only ones it writes other than 0.
@param transferValue - The transfer value, as a trace writes a fraction, such as `3/7`.
@returns It to 15 decimal places, such as `0.428571428571428`.
*/
export function fifteenPlaces(transferValue: string): string {
	const [numerator, denominator] = transferValue.split('/', 2);
	assert.ok(numerator !== undefined && denominator !== undefined);
	const scaled = (BigInt(numerator) * 10n ** 15n) / BigInt(denominator);
	const digits = String(scaled).padStart(16, '0');
	return `${digits.slice(0, -15)}.${digits.slice(-15)}`;
}

// A row's transfer value as the AEC writes it, to its first 15 decimal places, when every later
// place is 0.
function writtenPlaces(transferValue: string): string {
	const point = transferValue.indexOf('.');
	const rest = transferValue.slice(point + 16);
	return /^0*$/v.test(rest) ? transferValue.slice(0, point + 16) : transferValue;
}

/** A state's poll, as a check against its distribution of preferences needs it. */
export interface CountedPoll extends Pick<SenateFileLayout, 'options' | 'groupColumns'> {
	/** The ballots it counts, one for each formal paper. */
	readonly ballots: number;
	/** The seats it fills. */
	readonly seats: number;
}

/**
Checks a Senate count against a state's distribution of preferences, count n against round n, as
the spec version's Golden datasets section says, adding the transfer values to 15 decimal places.
@param trace - The count's trace.
@param distribution - The state's distribution of preferences.
@param poll - The poll's options, how many group columns come before them, which a row's ballot position counts, its ballots and its seats.
@returns A message for each way they differ, or none.
*/
export function distributionMismatches(
	trace: Trace,
	distribution: Distribution,
	poll: CountedPoll,
): string[] {
	const mismatches: string[] = [];
	const differ = (where: string, what: string, given: string, expected: string): void => {
		if (given !== expected) {
			mismatches.push(
				`${where}: the distribution gives ${what} ${expected}, but the count ${given}.`,
			);
		}
	};
	const { quota, rounds } = senateRounds(trace);
	differ('The quota', 'it as', quota, distribution.quota);
	differ('The seats', 'them as', String(poll.seats), String(distribution.vacancies));
	differ(
		'The formal papers',
		'them as',
		String(poll.ballots),
		String(distribution.totalFormalPapers),
	);
	differ(
		'The counts',
		'their number as',
		String(rounds.length),
		String(distribution.counts.size),
	);
	const elected = trace.events.flatMap((event) =>
		event.type === 'ResultDeclared' ? event.result.elected : [],
	);
	// Every row a count has: one for each option, by its ballot position, and the exhausted votes' and the votes lost to rounding.
	const everyRow = [
		...poll.options.map((option, index) => [poll.groupColumns + index + 1, option] as const),
		[exhaustedPosition, 'the exhausted votes'] as const,
		[roundingPosition, 'the votes lost to rounding'] as const,
	];
	let previous: TotalsComputed | undefined;
	for (const { round, transfer, totals, elected: electedNow, excluded } of rounds) {
		const rows = distribution.counts.get(round);
		if (rows === undefined || totals === undefined) {
			mismatches.push(
				`Round ${String(round)}: the distribution has no count ${String(round)}.`,
			);
			continue;
		}
		// Round 1 counts first preferences, and every later round is a transfer.
		if (transfer === undefined && round > 1) {
			mismatches.push(`Round ${String(round)}: the count transfers no papers.`);
			continue;
		}
		const positions = new Set(rows.map(({ ballotPosition }) => ballotPosition));
		for (const [position, what] of everyRow) {
			if (!positions.has(position)) {
				mismatches.push(`Count ${String(round)}: the distribution has no row for ${what}.`);
			}
		}
		const transferValue = fifteenPlaces(transfer?.transferValue ?? '1/1');
		const changed = new Set<string>();
		for (const row of rows) {
			const where = `Count ${String(round)}, ${row.surname}`;
			if (row.ballotPosition === exhaustedPosition) {
				const votes: string | undefined = totals.exhaustedVotes;
				assert.ok(votes !== undefined);
				differ(where, 'its papers as', transfer?.exhausted ?? '0', row.papers);
				differ(where, 'its votes as', votes, row.progressiveVoteTotal);
				differ(
					where,
					'its votes moved as',
					String(BigInt(votes) - BigInt(previous?.exhaustedVotes ?? 0)),
					row.voteTransferred,
				);
				differ(
					where,
					'its transfer value as',
					transferValue,
					writtenPlaces(row.transferValue),
				);
				continue;
			}
			if (row.ballotPosition === roundingPosition) {
				const lost: string | undefined = totals.votesLostToRounding;
				assert.ok(lost !== undefined);
				differ(where, 'its votes as', lost, row.progressiveVoteTotal);
				differ(
					where,
					'its votes moved as',
					String(BigInt(lost) - BigInt(previous?.votesLostToRounding ?? 0)),
					row.voteTransferred,
				);
				continue;
			}
			const option = poll.options[row.ballotPosition - poll.groupColumns - 1] ?? '';
			const name = [`${row.ticket.trim()}:${row.surname}`, row.givenName]
				.filter((part) => part !== '')
				.join(' ');
			differ(
				`Count ${String(round)}, ballot position ${String(row.ballotPosition)}`,
				'its candidate as',
				option,
				name,
			);
			const votes = totals.totals[option] ?? '0';
			differ(
				`Count ${String(round)}, ${option}`,
				'its votes as',
				votes,
				row.progressiveVoteTotal,
			);
			differ(
				`Count ${String(round)}, ${option}`,
				'its votes moved as',
				String(BigInt(votes) - BigInt(previous?.totals[option] ?? 0)),
				row.voteTransferred,
			);
			// Round 1, the only round without a transfer, gives each option its first preferences.
			const moved = transfer === undefined ? votes : papersMoved(transfer, option);
			differ(`Count ${String(round)}, ${option}`, 'its papers as', moved, row.papers);
			// A candidate's row gives the count's transfer value only when the count moves its papers, and 0 otherwise.
			differ(
				`Count ${String(round)}, ${option}`,
				'its transfer value as',
				moved === '0' ? noTransferValue : transferValue,
				writtenPlaces(row.transferValue),
			);
			if (row.changed !== 'True') {
				continue;
			}
			changed.add(`${row.status} ${option}`);
			if (row.status === 'Elected') {
				differ(
					`Count ${String(round)}, ${option}`,
					'its place in the order of election as',
					String(elected.indexOf(option) + 1),
					String(row.orderElected),
				);
			}
		}
		const decided = [
			...electedNow.map((option) => `Elected ${option}`),
			...excluded.map((option) => `Excluded ${option}`),
		];
		differ(
			`Count ${String(round)}`,
			'the options whose status changes as',
			decided.toSorted(byCodeUnits).join('; '),
			[...changed].toSorted(byCodeUnits).join('; '),
		);
		previous = totals;
	}
	return mismatches;
}

// Orders two strings by their UTF-16 code units.
function byCodeUnits(first: string, second: string): number {
	return Number(first > second) - Number(first < second);
}

// The papers a transfer moves to or from an option: those it receives, or, for the option they come
// from, minus every paper it moves.
function papersMoved(transfer: BallotsTransferred, option: OptionIdentifier): string {
	if (option !== transfer.from) {
		return transfer.received[option] ?? '0';
	}
	const moved = Object.values(transfer.received).reduce(
		(sum, received) => sum + BigInt(received),
		BigInt(transfer.exhausted),
	);
	return String(-moved);
}
