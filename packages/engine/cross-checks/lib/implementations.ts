// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Which independent implementation each spec version the engine counts is cross-checked against (docs/methods/cross-checks.md, "Spec versions"): ConcreteSTV for Australian Senate STV, and pref_voting for every other.

import type { SpecVersionKey } from '../../golden/lib/golden-tests.ts';

/** The spec versions cross-checked against ConcreteSTV. */
export const concreteStvKeys = ['au-stv-senate/1'] as const;

/** A spec version cross-checked against ConcreteSTV. */
export type ConcreteStvKey = (typeof concreteStvKeys)[number];

/**
A spec version cross-checked against pref_voting: every other one the engine counts, so that a spec
version it starts counting doesn't type-check until it's cross-checked against one or the other.
*/
export type PrefVotingKey = Exclude<SpecVersionKey, ConcreteStvKey>;

/**
Says whether a spec version the engine counts is cross-checked against pref_voting.
@param key - The spec version.
@returns Whether it is, rather than against ConcreteSTV.
*/
export function isPrefVotingKey(key: SpecVersionKey): key is PrefVotingKey {
	return !(concreteStvKeys as readonly SpecVersionKey[]).includes(key);
}
