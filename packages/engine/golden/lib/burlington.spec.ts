// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Burlington's groups, resolved as the official count treated them: the six grouped rankings in its
// file, as the golden dataset's table gives them (docs/methods/datasets.md, "Burlington mayoral
// election, 2009"), and the cases its file doesn't reach.

import { describe, expect, it } from 'vitest';

import { burlingtonBallot, burlingtonContinuing, burlingtonPoll } from './burlington.ts';

const continuing = [
	new Set(['Bob Kiss', 'Andy Montroll', 'James Simpson', 'Dan Smith', 'Kurt Wright', 'Write-In']),
	new Set(['Kurt Wright', 'Bob Kiss', 'Andy Montroll']),
	new Set(['Kurt Wright', 'Bob Kiss']),
];

describe('burlingtonBallot', () => {
	it.each([
		[
			[
				['Bob Kiss', 'Write-In'],
				'Kurt Wright',
				'Andy Montroll',
				'Dan Smith',
				'James Simpson',
			],
			undefined,
		],
		[
			[
				['Kurt Wright', 'Write-In'],
				'Dan Smith',
				'Andy Montroll',
				'James Simpson',
				'Bob Kiss',
			],
			undefined,
		],
		[[['Kurt Wright', 'Write-In'], 'Andy Montroll', 'Bob Kiss', 'Dan Smith'], undefined],
		[[['Kurt Wright', 'Write-In'], 'Andy Montroll'], undefined],
		[
			['Andy Montroll', 'Dan Smith', ['James Simpson', 'Kurt Wright'], 'Bob Kiss'],
			['Andy Montroll', 'Dan Smith', 'Kurt Wright', 'Bob Kiss'],
		],
		[
			['Kurt Wright', 'Dan Smith', ['Bob Kiss', 'Andy Montroll']],
			['Kurt Wright', 'Dan Smith'],
		],
	])('converts %j as the table does', (ranking, ballot) => {
		expect(burlingtonBallot(ranking, continuing)).toStrictEqual(ballot);
	});

	it('ends a ballot before a group none of whose candidates is continuing when the count reaches it', () => {
		expect(
			burlingtonBallot(['Dan Smith', ['James Simpson', 'Write-In'], 'Bob Kiss'], continuing),
		).toStrictEqual(['Dan Smith']);
	});

	it('keeps a ranking with no group as it is', () => {
		expect(burlingtonBallot(['Bob Kiss', 'Kurt Wright'], continuing)).toStrictEqual([
			'Bob Kiss',
			'Kurt Wright',
		]);
	});
});

describe('burlingtonPoll', () => {
	it('converts each ranking by the rounds of the official count, counting each ballot that ends before an option as informal', () => {
		const text = [
			'# ALTERNATIVE NAME 1: Bob Kiss',
			'# ALTERNATIVE NAME 2: Andy Montroll',
			'# ALTERNATIVE NAME 3: Write-In',
			'# ALTERNATIVE NAME 4: Kurt Wright',
			'2: 1,2',
			'3: {4,3},2',
			'1: 2,{1,3}',
		].join('\n');
		const poll = burlingtonPoll(text);
		expect(poll.options).toStrictEqual([
			'Bob Kiss',
			'Andy Montroll',
			'Write-In',
			'Kurt Wright',
		]);
		expect(poll.file.lines.length).toBe(3);
		expect(poll.ballots).toStrictEqual([
			['Bob Kiss', 'Andy Montroll'],
			['Bob Kiss', 'Andy Montroll'],
			['Andy Montroll', 'Bob Kiss'],
		]);
		expect(poll.informal).toBe(3);
	});

	it('takes the options continuing in each round from the Expected result', () => {
		expect(burlingtonContinuing.map((options) => options.size)).toStrictEqual([6, 3, 2]);
	});
});
