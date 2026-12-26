// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type {
	ByOption,
	FractionString,
	OptionIdentifier,
	TraceEvent,
} from '@polledanswer/schemas/trace/1';

import manifest from '../package.json' with { type: 'json' };
import { fraction, writtenFraction } from './fraction.ts';
import { InvalidInputError } from './invalid-input.ts';
import type { CountByLotOrder, MethodCount } from './method-count.ts';
import { checkLotOrder, checkOptions } from './options.ts';
import type { CountInput, Rules } from './rules.ts';
import { countOf } from './spec-versions.ts';

/**
What working out chances takes: what `count` does, but for the lot order, and a sample of lot orders.
@typeParam R - The poll's rules, which say what its ballots are.
@since 0.3.0
*/
export interface ChancesInput<R extends Rules = Rules> extends Omit<CountInput<R>, 'lotOrder'> {
	/**
	The lot orders to count under when there are too many to work the chances out exactly: at least
	one, each holding every one of the poll's options once. The engine has no randomness, so whoever
	calls it draws them. The more there are, the closer the chances come, and the further the engine
	goes before it falls back on them.
	*/
	readonly sample: readonly (readonly OptionIdentifier[])[];
}

/**
Each option's chance, and whether it's exact.
@since 0.3.0
*/
export interface Chances {
	/** The version of the tally engine that counted the ballots. */
	readonly engineVersion: string;
	/** Every option's chance, in lowest terms: `1/1` when every lot order elects it, and `0/1` when none does. */
	readonly chances: ByOption<FractionString>;
	/** Whether the chances are over every possible lot order, or only over the sample. */
	readonly exact: boolean;
	/** How many lot orders the sample holds, when the chances are only over it. */
	readonly lotOrders?: number;
}

/**
Works out each option's chance: the share of all possible lot orders under which a count of the
poll's ballots elects it, to any seat. It's exact wherever the counts reach few enough ties. It
counts under one lot order, finds the first tie that the lot order broke, and counts again for each
other way the lot order could have broken it, and so on through each of those counts. Once some count
turns on the order of so many options that they have more orders than the sample has lot orders, it
counts under each lot order of the sample instead.
@typeParam R - The poll's rules, which say what its ballots are.
@param input - The poll's rules, options and ballots, and the sample of lot orders.
@returns Every option's chance, and whether it's exact.
@throws An {@link InvalidInputError} for what `count` refuses in the rules, options or ballots, such as an `InvalidBallotError` for an invalid ballot, or when the sample is empty, at `/sample`, or one of its lot orders isn't the poll's options once each, at its place, such as `/sample/3`.
@example
```ts
const ballots = [['alice', 'bob'], ['bob', 'carol'], ['carol', 'alice']];
const { chances } = chancesOf({ rules: { method: 'copeland', specVersion: 1, parameters: { marked: { min: 1, max: 'all' }, equalRankings: false } }, options: ['alice', 'bob', 'carol'], ballots, sample: [['bob', 'alice', 'carol']] }); // { alice: '1/3', bob: '1/3', carol: '1/3' }
```
@since 0.3.0
*/
export function chancesOf<R extends Rules>(input: ChancesInput<R>): Chances {
	const { rules, options, ballots, sample } = input;
	checkOptions(options);
	if (sample.length === 0) {
		const message = 'The sample needs at least one lot order.';
		throw new InvalidInputError({ path: '/sample', message });
	}
	for (const [index, lotOrder] of sample.entries()) {
		checkLotOrder(options, lotOrder, `/sample/${String(index)}`);
	}
	const countUnder = countOf({ rules, options, ballots });
	const electing =
		countEvery(countUnder, options, sample.length) ?? countSample(countUnder, sample);
	const chances = new Map<OptionIdentifier, FractionString>();
	for (const option of options) {
		const share = fraction(electing.byOption.get(option) ?? 0n, electing.lotOrders);
		chances.set(option, writtenFraction(share));
	}
	return {
		engineVersion: manifest.version,
		chances: Object.fromEntries(chances),
		...(electing.isSample ? { exact: false, lotOrders: sample.length } : { exact: true }),
	};
}

