// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Alaska's conversion's five rules (docs/methods/datasets.md, "Alaska special general election,
// 2022"), on the cases its file holds.

import { describe, expect, it } from 'vitest';

import { alaskaBallot } from './alaska.ts';

const begich = 'Begich, Nick';
const palin = 'Palin, Sarah';
const peltola = 'Peltola, Mary S.';

describe('alaskaBallot', () => {
	it.each([
		[
			'ranks each name not read yet',
			[peltola, begich, 'skipped', 'skipped'],
			[peltola, begich],
		],
		[
			'passes over one skipped ranking',
			[peltola, 'skipped', palin, 'skipped'],
			[peltola, palin],
		],
		[
			'ends at two skipped rankings in a row',
			[peltola, 'skipped', 'skipped', palin],
			[peltola],
		],
		[
			'treats a name already read as a skipped ranking',
			[peltola, peltola, palin, begich],
			[peltola, palin, begich],
		],
		['ends at a repeat and a skip in a row', [peltola, peltola, 'skipped', palin], [peltola]],
		['ends at an overvote', [peltola, 'overvote', palin, begich], [peltola]],
		[
			'passes over a write-in, which ends a run of skips',
			[peltola, 'skipped', 'Write-in', 'skipped'],
			[peltola],
		],
		['ranks past a write-in and a skip', ['Write-in', 'skipped', palin, 'skipped'], [palin]],
		[
			'treats a second write-in as a name already read',
			['Write-in', 'Write-in', 'skipped', palin],
			undefined,
		],
		[
			'finds a ballot that marks nothing informal',
			['skipped', 'skipped', 'skipped', 'skipped'],
			undefined,
		],
		[
			'finds a ballot that overvotes first informal',
			['overvote', peltola, 'skipped', 'skipped'],
			undefined,
		],
	])('%s', (_rule, ranks, ballot) => {
		expect(alaskaBallot(ranks)).toStrictEqual(ballot);
	});
});
