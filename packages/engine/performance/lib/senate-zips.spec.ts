// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading a Senate state's or territory's formal preferences zip from its name, as the AEC names it.

// The AEC's file names.
// cspell:ignore formalpreferences

import { describe, expect, it } from 'vitest';

import { senateZip } from './senate-zips.ts';

describe('senateZip', () => {
	it.each([
		['NSW', 6],
		['VIC', 6],
		['QLD', 6],
		['WA', 6],
		['SA', 6],
		['TAS', 6],
		['ACT', 2],
		['NT', 2],
	])('reads %s, which fills %i seats', (state, seats) => {
		expect(senateZip(`aec-senate-formalpreferences-31496-${state}.zip`)).toStrictEqual({
			state,
			seats,
			csv: `aec-senate-formalpreferences-31496-${state}.csv`,
		});
	});

	it.each([
		'aec-senate-formalpreferences-31496-XYZ.zip',
		'aec-senate-formalpreferences-31496-NSW.csv',
		'aec-senate-formalpreferences-31496-nsw.zip',
		'SenateDopDownload-31496.zip',
		'folder/aec-senate-formalpreferences-31496-NSW.zip',
	])('refuses %s', (file) => {
		expect(() => senateZip(file)).toThrow(RangeError);
	});
});