// Some lot orders: whether they're only the sample, how many there are, and how many of them elect
// each option that any of them does.
interface Electing {
	readonly isSample: boolean;
	readonly lotOrders: bigint;
	readonly byOption: Map<OptionIdentifier, bigint>;
}

// Adds some lot orders to those that elect each of some options, once for each option, however many
// seats it fills.
function addElecting(
	{ byOption }: Electing,
	elected: readonly OptionIdentifier[],
	lotOrders: bigint,
): void {
	const options = new Set(elected);
	for (const option of options) {
		byOption.set(option, (byOption.get(option) ?? 0n) + lotOrders);
	}
}

// Counts under each lot order of a sample.
function countSample(
	countUnder: CountByLotOrder,
	sample: readonly (readonly OptionIdentifier[])[],
): Electing {
	const electing: Electing = {
		isSample: true,
		lotOrders: BigInt(sample.length),
		byOption: new Map(),
	};
	for (const lotOrder of sample) {
		addElecting(electing, countUnder(lotOrder).elected, 1n);
	}
	return electing;
}

// Every lot order that puts some of the options, those whose places are fixed, in one order. The
// lot order here is one of them, and the count, once it's made, is the count under it.
interface Branch {
	readonly fixed: readonly OptionIdentifier[];
	readonly lotOrder: readonly OptionIdentifier[];
	readonly counted?: MethodCount;
}

// Finds how many of all the possible lot orders elect each option. It starts from all of them, in one
// branch. When a branch's count breaks no tie by the order of options whose places aren't fixed, every
// lot order in the branch gives that count. Otherwise it fixes the place of one more of those options,
// which splits the branch into one for each place among the options fixed before it. By symmetry, each
// holds as many lot orders as the others. It gives up, with nothing, once a branch has to fix so many
// options that they have more than `most` orders. So it never makes more than `most` counts, since
// each branch it finishes holds at least one in `most` of the lot orders.
function countEvery(
	countUnder: CountByLotOrder,
	options: readonly OptionIdentifier[],
	most: number,
): Electing | undefined {
	const electing: Electing = {
		isSample: false,
		lotOrders: ordersOf(options.length),
		byOption: new Map(),
	};
	const branches: Branch[] = [{ fixed: [], lotOrder: options }];
	for (let branch = branches.pop(); branch !== undefined; branch = branches.pop()) {
		const { fixed, lotOrder, counted = countUnder(lotOrder) } = branch;
		const lotOrders = electing.lotOrders / ordersOf(fixed.length);
		const tie = openTie(counted.events, fixed);
		if (tie === undefined) {
			addElecting(electing, counted.elected, lotOrders);
			continue;
		}
		if (tie.isLast) {
			// Every seat but the last goes to the same option throughout the branch.
			addElecting(electing, counted.elected.slice(0, -1), lotOrders);
			addEarliest(electing, tie.options, fixed, lotOrders);
			continue;
		}
		if (ordersOf(fixed.length + 1) > most) {
			return undefined;
		}
		branches.push(...splitBy(tie.free, { fixed, lotOrder, counted }));
	}
	return electing;
}

// A tie that a count breaks by the order of options whose places aren't all fixed.
interface OpenTie {
	readonly options: readonly OptionIdentifier[];
	// One of its options whose place isn't fixed.
	readonly free: OptionIdentifier;
	// Whether it's the last thing the count settles, and by the lot order alone, so that the earliest of
	// its options is the last elected.
	readonly isLast: boolean;
}

