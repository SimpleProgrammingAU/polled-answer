// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import type { Heading } from 'mdast';
import { describe, expect, it } from 'vitest';

import { customHeadingId, parseMarkdown, writtenText } from './markdown.ts';

// The first heading in some Markdown, and its text as written.
function headingText(source: string): string {
	const heading = parseMarkdown(source, 'page.md').children.find(
		(node): node is Heading => node.type === 'heading',
	);
	assert.ok(heading, 'The Markdown has no heading.');
	return writtenText(heading, source);
}

describe('parseMarkdown', () => {
	it('reads front matter as YAML, and tables as GitHub does', () => {
		const types = parseMarkdown(
			'---\na: 1\n---\n\n| A |\n| - |\n| 1 |',
			'page.md',
		).children.map(({ type }) => type);
		expect(types).toEqual(['yaml', 'table']);
	});
});

describe('writtenText', () => {
	it.each([
		['plain text', '## Ranked', 'Ranked'],
		['a code span', '## `0.1.0`', '`0.1.0`'],
		['a link', '## [0.1.0](https://example.com)', '[0.1.0](https://example.com)'],
		['emphasis inside text', '## Multi-*choice*', 'Multi-*choice*'],
		['a heading underlined with dashes', 'Ranked\n------', 'Ranked'],
		['nothing', '##', ''],
	])('reads %s as written', (_, source, text) => {
		expect(headingText(source)).toBe(text);
	});

	// GFM makes a link of `www.example.invalid` that the parser doesn't place (eslint/markdown#619).
	it.each([
		['ends', '## Ranked a/www.example.invalid', 'start'],
		['ends after emphasis', '## *R* a/www.example.invalid\n\nText.', 'end'],
	])('refuses a heading that a link the parser doesn’t place %s', (_, source, end) => {
		expect(() => headingText(source)).toThrow(
			`The parser didn't place the ${end} of a heading's text.`,
		);
	});
});

describe('customHeadingId', () => {
	it.each([
		['an id', 'Condorcet winner criterion {#condorcet-winner}', 'condorcet-winner'],
		['an id with spaces after it', 'Notes {#notes}  ', 'notes'],
	])('reads %s', (_, text, id) => {
		expect(customHeadingId(text)).toBe(id);
	});

	it.each([
		['no id', 'Condorcet winner criterion'],
		['an id before the end', 'A {#a} heading'],
		['an id with a space in it', 'Notes {#my notes}'],
		['an empty id', 'Notes {#}'],
	])('finds nothing in a heading with %s', (_, text) => {
		expect(customHeadingId(text)).toBeUndefined();
	});
});
