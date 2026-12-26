// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { OptionIdentifier } from '@polledanswer/schemas/trace/1';

import type {
	MultiChoiceBallot,
	RankedBallot,
	ScoredBallot,
	SingleChoiceBallot,
} from './ballots.ts';

/**
A `count` parameter's value: how many of the poll's options, from `min` to `max`. Each is a safe
integer of at least 1, or `'all'`, the poll's number of options (docs/methods/README.md, "The
parameter format").
@since 0.1.0
*/
export interface CountValue {
	/** The fewest. */
	readonly min: number | 'all';
	/** The most. */
	readonly max: number | 'all';
}

/**
A `range` parameter's value: every integer from `min` to `max`, two safe integers with `min` less than `max`.
@since 0.1.0
*/
export interface RangeValue {
	/** The lowest. */
	readonly min: number;
	/** The highest. */
	readonly max: number;
}

/**
Plurality's spec version 1 (docs/methods/specs/plurality/1.md).
@since 0.1.0
*/
export interface PluralityRules {
	/** The voting method's identifier. */
	readonly method: 'plurality';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** None: a single-choice ballot takes no parameters, and Plurality adds none. */
	readonly parameters: Readonly<Record<string, never>>;
}

/**
Approval's parameters under its spec version 1, those of a multi-choice ballot.
@since 0.1.0
*/
export interface ApprovalParameters {
	/** How many options a ballot selects. */
	readonly marked: CountValue;
}

/**
Approval's spec version 1 (docs/methods/specs/approval/1.md).
@since 0.1.0
*/
export interface ApprovalRules {
	/** The voting method's identifier. */
	readonly method: 'approval';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: ApprovalParameters;
}

/**
Score's parameters under its spec version 1, those of a scored ballot.
@since 0.1.0
*/
export interface ScoreParameters {
	/** How many options a ballot scores. */
	readonly marked: CountValue;
	/** The lowest and highest scores. An option a ballot leaves unscored counts as the lowest. */
	readonly scale: RangeValue;
}

/**
Score's spec version 1 (docs/methods/specs/score/1.md).
@since 0.1.0
*/
export interface ScoreRules {
	/** The voting method's identifier. */
	readonly method: 'score';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: ScoreParameters;
}

/**
Instant-runoff's parameters under its spec version 1, those of a ranked ballot that it doesn't fix:
it fixes `equalRankings` at `false`, so that no ballot ranks two options equally.
@since 0.1.0
*/
export interface InstantRunoffParameters {
	/** How many options a ballot ranks. */
	readonly marked: CountValue;
}

/**
Instant-runoff's spec version 1 (docs/methods/specs/instant-runoff/1.md).
@since 0.1.0
*/
export interface InstantRunoffRules {
	/** The voting method's identifier. */
	readonly method: 'instant-runoff';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: InstantRunoffParameters;
}

/**
The Borda count's parameters under its spec version 1, those of a ranked ballot, neither of which it fixes.
@since 0.1.0
*/
export interface BordaParameters {
	/** How many options a ballot ranks. */
	readonly marked: CountValue;
	/** Whether a ballot may rank options equally, in a group. */
	readonly equalRankings: boolean;
}

/**
The Borda count's spec version 1 (docs/methods/specs/borda/1.md).
@since 0.1.0
*/
export interface BordaRules {
	/** The voting method's identifier. */
	readonly method: 'borda';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: BordaParameters;
}

/**
Schulze's parameters under its spec version 1, those of a ranked ballot, neither of which it fixes.
@since 0.1.0
*/
export interface SchulzeParameters {
	/** How many options a ballot ranks. */
	readonly marked: CountValue;
	/** Whether a ballot may rank options equally, in a group. */
	readonly equalRankings: boolean;
}

/**
Schulze's spec version 1 (docs/methods/specs/schulze/1.md).
@since 0.1.0
*/
export interface SchulzeRules {
	/** The voting method's identifier. */
	readonly method: 'schulze';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: SchulzeParameters;
}

/**
Ranked Pairs' parameters under its spec version 1, those of a ranked ballot, neither of which it fixes.
@since 0.1.0
*/
export interface RankedPairsParameters {
	/** How many options a ballot ranks. */
	readonly marked: CountValue;
	/** Whether a ballot may rank options equally, in a group. */
	readonly equalRankings: boolean;
}

/**
Ranked Pairs' spec version 1 (docs/methods/specs/ranked-pairs/1.md).
@since 0.1.0
*/
export interface RankedPairsRules {
	/** The voting method's identifier. */
	readonly method: 'ranked-pairs';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: RankedPairsParameters;
}

