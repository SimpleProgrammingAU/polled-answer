// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	FractionString,
	OptionIdentifier,
	TieBreakPlace,
	TraceEvent,
} from '@polledanswer/schemas/trace/1';

import { groupBallots, rankedKey, type RankedBallot } from '../../ballots.ts';
import {
	compareFractions,
	fraction,
	multiplyRoundedDown,
	writtenFraction,
	type Fraction,
} from '../../fraction.ts';
import { add, integer, subtract, type Integer } from '../../integer.ts';
import type { MethodCount, SpecVersion } from '../../method-count.ts';
import type { AustralianSenateStvRules, CountInput } from '../../rules.ts';
import { byLotOrder } from '../../tie-breaks.ts';
import { writtenTotals } from '../../totals.ts';

/**
Counts a poll under Australian Senate STV's spec version 1 (docs/methods/specs/au-stv-senate/1.md),
in rounds, to fill its seats. Round 1 counts first preferences, and each later round makes one
transfer: an elected option's surplus, at the transfer value the surplus divided by its ballots
gives, or one parcel of an excluded option's ballots, at the transfer value they carry. Transfer
values are exact fractions, and a transfer rounds down only the votes it gives each option and the
exhausted votes it adds. An option is elected when its votes reach the quota, when the continuing
options are no more than the unfilled seats, or as the one with more votes of the last two for the
last seat. Otherwise the option with the fewest votes is excluded. At the tie-break points Tie for
exclusion and Tie in the order of election, the earlier rounds and then the lot order break a tie,
and at Tie for the last seat, the lot order alone.
@param input - The poll's rules and options, its ballots, and its lot order.
@returns The count's events, up to its result, and the options it elects, in their order of election.
@throws A {@link RangeError} when a ballot ranks no option, ranks options equally or ranks an option that isn't one of the poll's, anywhere in its ranking, rather than counting it some other way (ADR 0013), when the lot order leaves out one of the poll's options or holds one twice, or when `seats` isn't a safe integer of at least 1.
@example
```ts
const { elected } = countAustralianSenateStv({ rules: { method: 'au-stv-senate', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, seats: 2 } }, options: ['alice', 'bob', 'carol'], ballots: [['alice', 'bob'], ['alice', 'bob'], ['alice', 'bob'], ['bob'], ['carol']], lotOrder: ['bob', 'alice', 'carol'] }); // ['alice', 'bob']
```
*/
export function countAustralianSenateStv(input: CountInput<AustralianSenateStvRules>): MethodCount {
	const senateCount = new SenateCount(input);
	return senateCount.count();
}

/** Australian Senate STV's spec version 1, as the engine counts it: ranked ballots, with `equalRankings` fixed at `false`, and the parameter `seats` added. */
export const australianSenateStv1: SpecVersion<AustralianSenateStvRules> = {
	ballotType: 'ranked',
	fixedParameters: { equalRankings: false },
	addedParameters: [{ id: 'seats', kind: 'size' }],
	count: countAustralianSenateStv,
};

// Ballots that mean the same, where the count has placed them: one of their rankings, how many
// there are, and the place in that ranking of the option they're with, or -1 before round 1.
interface Placed {
	readonly ranking: RankedBallot;
	readonly size: Integer;
	readonly at: number;
}

// The ballots an option holds at one transfer value, which are one parcel once the option is
// excluded, and the votes they brought it: for each round in which it received some of them, their
// number times the transfer value, rounded down.
interface Parcel {
	readonly transferValue: Fraction;
	readonly ballots: Placed[];
	votes: Integer;
}

// Where an option stands in the count: whether it's continuing, elected or excluded, its votes, its
// ballots in parcels, by their transfer value as a trace writes it, and its votes at the end of each
// round, from round 1, which the tie-breaks look back on.
interface Holding {
	readonly option: OptionIdentifier;
	// Its place in the lot order, from 0.
	readonly lotPlace: number;
	status: 'continuing' | 'elected' | 'excluded';
	votes: Integer;
	readonly parcels: Map<FractionString, Parcel>;
	readonly history: Integer[];
}

// A transfer that a round makes: the ballots it moves, from which option, at what transfer value,
// and how far that option's votes fall.
interface Transfer {
	readonly from: Holding;
	readonly transferValue: Fraction;
	readonly ballots: readonly Placed[];
	readonly fall: Integer;
}