// The first tie in a count that it breaks by the order of options whose places aren't all fixed, if
// there is one. A trace has a `TieBroken` event for every tie that the lot order breaks
// (docs/methods/tie-breaks/1.md, "What the trace records"), so nothing else in a count depends on it.
function openTie(
	events: readonly TraceEvent[],
	fixed: readonly OptionIdentifier[],
): OpenTie | undefined {
	for (const [index, event] of events.entries()) {
		if (event.type !== 'TieBroken') {
			continue;
		}
		const later = events.slice(index + 1);
		// The option excluded is last. When the rules chose it, the lot order only puts the others in
		// order for the trace, which changes nothing. When the lot order did, it may have chosen among
		// all of them, or only among some, as each voting method's rules say, so all of them are fixed.
		if (later[0]?.type === 'OptionExcluded' && event.order.at(-1)?.settledBy === 'rules') {
			continue;
		}
		const tied = event.order.map(({ option }) => option);
		if (isOrderIdle(tied, later)) {
			continue;
		}
		const free = event.order.find(
			({ option, settledBy }) => settledBy === 'lotOrder' && !fixed.includes(option),
		);
		if (free !== undefined) {
			return {
				options: tied,
				free: free.option,
				// A count ends by electing an option.
				isLast:
					index === events.length - 2 &&
					event.order.every(({ settledBy }) => settledBy === 'lotOrder'),
			};
		}
	}
	return undefined;
}

// Whether the order a tie puts some options in changes nothing that a chance counts. The count elects
// all of them, or excludes all of them, with nothing else elected, excluded or transferred until it's
// done, and never transfers their ballots, which it would do in that order. They tie on equal votes,
// so a count that does this with them in one order does it in any other.
function isOrderIdle(options: readonly OptionIdentifier[], later: readonly TraceEvent[]): boolean {
	const left = new Set(options);
	for (const event of later) {
		if (event.type === 'BallotsTransferred') {
			if (left.size > 0 || options.includes(event.from)) {
				return false;
			}
		} else if (
			left.size > 0 &&
			(event.type === 'OptionElected' || event.type === 'OptionExcluded') &&
			(event.type !== later[0]?.type || !left.delete(event.option))
		) {
			return false;
		}
	}
	return left.size === 0;
}

// Splits a branch into one for each place that one more option can take among those fixed. The lot
// order it was counted under is in one of them, which keeps its count. That one is last, and so the
// next that's looked at, so that a count that turns on too many options is found without another.
function splitBy(
	option: OptionIdentifier,
	{ fixed, lotOrder, counted }: Required<Branch>,
): Branch[] {
	const others = lotOrder.filter((each) => each !== option && !fixed.includes(each));
	const ownPlace = fixed.filter(
		(each) => lotOrder.indexOf(each) < lotOrder.indexOf(option),
	).length;
	const branches: Branch[] = [];
	for (let place = 0; place <= fixed.length; place += 1) {
		if (place === ownPlace) {
			continue;
		}
		const placed = fixed.toSpliced(place, 0, option);
		branches.push({ fixed: placed, lotOrder: [...placed, ...others] });
	}
	return [...branches, { fixed: fixed.toSpliced(ownPlace, 0, option), lotOrder, counted }];
}

// Adds a branch's lot orders to those that elect each option of a tie that the earliest of them wins,
// with no count for each. The earliest of the tied options whose places are fixed wins when each of
// the others comes after it. Those take their places one at a time, each as likely to take any place
// among the options placed before it as any other. By symmetry, each of them wins as often as the rest.
function addEarliest(
	electing: Electing,
	tied: readonly OptionIdentifier[],
	fixed: readonly OptionIdentifier[],
	lotOrders: bigint,
): void {
	const free = tied.filter((option) => !fixed.includes(option));
	const earliest = fixed.find((option) => tied.includes(option));
	let left = lotOrders;
	if (earliest !== undefined) {
		// The places after it, and every place, for the next option.
		let after = fixed.length - fixed.indexOf(earliest);
		let every = fixed.length + 1;
		let [wins, orders] = [1n, 1n];
		for (const _ of free) {
			wins *= BigInt(after);
			orders *= BigInt(every);
			after += 1;
			every += 1;
		}
		const won = (lotOrders * wins) / orders;
		addElecting(electing, [earliest], won);
		left -= won;
	}
	addElecting(electing, free, left / BigInt(free.length));
}

// How many orders so many options have.
function ordersOf(options: number): bigint {
	let orders = 1n;
	for (let option = 2; option <= options; option += 1) {
		orders *= BigInt(option);
	}
	return orders;
}