/**
Copeland's parameters under its spec version 1, those of a ranked ballot, neither of which it fixes.
@since 0.1.0
*/
export interface CopelandParameters {
	/** How many options a ballot ranks. */
	readonly marked: CountValue;
	/** Whether a ballot may rank options equally, in a group. */
	readonly equalRankings: boolean;
}

/**
Copeland's spec version 1 (docs/methods/specs/copeland/1.md).
@since 0.1.0
*/
export interface CopelandRules {
	/** The voting method's identifier. */
	readonly method: 'copeland';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: CopelandParameters;
}

/**
Australian Senate STV's parameters under its spec version 1: those of a ranked ballot that it
doesn't fix, since it fixes `equalRankings` at `false`, so that no ballot ranks two options equally,
and the one it adds, `seats`.
@since 0.1.0
*/
export interface AustralianSenateStvParameters {
	/** How many options a ballot ranks. */
	readonly marked: CountValue;
	/** How many seats the poll fills: a safe integer of at least 1. A poll with no more options than seats elects every option. */
	readonly seats: number;
}

/**
Australian Senate STV's spec version 1 (docs/methods/specs/au-stv-senate/1.md).
@since 0.1.0
*/
export interface AustralianSenateStvRules {
	/** The voting method's identifier. */
	readonly method: 'au-stv-senate';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: AustralianSenateStvParameters;
}

/**
A poll's rules, which its count follows: its voting method, by the identifier its method spec's
folder gives it, its spec version and its parameters, for each spec version the engine counts. They
freeze with the poll's options when it leaves Draft.
@since 0.1.0
*/
export type Rules =
	| PluralityRules
	| ApprovalRules
	| ScoreRules
	| InstantRunoffRules
	| BordaRules
	| SchulzeRules
	| RankedPairsRules
	| CopelandRules
	| AustralianSenateStvRules;

/**
The ballot type each voting method counts, by the voting method's identifier, as its catalogue entry names it.
@since 0.1.0
*/
export interface BallotTypes {
	/** Plurality counts single-choice ballots. */
	readonly plurality: SingleChoiceBallot;
	/** Approval counts multi-choice ballots. */
	readonly approval: MultiChoiceBallot;
	/** Score counts scored ballots. */
	readonly score: ScoredBallot;
	/** Instant-runoff counts ranked ballots. */
	readonly 'instant-runoff': RankedBallot;
	/** The Borda count counts ranked ballots. */
	readonly borda: RankedBallot;
	/** Schulze counts ranked ballots. */
	readonly schulze: RankedBallot;
	/** Ranked Pairs counts ranked ballots. */
	readonly 'ranked-pairs': RankedBallot;
	/** Copeland counts ranked ballots. */
	readonly copeland: RankedBallot;
	/** Australian Senate STV counts ranked ballots. */
	readonly 'au-stv-senate': RankedBallot;
}

/**
The shape of the ballots a poll's voting method counts.
@typeParam R - The poll's rules.
@since 0.1.0
*/
export type BallotOf<R extends Rules> = BallotTypes[R['method']];

/**
What a count takes, as the tie-break framework's "What the engine receives" says
(docs/methods/tie-breaks/1.md): a poll's rules and options, its ballots, and its lot order.
@typeParam R - The poll's rules, which say what its ballots are.
@since 0.1.0
*/
export interface CountInput<R extends Rules = Rules> {
	/** The poll's rules: its voting method, spec version and parameters. */
	readonly rules: R;
	/**
	The poll's options, each once, in the poll's own order. The trace lists totals in this order,
	except that a JavaScript object, and so the trace's JSON, lists an identifier that's an array
	index, such as `1`, before the rest.
	*/
	readonly options: readonly OptionIdentifier[];
	/** The poll's ballots, each valid under its rules, in any order. */
	readonly ballots: readonly BallotOf<R>[];
	/** Every one of the poll's options, once each, in the lot order drawn from its seed, which breaks the ties its rules leave. */
	readonly lotOrder: readonly OptionIdentifier[];
}

/**
What a check of one ballot takes: a poll's rules and options, and the ballot.
@since 0.1.0
*/
export interface BallotInput {
	/** The poll's rules: its voting method, spec version and parameters. */
	readonly rules: Rules;
	/** The poll's options, each once. */
	readonly options: readonly OptionIdentifier[];
	/** The ballot, which may be any value parsed from JSON, whatever its shape. */
	readonly ballot: unknown;
}