// What moving ballots on gives: how many of them each continuing option receives, `0` included, in
// the poll's order, how many are exhausted, and the votes the continuing options gain in all.
interface Moved {
	readonly received: ReadonlyMap<OptionIdentifier, Integer>;
	readonly exhausted: Integer;
	readonly gained: Integer;
}

// The count's working, from the quota to its result, as docs/methods/specs/au-stv-senate/1.md,
// "Counting", numbers its steps.
class SenateCount {
	readonly #seats: number;
	readonly #lotOrder: readonly OptionIdentifier[];
	// Every option, in the poll's order, which the trace follows.
	readonly #holdings: readonly Holding[];
	// Each option's holding, by its identifier. It takes any entry of a ranking as a key, a group or
	// a missing entry included, for which it finds nothing.
	readonly #byOption: ReadonlyMap<RankedBallot[number] | undefined, Holding>;
	// The ballots before round 1, each group placed before the first option it ranks.
	readonly #unplaced: Placed[] = [];
	readonly #quota: Integer;
	readonly #events: TraceEvent[] = [];
	// The options elected, in their order of election.
	readonly #elected: Holding[] = [];
	// The exclusion in progress: its parcels still to be transferred, the lowest transfer value first,
	// so that the next, the highest, is last.
	readonly #exclusion: { readonly holding: Holding; readonly parcel: Parcel }[] = [];
	#round = 0;
	#exhaustedVotes = integer(0);
	#votesLostToRounding = integer(0);

