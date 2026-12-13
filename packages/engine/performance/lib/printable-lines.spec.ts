// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Whether a line posted to the measurement page's server came from the page, and making it safe to print in the server's terminal.

import { describe, expect, it } from 'vitest';

import { isFromPage, longestLine, printableLine } from './printable-lines.ts';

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

describe('isFromPage', () => {
	it.each([
		['the page on this machine', 'http://localhost:4173', 'localhost:4173'],
		['the page on a phone', 'http://192.168.50.14:4173', '192.168.50.14:4173'],
		['a post with no Origin, which no browser page sends', undefined, 'localhost:4173'],
	])('takes a line from %s', (_from, origin, host) => {
		expect(isFromPage(origin, host)).toBe(true);
	});

	it.each([
		['another site', 'https://example.com', 'localhost:4173'],
		['another port on this machine', 'http://localhost:5173', 'localhost:4173'],
		['a sandboxed page, whose Origin is null', 'null', 'localhost:4173'],
		['a request with no Host', 'http://localhost:4173', undefined],
	])('refuses a line from %s', (_from, origin, host) => {
		expect(isFromPage(origin, host)).toBe(false);
	});
});
