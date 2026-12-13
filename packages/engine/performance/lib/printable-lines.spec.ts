// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Making a line posted to the measurement page's server safe to print in its terminal.

import { describe, expect, it } from 'vitest';

import { longestLine, printableLine } from './printable-lines.ts';

describe('printableLine', () => {
	it('keeps an ordinary line as it is', () => {
		const line =
			'Firefox/160.0 | schulze/1 | 100000 ballots, 30 options | slowest 3.58 s | é ✓';
		expect(printableLine(line)).toBe(line);
	});

	it.each([
		['an escape sequence', '\u{1B}[2J clear', ' [2J clear'],
		['a line break', 'one\r\ntwo', 'one  two'],
		['a C1 control character', 'a\u{9B}b', 'a b'],
		['a bidirectional override', 'a\u{202E}b', 'a b'],
		['a line separator', 'a\u{2028}b', 'a b'],
		['a paragraph separator', 'a\u{2029}b', 'a b'],
		['a tab', 'a\tb', 'a b'],
	])('replaces %s with a space', (_kind, text, printed) => {
		expect(printableLine(text)).toBe(printed);
	});

	it('cuts a line at its longest', () => {
		expect(printableLine('x'.repeat(longestLine + 10))).toBe('x'.repeat(longestLine));
	});
});
