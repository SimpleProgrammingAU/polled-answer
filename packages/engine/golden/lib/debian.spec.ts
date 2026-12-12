// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading Debian's tally sheet, with its equal ranks and unmarked options (docs/methods/datasets.md,
// "Debian Project Leader election, 2006").

import { describe, expect, it } from 'vitest';

import { readDebianTally } from './debian.ts';

const header = [
	' Tally Sheet for the votes cast.',
	'     Option 1--------->: Jeroen van Wolffelaar',
	'   /  Option 2-------->: Ari Pollak',
	'   |/  Option 3------->: Steve McIntyre',
	'   ||/  Option 4------>: None of the Above   ',
	'   |||/',
];

describe('readDebianTally', () => {
	it('reads each ballot in order of rank, with equal ranks as a group and `-` unmarked', () => {
		const sheet = [
			...header,
			'V: 2-1a 		1d7ba886',
			'V: 3-31 		5983810b',
			'V: ---1 		21acf319',
			'',
		].join('\n');
		expect(readDebianTally(sheet)).toStrictEqual({
			options: ['Jeroen van Wolffelaar', 'Ari Pollak', 'Steve McIntyre', 'None of the Above'],
			ballots: [
				['Steve McIntyre', 'Jeroen van Wolffelaar', 'None of the Above'],
				['None of the Above', ['Jeroen van Wolffelaar', 'Steve McIntyre']],
				['None of the Above'],
			],
		});
	});

	it("refuses a ballot whose marks aren't one for each option", () => {
		expect(() => readDebianTally([...header, 'V: 123 		1d7ba886'].join('\n'))).toThrow(
			'A ballot has 3 marks, for 4 options: V: 123 		1d7ba886',
		);
	});

	it('refuses a ballot that marks no option', () => {
		expect(() => readDebianTally([...header, 'V: ---- 		1d7ba886'].join('\n'))).toThrow(
			'A ballot marks no option, so it would be informal: V: ---- 		1d7ba886',
		);
	});
});