	constructor({ rules, options, ballots, lotOrder }: CountInput<AustralianSenateStvRules>) {
		const { seats } = rules.parameters;
		// A caller in JavaScript, or with JSON, could pass anything, and `count` checks neither of
		// these before it calls the spec version's count.
		if (!Number.isSafeInteger(seats) || seats < 1) {
			throw new RangeError(
				`The parameter seats must be a safe integer of at least 1, not ${String(seats)}.`,
			);
		}
		const lots = new Set(lotOrder);
		if (lots.size !== lotOrder.length || options.some((option) => !lots.has(option))) {
			throw new RangeError("The lot order must hold each of the poll's options once.");
		}
		this.#seats = seats;
		this.#lotOrder = lotOrder;
		this.#holdings = options.map((option): Holding => {
			return {
				option,
				lotPlace: lotOrder.indexOf(option),
				status: 'continuing',
				votes: integer(0),
				parcels: new Map(),
				history: [],
			};
		});
		this.#byOption = new Map<RankedBallot[number] | undefined, Holding>(
			this.#holdings.map((holding) => [holding.option, holding]),
		);
		for (const { ballot, size } of groupBallots(ballots, rankedKey)) {
			checkRanking(ballot, this.#byOption);
			this.#unplaced.push({ ranking: ballot, size, at: -1 });
		}
		// Step 1: the ballots divided by one more than the seats, rounded down, plus 1. The seats are
		// added to as an Integer, since one more than the largest safe integer isn't one.
		const one = integer(1);
		const share = fraction(one, add(integer(seats), one));
		this.#quota = add(multiplyRoundedDown(ballotsIn(this.#unplaced), share), one);
	}

	#startRound(): void {
		this.#round += 1;
		this.#events.push({ type: 'RoundStarted', round: this.#round });
	}

	// Ends a round with its totals: the votes of each continuing and elected option, and of each
	// excluded option that still has ballots to transfer, and the exhausted votes and votes lost to
	// rounding so far. Each option's votes go into its history.
	#endRound(): void {
		const totals = new Map<OptionIdentifier, Integer>();
		for (const holding of this.#holdings) {
			holding.history.push(holding.votes);
			if (holding.status !== 'excluded' || holding.parcels.size > 0) {
				totals.set(holding.option, holding.votes);
			}
		}
		this.#events.push({
			type: 'TotalsComputed',
			totals: writtenTotals(totals),
			exhaustedVotes: String(this.#exhaustedVotes),
			votesLostToRounding: String(this.#votesLostToRounding),
		});
	}

	// Step 3: elects each continuing option whose votes have reached the quota. No more options than
	// the unfilled seats can reach it. Each option elected by the quota keeps at least the quota for
	// the rest of the count, and the options' votes, the exhausted votes and the votes lost to
	// rounding always add up to the ballots. A transfer can make the votes lost to rounding fall,
	// but only by winning back what rounding lost when the transferred ballots arrived, so in all
	// they never fall below 0, and the options' votes never add up to more than the ballots. Since
	// the quota times one more than the seats is more than the ballots, at most as many options as
	// there are seats can ever have the quota.
	#electByQuota(): void {
		this.#electInOrder(this.#continuing().filter(({ votes }) => votes >= this.#quota));
	}

	// Step 4: what the count does after a round, asked again after an exclusion that takes no round.
	// It gives the transfer that the next round makes, or `undefined` when the count ends.
	#whatComesNext(): Transfer | undefined {
		for (;;) {
			// 1. Every seat is filled.
			if (this.#elected.length === this.#seats) {
				return undefined;
			}
			// 2. The exclusion in progress has a parcel to transfer.
			const next = this.#exclusion.pop();
			if (next !== undefined) {
				return this.#parcelTransfer(next.holding, next.parcel);
			}
			// 3. A surplus waits, the earliest in the order of election first. An elected option has
			// more votes than the quota only until its surplus is transferred.
			const surplus = this.#elected.find(({ votes }) => votes > this.#quota);
			if (surplus !== undefined) {
				return this.#surplusTransfer(surplus);
			}
			const continuing = this.#continuing();
			const [first, ...others] = continuing;
			const unfilled = this.#seats - this.#elected.length;
			// 4. The continuing options are no more than the unfilled seats.
			if (first === undefined || continuing.length <= unfilled) {
				this.#electInOrder(continuing);
				return undefined;
			}
			// 5. Two options are continuing for the last seat.
			if (unfilled === 1 && others.length === 1) {
				this.#electToLastSeat(first, others);
				return undefined;
			}
			// 6. Otherwise, the option with the fewest votes is excluded.
			this.#exclude(first, others);
		}
	}

	#continuing(): Holding[] {
		return this.#holdings.filter(({ status }) => status === 'continuing');
	}

	// Elects options in the round just finished, in their order of election: by their votes, the
	// most first, with a tie in the order of election before each group of them with equal votes.
	#electInOrder(holdings: readonly Holding[]): void {
		const inOrder = holdings.toSorted((first, second) => byStanding(first, second));
		// A Map keeps its keys in the order they're first set, so the votes go from the most down.
		const byVotes = Map.groupBy(inOrder, ({ votes }) => votes);
		for (const equal of byVotes.values()) {
			if (equal.length > 1) {
				this.#events.push({
					type: 'TieBroken',
					tieBreakPoint: 'tie-in-the-order-of-election',
					round: this.#round,
					choosing: equal.length,
					order: places(equal),
				});
			}
			for (const holding of equal) {
				this.#elect(holding);
			}
		}
	}

	#elect(holding: Holding): void {
		holding.status = 'elected';
		this.#elected.push(holding);
		this.#events.push({ type: 'OptionElected', option: holding.option });
	}

	// Step 4's fifth rule: of the last two continuing options, elects the one with more votes, or,
	// when their votes are equal, the earlier in the lot order, which alone breaks a tie for the
	// last seat.
	#electToLastSeat(first: Holding, others: readonly Holding[]): void {
		let elected = first;
		for (const holding of others) {
			if (
				holding.votes > elected.votes ||
				(holding.votes === elected.votes && holding.lotPlace < elected.lotPlace)
			) {
				elected = holding;
			}
		}
		const tied = [first, ...others].filter(({ votes }) => votes === elected.votes);
		if (tied.length > 1) {
			const tiedOptions = new Set(tied.map(({ option }) => option));
			this.#events.push({
				type: 'TieBroken',
				tieBreakPoint: 'tie-for-the-last-seat',
				round: this.#round,
				choosing: 1,
				order: byLotOrder(tiedOptions, this.#lotOrder),
			});
		}
		this.#elect(elected);
	}

	// Step 4's sixth rule: excludes the continuing option with the fewest votes, which stands lowest,
	// with a tie for exclusion when others share its votes. Its parcels wait to be transferred,
	// highest transfer value first, so that those at a whole vote go first. An option with no
	// ballots has none, and its exclusion takes no round. No exclusion is in progress, since step 4
	// finishes one before it excludes another option.
	#exclude(first: Holding, others: readonly Holding[]): void {
		let excluded = first;
		for (const holding of others) {
			if (byStanding(holding, excluded) > 0) {
				excluded = holding;
			}
		}
		const tied = [first, ...others].filter(({ votes }) => votes === excluded.votes);
		if (tied.length > 1) {
			this.#events.push({
				type: 'TieBroken',
				tieBreakPoint: 'tie-for-exclusion',
				round: this.#round,
				choosing: 1,
				order: places(tied.toSorted((one, other) => byStanding(one, other))),
			});
		}
		excluded.status = 'excluded';
		this.#events.push({ type: 'OptionExcluded', option: excluded.option });
		const parcels = [...excluded.parcels.values()].toSorted((one, other) =>
			compareFractions(one.transferValue, other.transferValue),
		);
		for (const parcel of parcels) {
			this.#exclusion.push({ holding: excluded, parcel });
		}
	}

	// Step 5: an elected option's surplus, which moves every ballot it has at one transfer value,
	// the surplus divided by their number, and leaves it the quota.
	#surplusTransfer(holding: Holding): Transfer {
		const ballots: Placed[] = [];
		for (const parcel of holding.parcels.values()) {
			for (const placed of parcel.ballots) {
				ballots.push(placed);
			}
		}
		const fall = subtract(holding.votes, this.#quota);
		holding.parcels.clear();
		holding.votes = this.#quota;
		return { from: holding, transferValue: fraction(fall, ballotsIn(ballots)), ballots, fall };
	}

	// Step 6: one parcel of an excluded option's ballots, at the transfer value they carry, which
	// takes the votes they brought it.
	#parcelTransfer(holding: Holding, parcel: Parcel): Transfer {
		holding.parcels.delete(writtenFraction(parcel.transferValue));
		holding.votes = subtract(holding.votes, parcel.votes);
		const { transferValue, ballots, votes: fall } = parcel;
		return { from: holding, transferValue, ballots, fall };
	}

	// A round that makes a transfer. The votes lost to rounding are those the transferring option's
	// fall by, less those the continuing options gain and the exhausted votes the round adds (step 7).
	#transfer({ from, transferValue, ballots, fall }: Transfer): void {
		this.#startRound();
		const { received, exhausted, gained } = this.#moveOn(ballots, transferValue);
		const exhaustedVotes = multiplyRoundedDown(exhausted, transferValue);
		this.#exhaustedVotes = add(this.#exhaustedVotes, exhaustedVotes);
		const lost = subtract(subtract(fall, gained), exhaustedVotes);
		this.#votesLostToRounding = add(this.#votesLostToRounding, lost);
		this.#events.push({
			type: 'BallotsTransferred',
			from: from.option,
			transferValue: writtenFraction(transferValue),
			received: writtenTotals(received),
			exhausted: String(exhausted),
		});
		this.#endRound();
	}

	// Moves ballots at a transfer value to the continuing option each ranks highest after its place,
	// into that option's parcel at the transfer value. Each option gains the ballots it receives
	// times the transfer value, rounded down. A ballot that ranks no continuing option is exhausted.
	#moveOn(ballots: readonly Placed[], transferValue: Fraction): Moved {
		const arriving = new Map(
			this.#continuing().map((holding): [Holding, Placed[]] => [holding, []]),
		);
		let exhausted = integer(0);
		for (const placed of ballots) {
			const next = this.#nextPlace(placed);
			if (next === undefined) {
				exhausted = add(exhausted, placed.size);
			} else {
				arriving
					.get(next.holding)
					?.push({ ranking: placed.ranking, size: placed.size, at: next.at });
			}
		}
		const key = writtenFraction(transferValue);
		const received = new Map<OptionIdentifier, Integer>();
		let gained = integer(0);
		for (const [holding, arrived] of arriving) {
			const ballotCount = ballotsIn(arrived);
			received.set(holding.option, ballotCount);
			if (arrived.length === 0) {
				continue;
			}
			const votes = multiplyRoundedDown(ballotCount, transferValue);
			holding.votes = add(holding.votes, votes);
			gained = add(gained, votes);
			const parcel = holding.parcels.get(key);
			if (parcel === undefined) {
				holding.parcels.set(key, { transferValue, ballots: arrived, votes });
			} else {
				// A loop, not a spread, which could pass more arguments than a call takes.
				for (const placed of arrived) {
					parcel.ballots.push(placed);
				}
				parcel.votes = add(parcel.votes, votes);
			}
		}
		return { received, exhausted, gained };
	}

	// The continuing option that ballots rank highest after their place, with its place in their
	// ranking, or `undefined` when they rank none, so that they're exhausted. `checkRanking` has made
	// sure that every entry is one of the poll's options, never a group.
	#nextPlace({
		ranking,
		at,
	}: Placed): { readonly holding: Holding; readonly at: number } | undefined {
		for (let place = at + 1; place < ranking.length; place += 1) {
			const holding = this.#byOption.get(ranking[place]);
			if (holding?.status === 'continuing') {
				return { holding, at: place };
			}
		}
		return undefined;
	}

	// Counts the poll, from the quota to its last round, and gives the options it elects.
	count(): MethodCount {
		this.#events.push({ type: 'QuotaComputed', quota: String(this.#quota) });
		// Step 2: round 1 places each ballot with the option it ranks first, at a whole vote, which
		// gives each option as many votes as it has ballots, and exhausts none.
		this.#startRound();
		this.#moveOn(this.#unplaced, fraction(1, 1));
		this.#endRound();
		for (;;) {
			this.#electByQuota();
			const transfer = this.#whatComesNext();
			if (transfer === undefined) {
				return { events: this.#events, elected: this.#elected.map(({ option }) => option) };
			}
			this.#transfer(transfer);
		}
	}
}

