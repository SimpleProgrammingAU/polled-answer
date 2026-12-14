// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Which implementation each counted spec version is cross-checked against.

import { describe, expect, it } from 'vitest';

import type { SpecVersionKey } from '../../golden/lib/golden-tests.ts';
import { specVersions } from '../../src/spec-versions.ts';
import { isPrefVotingKey } from './implementations.ts';

describe('isPrefVotingKey', () => {
	it('cross-checks Australian Senate STV against ConcreteSTV, and every other counted spec version against pref_voting', () => {
		const keys = Object.keys(specVersions) as SpecVersionKey[];
		expect(keys.filter((key) => !isPrefVotingKey(key))).toStrictEqual(['au-stv-senate/1']);
		expect(keys.filter((key) => isPrefVotingKey(key))).toHaveLength(keys.length - 1);
	});
});
