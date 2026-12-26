// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The types of trace schema v1, `https://polledanswer.com/schemas/trace/1`, whose JSON Schema is `trace/1.json` in this package. The schema is the source: its descriptions say what each field holds, and when a count writes each event. The package's tests check these types against it (ADR 0015).

/**
A whole number that a count works out from the ballots, as a decimal string: no leading zeros and
no `+`, a `-` before a negative number, and `0` for zero (ADR 0014).
@since 0.1.0
*/
export type IntegerString = string;

/**
A fraction, as one string: its numerator and denominator in lowest terms, each an
{@link IntegerString}, joined by `/`, as in `3/8`, `1/1` and `0/1` (ADR 0014).
@since 0.1.0
*/
export type FractionString = string;

/**
The identifier a poll gives one of its options: a string that isn't empty.
@since 0.1.0
*/
export type OptionIdentifier = string;

/**
A value for each option, by its identifier. An identifier can be any string that isn't empty, such
as `__proto__`, so build one with `Object.fromEntries` or from a `Map`, never by assigning to a key,
which for `__proto__` sets the object's prototype instead.
@typeParam Value - What each option has, such as its total.
@since 0.1.0
*/
export type ByOption<Value> = Readonly<Record<OptionIdentifier, Value>>;

/**
A trace: the step-by-step account of how a count reached its result.
@since 0.1.0
*/
export interface Trace {
	/** The `$id` of the trace's schema, which names its format and its version. */
	readonly schema: 'https://polledanswer.com/schemas/trace/1';
	/** The count's events, in the order it takes its steps. The last is its only `ResultDeclared`. */
	readonly events: readonly TraceEvent[];
}

/**
One step of a count, named by its `type`.
@since 0.1.0
*/
export type TraceEvent =
	| RoundStarted
	| QuotaComputed
	| TotalsComputed
	| HeadToHeadCountsComputed
	| StrengthsComputed
	| DefeatKept
	| DefeatSetAside
	| BallotsTransferred
	| OptionElected
	| OptionExcluded
	| TieBroken
	| ResultDeclared;

/**
A round starts, in a count that goes in rounds, such as instant-runoff or Australian Senate STV.
@since 0.1.0
*/
export interface RoundStarted {
	/** The event's name. */
	readonly type: 'RoundStarted';
	/** The round's number, from 1. */
	readonly round: number;
}

/**
The quota, the number of votes that elects an option in an STV count with a quota.
@since 0.1.0
*/
export interface QuotaComputed {
	/** The event's name. */
	readonly type: 'QuotaComputed';
	/** The number of votes that elects an option. */
	readonly quota: IntegerString;
}

/**
Each option's total, once in a count without rounds, or at the end of each round.
@since 0.1.0
*/
export interface TotalsComputed {
	/** The event's name. */
	readonly type: 'TotalsComputed';
	/** Each option's total, or its votes under Australian Senate STV. */
	readonly totals: ByOption<IntegerString>;
	/** Under instant-runoff: how many ballots are exhausted by the end of the round. */
	readonly exhaustedBallots?: IntegerString;
	/** Under Australian Senate STV: the exhausted votes by the end of the round. */
	readonly exhaustedVotes?: IntegerString;
	/** Under Australian Senate STV: the votes lost to rounding in all the rounds so far. */
	readonly votesLostToRounding?: IntegerString;
}

/**
Each option's head-to-head count over each other option.
@since 0.1.0
*/
export interface HeadToHeadCountsComputed {
	/** The event's name. */
	readonly type: 'HeadToHeadCountsComputed';
	/** How many ballots rank the first option above the second, for every ordered pair. */
	readonly headToHeadCounts: ByOption<ByOption<IntegerString>>;
}

/**
Under Schulze, each option's strength over each other option.
@since 0.1.0
*/
export interface StrengthsComputed {
	/** The event's name. */
	readonly type: 'StrengthsComputed';
	/** The first option's strength over the second, or `null` when it has no path of defeats to it. */
	readonly strengths: ByOption<ByOption<Strength | null>>;
}