// Compares two options as both of the tie-break points that look back do
// (docs/methods/specs/au-stv-senate/1.md, "Tie for exclusion", and
// docs/methods/specs/au-stv-senate/1.md, "Tie in the order of election"), as words are compared
// letter by letter: by their votes at the latest round at which they had different votes, the more
// first, and when they had equal votes at every round, by the lot order, the earlier first. So of two
// options with different votes now, the one with more comes first. Gives a number below 0 when the
// first comes first.
function byStanding(first: Holding, second: Holding): number {
	return byEarlierRounds(first, second) || first.lotPlace - second.lotPlace;
}

// Compares two options by their votes at the latest round at which they differed, the more first,
// or gives 0 when they had equal votes at every round.
function byEarlierRounds(first: Holding, second: Holding): number {
	for (let round = first.history.length - 1; round >= 0; round -= 1) {
		const mine = first.history[round];
		const theirs = second.history[round];
		if (mine !== undefined && theirs !== undefined && mine !== theirs) {
			return mine > theirs ? -1 : 1;
		}
	}
	return 0;
}

// The order a tie-break puts tied options in, best first, from options already in that order. The
// lot order settles an option's place when it had equal votes at every round with another of them,
// which the rules leave in an unbreakable tie, and the rules settle the rest.
function places(tied: readonly Holding[]): TieBreakPlace[] {
	return tied.map((holding): TieBreakPlace => {
		const isUnbreakable = tied.some(
			(other) => other !== holding && byEarlierRounds(holding, other) === 0,
		);
		return { option: holding.option, settledBy: isUnbreakable ? 'lotOrder' : 'rules' };
	});
}

// How many ballots some groups of them hold.
function ballotsIn(groups: readonly Placed[]): Integer {
	let ballots = integer(0);
	for (const { size } of groups) {
		ballots = add(ballots, size);
	}
	return ballots;
}

// Refuses a ranking that ranks no option, ranks options equally, or ranks an option that isn't one
// of the poll's, wherever in the ranking it does, before the count reads any of it, so that the
// count fails rather than counting it some other way (ADR 0013).
function checkRanking(
	ranking: RankedBallot,
	pollOptions: ReadonlyMap<RankedBallot[number] | undefined, unknown>,
): void {
	if (ranking.length === 0) {
		throw new RangeError('A ballot ranks no option, so it has no first preference to count.');
	}
	for (const entry of ranking) {
		if (typeof entry !== 'string') {
			throw new RangeError(
				"A ballot ranks options equally, which Australian Senate STV's spec version 1 doesn't allow.",
			);
		}
		if (!pollOptions.has(entry)) {
			throw new RangeError(
				`A ballot ranks ${JSON.stringify(entry)}, which isn't one of the poll's options.`,
			);
		}
	}
}
