// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

import type { Heading } from 'mdast';
import { describe, expect, it } from 'vitest';

import {
	comparableSection,
	customHeadingId,
	headingsByNode,
	headingsIn,
	headingWords,
	idsWithoutCustomIds,
	parseMarkdown,
	sectionsIn,
	textOf,
	writtenText,
	type Section,
} from './markdown.ts';

// The first heading in some Markdown.
function firstHeading(source: string): Heading {
	const heading = parseMarkdown(source, 'page.md').children.find(
		(node): node is Heading => node.type === 'heading',
	);
	assert.ok(heading, 'The Markdown has no heading.');
	return heading;
}

// The first heading in some Markdown, and its text as written.
function headingText(source: string): string {
	return writtenText(firstHeading(source), source);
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

	it('refuses Markdown that starts with a byte-order mark, which the parser leaves out of its offsets', () => {
		const source = `${String.fromCodePoint(0xfe_ff)}## Unreleased`;
		expect(() => headingText(source)).toThrow('The Markdown starts with a byte-order mark');
	});
});

describe('customHeadingId', () => {
	it.each([
		['an id', '## Condorcet winner criterion {#condorcet-winner}', 'condorcet-winner'],
		['an id with spaces after it', '## Notes {#notes}  ', 'notes'],
		['an id after emphasis', '## *Notes* {#notes}', 'notes'],
		['an id before a closing sequence', '## Notes {#notes} ##', 'notes'],
	])('reads %s', (_, source, id) => {
		expect(customHeadingId(firstHeading(source))).toBe(id);
	});

	it.each([
		['no id', '## Condorcet winner criterion'],
		['an id before the end', '## A {#a} heading'],
		['an id with a space in it', '## Notes {#my notes}'],
		['an empty id', '## Notes {#}'],
		['an id in a code span, which quotes the form', '## Why not `{#id}`'],
		['no text', '##'],
	])('finds nothing in a heading with %s', (_, source) => {
		expect(customHeadingId(firstHeading(source))).toBeUndefined();
	});
});

describe('headingsIn', () => {
	it('gives a heading that gives itself an id the id GitHub gives its text, as GitHub doesn’t honour it', () => {
		const tree = parseMarkdown('## Zwicker (2016) {#zwicker-2016}', 'references.md');
		expect(headingsIn(tree)).toEqual([
			{ depth: 2, text: 'Zwicker (2016) {#zwicker-2016}', id: 'zwicker-2016-zwicker-2016' },
		]);
	});
});

describe('headingWords', () => {
	it.each([
		['its words', '## Notes', 'Notes'],
		['its words without the id it gives itself', '## *Notes* {#mine}', 'Notes'],
		['nothing when it has no words', '## {#only}', ''],
	])('gives %s', (_, source, words) => {
		expect(headingWords(firstHeading(source))).toBe(words);
	});
});

describe('idsWithoutCustomIds', () => {
	it('gives each heading the id of its words without {#…}, counting repeats, and leaves a code span’s alone', () => {
		const tree = parseMarkdown(
			'## Notes\n\n## Notes {#mine}\n\n> ## Notes {#mine}\n\n## Why not `{#id}`',
			'page.md',
		);
		expect(idsWithoutCustomIds(tree).values().toArray()).toEqual([
			'notes',
			'notes-1',
			'notes-2',
			'why-not-id',
		]);
	});
});

describe('headingsByNode', () => {
	it('maps each heading node to its id, as headingsIn lists them, nested ones included', () => {
		const tree = parseMarkdown('## Notes\n\n> ## Notes\n\n## Other {#mine}', 'page.md');
		const byNode = headingsByNode(tree);
		const [first] = tree.children;
		expect(byNode.values().toArray()).toEqual(headingsIn(tree));
		expect(
			byNode
				.values()
				.map(({ id }) => id)
				.toArray(),
		).toEqual(['notes', 'notes-1', 'other-mine']);
		expect(byNode.get(first as Heading)?.id).toBe('notes');
	});
});

// A section's heading's text, how many blocks it holds, and whether it's explanatory.
type Outlined = [heading: string, blocks: number, isExplanatory: boolean];

// What a section holds, in brief.
function outlined({ heading, blocks, isExplanatory }: Section): Outlined {
	return [textOf(heading), blocks.length, isExplanatory];
}

// Each section of a page, in brief.
function outline(page: string): Outlined[] {
	return sectionsIn(parseMarkdown(page, 'page.md')).map((section) => outlined(section));
}

const marker = '_This section is explanatory._';

