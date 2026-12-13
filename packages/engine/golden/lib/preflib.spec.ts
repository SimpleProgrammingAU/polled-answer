// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading PrefLib's format, as Burlington's and Glasgow's files write it.

import { describe, expect, it } from 'vitest';

import { preflibBallots, readPreflib } from './preflib.ts';

const header = [
	'# FILE NAME: 00005-00000002.toi',
	'# NUMBER ALTERNATIVES: 3',
	'# ALTERNATIVE NAME 1: Bob Kiss',
	'# ALTERNATIVE NAME 2: Andy Montroll',
	'# ALTERNATIVE NAME 3: Write-In',
];

describe('readPreflib', () => {
	it('reads the alternatives, and each ranking with its groups', () => {
		expect(
			readPreflib([...header, '840: 2', '355: 1,2', '1: {1,3},2', ''].join('\r\n')),
		).toStrictEqual({
			alternatives: ['Bob Kiss', 'Andy Montroll', 'Write-In'],
			lines: [
				{ count: 840, ranking: ['Andy Montroll'] },
				{ count: 355, ranking: ['Bob Kiss', 'Andy Montroll'] },
				{ count: 1, ranking: [['Bob Kiss', 'Write-In'], 'Andy Montroll'] },
			],
		});
	});

	it("refuses a ranking of an alternative the file doesn't name", () => {
		expect(() => readPreflib([...header, '2: 4'].join('\n'))).toThrow(
			"A ranking names alternative 4, which the file doesn't name.",
		);
	});

	it('refuses a line that is neither a comment nor a ranking', () => {
		expect(() => readPreflib([...header, 'ballots follow'].join('\n'))).toThrow(
			'A PrefLib line is neither a comment nor a ranking: ballots follow',
		);
	});
});

describe('preflibBallots', () => {
	it("gives each line's ranking once for each ballot it stands for, in the file's order", () => {
		const file = readPreflib([...header, '2: 2', '1: {1,3},2'].join('\n'));
		expect(preflibBallots(file)).toStrictEqual([
			['Andy Montroll'],
			['Andy Montroll'],
			[['Bob Kiss', 'Write-In'], 'Andy Montroll'],
		]);
	});
});
