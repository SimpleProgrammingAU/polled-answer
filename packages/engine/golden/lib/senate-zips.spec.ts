// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Each Senate state's and territory's seats, and its formal preferences zip, as the AEC names it.

// The AEC's file names.
// cspell:ignore formalpreferences

import { describe, expect, it } from 'vitest';

import {
	preferencesCsv,
	preferencesZip,
	senateSeats,
	senateStateOf,
	senateStates,
} from './senate-zips.ts';

describe('senateSeats', () => {
	it('gives six seats to each state and two to each territory', () => {
		expect(senateSeats).toStrictEqual({
			NSW: 6,
			VIC: 6,
			QLD: 6,
			WA: 6,
			SA: 6,
			TAS: 6,
			ACT: 2,
			NT: 2,
		});
	});
});

describe('senateStateOf', () => {
	it.each(senateStates)('finds %s from the name of its zip', (state) => {
		expect(senateStateOf(preferencesZip(state))).toBe(state);
	});

	it("finds a state from its zip's name, as the AEC writes it", () => {
		expect(senateStateOf('aec-senate-formalpreferences-31496-NSW.zip')).toBe('NSW');
	});

	it.each([
		'aec-senate-formalpreferences-31496-XYZ.zip',
		'aec-senate-formalpreferences-31496-NSW.csv',
		'aec-senate-formalpreferences-31496-nsw.zip',
		'aec-senate-formalpreferences-31496-toString.zip',
		'SenateDopDownload-31496.zip',
		'folder/aec-senate-formalpreferences-31496-NSW.zip',
	])('refuses %s', (file) => {
		expect(() => senateStateOf(file)).toThrow(RangeError);
	});
});

describe('preferencesCsv', () => {
	it("names the file in a state's zip as the AEC does", () => {
		expect(preferencesCsv('NT')).toBe('aec-senate-formalpreferences-31496-NT.csv');
	});
});