describe('sectionsIn', () => {
	it('splits a page at each ## heading or deeper, leaving out the title and what precedes a section', () => {
		expect(outline('# Title\n\nBefore.\n\n## One\n\nA.\n\nB.\n\n### Two\n\n## Three')).toEqual([
			['One', 2, false],
			['Two', 0, false],
			['Three', 0, false],
		]);
	});

	it('marks a section explanatory, and every section inside it, until a section at its level', () => {
		expect(
			outline(
				[
					'## About',
					'',
					marker,
					'',
					'### More',
					'',
					'#### Even more',
					'',
					'## Rules',
					'',
					'### Detail',
				].join('\n'),
			),
		).toEqual([
			['About', 1, true],
			['More', 0, true],
			['Even more', 0, true],
			['Rules', 0, false],
			['Detail', 0, false],
		]);
	});

	it('lets a normative section hold an explanatory one', () => {
		expect(
			outline(
				['## Rules', '', 'A rule.', '', '### Why', '', marker, '', '### How'].join('\n'),
			),
		).toEqual([
			['Rules', 1, false],
			['Why', 1, true],
			['How', 0, false],
		]);
	});

	it.each([
		['a later paragraph', ['## About', '', 'First.', '', marker]],
		['other words', ['## About', '', '_This section is informative._']],
		['the marker without emphasis', ['## About', '', 'This section is explanatory.']],
		['more after the marker', ['## About', '', `${marker} Mostly.`]],
		['a list', ['## About', '', `- ${marker}`]],
	])('reads a section whose marker is in %s as normative', (_, lines) => {
		expect(outline(lines.join('\n'))).toEqual([['About', lines.length > 3 ? 2 : 1, false]]);
	});

	it('starts afresh after a # heading, leaving what follows it out of every section', () => {
		expect(
			outline(
				['## About', '', marker, '', '# Appendix', '', 'Text.', '', '### Notes'].join('\n'),
			),
		).toEqual([
			['About', 1, true],
			['Notes', 0, false],
		]);
	});
});

// A page's sections, as data to compare.
function comparable(page: string): unknown[] {
	const sections = sectionsIn(parseMarkdown(page, 'page.md'));
	return sections.map((section) => comparableSection(section));
}

// Whether two pages' sections compare the same.
function isSame(one: string, other: string): boolean {
	return isDeepStrictEqual(comparable(one), comparable(other));
}

describe('comparableSection', () => {
	it.each([
		[
			'a link that leads elsewhere',
			'## A\n\nSee [it](a.md).',
			'## A\n\nSee [it](../a.md "A").',
		],
		[
			'a link definition that leads elsewhere',
			'## A\n\n[it]\n\n[it]: a.md',
			'## A\n\n[it]\n\n[it]: b.md',
		],
		[
			'a link definition that nothing here uses',
			'## A\n\n- One.',
			'## A\n\n- One.\n\n[it]: a.md',
		],
		['an image that leads elsewhere', '## A\n\n![A chart](a.png)', '## A\n\n![A chart](b.png)'],
		['a line wrapped differently', '## A\n\nOne two\nthree.', '## A\n\nOne\ntwo three.'],
		['emphasis written another way', '## A\n\n*One*.', '## A\n\n_One_.'],
		['a link in a heading', '## [A](a.md)', '## [A](b.md)'],
		['a comment before a block', '## A\n\nOne.', '## A\n\n<!-- a -->\n\nOne.'],
		['two comments on a line', '## A\n\nOne.', '## A\n\n<!-- a --> <!-- b -->\n\nOne.'],
		['a comment within a line', '## A\n\nOne two.', '## A\n\nOne <!-- a -->two.'],
		['a comment that ends a line', '## A\n\nOne\ntwo.', '## A\n\nOne <!-- a -->\ntwo.'],
		[
			'a comment that ends an item',
			'## A\n\n- One.\n- Two.',
			'## A\n\n- One. <!-- a -->\n- Two.',
		],
		['comments after a code span', '## A\n\n`one`', '## A\n\n`one` <!-- a --> <!-- b -->'],
	])('ignores %s', (_, one, other) => {
		expect(isSame(one, other)).toBe(true);
	});

	it.each([
		['a word', '## A\n\nOne.', '## A\n\nTwo.'],
		['a link’s text', '## A\n\n[One](a.md).', '## A\n\n[Two](a.md).'],
		['a space that ends a link’s text', '## A\n\n[One ](a.md)two.', '## A\n\n[One](a.md)two.'],
		['a heading', '## A\n\nOne.', '## B\n\nOne.'],
		['a heading’s level', '## A\n\nOne.', '### A\n\nOne.'],
		['a code span', '## A\n\n`one`.', '## A\n\n`two`.'],
		['a code block', '## A\n\n```\none  two\n```', '## A\n\n```\none two\n```'],
		['a table’s cell', '## A\n\n| A |\n| - |\n| 1 |', '## A\n\n| A |\n| - |\n| 2 |'],
		['an added paragraph', '## A\n\nOne.', '## A\n\nOne.\n\nTwo.'],
		['a link whose definition is deleted', '## A\n\n[it]\n\n[it]: a.md', '## A\n\n[it]'],
		['words between comments', '## A\n\nOne.', '## A\n\nOne.\n\n<!-- a --> Two. <!-- b -->'],
		[
			'words between comments in a line',
			'## A\n\nOne.',
			'## A\n\nOne. <!-- a --> Two. <!-- b -->',
		],
	])('sees a change to %s', (_, one, other) => {
		expect(isSame(one, other)).toBe(false);
	});
});
