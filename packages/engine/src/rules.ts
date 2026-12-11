// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { MultiChoiceBallot, ScoredBallot, SingleChoiceBallot } from './ballots.ts';

/**
A `count` parameter's value: how many of the poll's options, from `min` to `max`. Each is a safe
integer of at least 1, or `'all'`, the poll's number of options (docs/methods/README.md, "The
parameter format").
*/
export interface CountValue {
	/** The fewest. */
	readonly min: number | 'all';
	/** The most. */
	readonly max: number | 'all';
}

/** A `range` parameter's value: every integer from `min` to `max`, two safe integers with `min` less than `max`. */
export interface RangeValue {
	/** The lowest. */
	readonly min: number;
	/** The highest. */
	readonly max: number;
}

/** Plurality's spec version 1 (docs/methods/specs/plurality/1.md). */
export interface PluralityRules {
	/** The voting method's identifier. */
	readonly method: 'plurality';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** None: a single-choice ballot takes no parameters, and Plurality adds none. */
	readonly parameters: Readonly<Record<string, never>>;
}

/** Approval's parameters under its spec version 1, those of a multi-choice ballot. */
export interface ApprovalParameters {
	/** How many options a ballot selects. */
	readonly marked: CountValue;
}

/** Approval's spec version 1 (docs/methods/specs/approval/1.md). */
export interface ApprovalRules {
	/** The voting method's identifier. */
	readonly method: 'approval';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: ApprovalParameters;
}

/** Score's parameters under its spec version 1, those of a scored ballot. */
export interface ScoreParameters {
	/** How many options a ballot scores. */
	readonly marked: CountValue;
	/** The lowest and highest scores. An option a ballot leaves unscored counts as the lowest. */
	readonly scale: RangeValue;
}

/** Score's spec version 1 (docs/methods/specs/score/1.md). */
export interface ScoreRules {
	/** The voting method's identifier. */
	readonly method: 'score';
	/** The spec version the poll is counted under. */
	readonly specVersion: 1;
	/** The poll's parameters. */
	readonly parameters: ScoreParameters;
}

/**
A poll's rules, which its count follows: its voting method, by the identifier its method spec's
folder gives it, its spec version and its parameters, for each spec version the engine counts. They
freeze with the poll's options when it leaves Draft.
*/
export type Rules = PluralityRules | ApprovalRules | ScoreRules;

/** The ballot type each voting method counts, by the voting method's identifier, as its catalogue entry names it. */
export interface BallotTypes {
	/** Plurality counts single-choice ballots. */
	readonly plurality: SingleChoiceBallot;
	/** Approval counts multi-choice ballots. */
	readonly approval: MultiChoiceBallot;
	/** Score counts scored ballots. */
	readonly score: ScoredBallot;
}

/**
The shape of the ballots a poll's voting method counts.
@typeParam R - The poll's rules.
*/
export type BallotOf<R extends Rules> = BallotTypes[R['method']];
