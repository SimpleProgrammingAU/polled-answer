// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Alaska's conversion's five rules (docs/methods/datasets.md, "Alaska special general election,
// 2022"), on the cases its file holds.

import { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { alaskaBallot, alaskaPoll } from './alaska.ts';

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

// Lines as a file's reading gives them, one at a time.
function linesOf(lines: readonly string[]): AsyncIterable<string> {
	return Readable.from(lines);
}

describe('alaskaPoll', () => {
	it('converts each row by its rank columns, wherever the header puts them, and counts those that are informal', async () => {
		const lines = [
			'ballotID,rank2,rank1,rank3,rank4',
			`1,"${palin}","${peltola}",skipped,skipped`,
			'2,skipped,overvote,skipped,skipped',
			`3,skipped,"${begich}",skipped,"${palin}"`,
		];
		await expect(alaskaPoll(linesOf(lines))).resolves.toStrictEqual({
			rows: 3,
			informal: 1,
			ballots: [[peltola, palin], [begich]],
		});
	});

	it('refuses a row too short to hold every rank column', async () => {
		const lines = [
			'ballotID,rank1,rank2,rank3,rank4',
			`1,"${peltola}",skipped,skipped,skipped`,
			'2,skipped',
		];
		await expect(alaskaPoll(linesOf(lines))).rejects.toThrow(
			"Row 2 of Alaska's file has every rank column.",
		);
	});

	it('refuses a header without every rank column', async () => {
		await expect(alaskaPoll(linesOf(['ballotID,rank1,rank2,rank3']))).rejects.toThrow(
			"Alaska's file has the columns rank1, rank2, rank3, rank4.",
		);
	});
});