/**
One option's strength over another under Schulze: its strongest path's weakest defeat.
@since 0.1.0
*/
export interface Strength {
	/** The weakest defeat's winner's head-to-head count over its loser. */
	readonly winnerCount: IntegerString;
	/** The weakest defeat's loser's head-to-head count over its winner. */
	readonly loserCount: IntegerString;
}

/**
A defeat that Ranked Pairs takes, to keep it or set it aside.
@since 0.1.0
*/
export interface Defeat {
	/** The option that wins the defeat. */
	readonly winner: OptionIdentifier;
	/** The option that the defeat beats. */
	readonly loser: OptionIdentifier;
	/** The winner's head-to-head count over the loser, less the loser's over the winner. */
	readonly margin: IntegerString;
}

/**
Under Ranked Pairs, a defeat that the count keeps.
@since 0.1.0
*/
export interface DefeatKept extends Defeat {
	/** The event's name. */
	readonly type: 'DefeatKept';
}

/**
Under Ranked Pairs, a defeat that the count sets aside, because it would close a cycle.
@since 0.1.0
*/
export interface DefeatSetAside extends Defeat {
	/** The event's name. */
	readonly type: 'DefeatSetAside';
}

/**
A transfer: ballots that move to the continuing options they rank next, or are exhausted.
@since 0.1.0
*/
export interface BallotsTransferred {
	/** The event's name. */
	readonly type: 'BallotsTransferred';
	/** The elected or excluded option whose ballots are transferred. */
	readonly from: OptionIdentifier;
	/** Under Australian Senate STV: the transfer value the ballots are transferred at. */
	readonly transferValue?: FractionString;
	/** How many of the ballots each continuing option receives, `0` included. */
	readonly received: ByOption<IntegerString>;
	/** How many of the ballots rank no continuing option, and so are exhausted. */
	readonly exhausted: IntegerString;
}

/**
An option elected to a seat, once for each seat it fills.
@since 0.1.0
*/
export interface OptionElected {
	/** The event's name. */
	readonly type: 'OptionElected';
	/** The option elected. */
	readonly option: OptionIdentifier;
}

/**
An option excluded from the count, or eliminated, as instant-runoff's spec version says.
@since 0.1.0
*/
export interface OptionExcluded {
	/** The event's name. */
	readonly type: 'OptionExcluded';
	/** The option excluded. */
	readonly option: OptionIdentifier;
}

/**
A tie broken at a tie-break point, with enough for a verifier to repeat the tie-break.
@since 0.1.0
*/
export interface TieBroken {
	/** The event's name. */
	readonly type: 'TieBroken';
	/** The tie-break point's identifier, as its spec version declares it. */
	readonly tieBreakPoint: string;
	/** Under instant-runoff and Australian Senate STV: the round whose totals are tied. */
	readonly round?: number;
	/** Under Ranked Pairs' tie-break point for equally strong defeats: the defeats' margin. */
	readonly margin?: IntegerString;
	/** How many of the tied options the count was choosing, from 1 to all of them. */
	readonly choosing: number;
	/** The tied options, best first, each with what settled its place. */
	readonly order: readonly TieBreakPlace[];
}

/**
One place in the order a tie-break put the tied options in.
@since 0.1.0
*/
export interface TieBreakPlace {
	/** The option in this place. */
	readonly option: OptionIdentifier;
	/** Whether the spec version's rules or the poll's lot order settled the place. */
	readonly settledBy: 'rules' | 'lotOrder';
}

/**
The count's result, which is the trace's last event.
@since 0.1.0
*/
export interface ResultDeclared {
	/** The event's name. */
	readonly type: 'ResultDeclared';
	/** What the count gives: the options it elects, and the engine version that counted it. */
	readonly result: Result;
}

/**
What a count gives: the options it elects to its seats, and the engine version that counted it.
@since 0.1.0
*/
export interface Result {
	/** The version of the tally engine that counted the result, as semver writes it, such as `1.2.0`. */
	readonly engineVersion: string;
	/** The options elected, one for each seat filled, in the order the spec version gives them. */
	readonly elected: readonly OptionIdentifier[];
}
