// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import published, { MarkdownLanguage } from '@eslint/markdown';
import { Linter } from 'eslint';
import { describe, expect, it, vi } from 'vitest';

import { source } from './fixture-repo.ts';
import { markdown } from './markdown-plugin.ts';

// The rules of @eslint/markdown that throw on a node the parser doesn't place.
const throwing = [
	'no-bare-urls',
	'no-invalid-label-refs',
	'no-missing-label-refs',
	'no-reference-like-urls',
	'no-space-in-emphasis',
];

// Text in which GFM makes a link that the parser doesn't place, nor the text on each side of it,
// and the link's text.
const unplaced: [text: string, link: string][] = [
	['See a/www.example.invalid for more.', 'www.example.invalid'],
	['See [https://example.invalid] here.', 'https://example.invalid'],
	['Visit <www.example.invalid> for details.', 'www.example.invalid'],
	['Hello [World][https://example.invalid]', 'https://example.invalid'],
	['Mail [x@example.invalid] here.', 'x@example.invalid'],
];

function lint(text: string, plugin: typeof published, rules = throwing): Linter.LintMessage[] {
	const linter = new Linter();
	const on = Object.fromEntries(rules.map((rule) => [`markdown/${rule}`, 'error'] as const));
	return linter.verify(
		text,
		[
			{
				files: ['**/*.md'],
				plugins: { markdown: plugin },
				language: 'markdown/gfm',
				rules: on,
			},
		],
		'docs/page.md',
	);
}

// Where each message is, as `line:column`.
function places(text: string): string[] {
	return lint(text, markdown).map(({ line, column }) => `${String(line)}:${String(column)}`);
}

// Each message's text.
function messageTexts(text: string): string[] {
	return lint(text, markdown).map(({ message }) => message);
}

describe('the copy of @eslint/markdown', () => {
	it('fails the parse, naming the link and saying how to rewrite it', () => {
		const found = lint(source('# Title', '', 'See a/www.example.invalid for more.'), markdown);
		// What reported each message: a rule, or the parser, which has no id.
		const reported = found.map(({ ruleId, ...rest }) => ({ by: ruleId ?? 'parser', ...rest }));
		expect(reported).toStrictEqual([
			{
				by: 'parser',
				fatal: true,
				severity: 2,
				message:
					"Parsing error: GFM makes `www.example.invalid` in the text that starts here into a link that `@eslint/markdown` can't place. Five of its rules throw on such a link (eslint/markdown#619). Write each URL or email address as an autolink, such as `<https://…>`, as a link, or in a code span.",
				line: 3,
				column: 1,
			},
		]);
	});

	it.each(unplaced)('names the link in %j', (text, link) => {
		expect(messageTexts(source('# Title', '', text))).toEqual([
			expect.stringContaining(
				`GFM makes \`${link}\` in the text that starts here into a link `,
			),
		]);
	});

	it("reports each paragraph that holds a link the parser doesn't place", () => {
		expect(
			places(source('# Title', '', 'See a/www.one.invalid.', '', 'And b/www.two.invalid.')),
		).toEqual(['3:1', '5:1']);
	});

	it("reports a paragraph that holds two links the parser doesn't place once, naming both", () => {
		const text = source('# Title', '', 'See a/www.one.invalid and b/www.two.invalid.');
		expect(places(text)).toEqual(['3:1']);
		expect(messageTexts(text)).toEqual([
			expect.stringContaining(
				'GFM makes `www.one.invalid` and `www.two.invalid` in the text that starts here into links ',
			),
		]);
	});

	it.each([
		['emphasis', source('# Title', '', 'Some *a/www.example.invalid* text.'), '3:6'],
		['a heading', source('# Title', '', '## See a/www.example.invalid'), '3:1'],
		[
			'a table cell',
			source('# Title', '', '| A | B |', '| - | - |', '| x | a/www.example.invalid |'),
			'5:5',
		],
	])(
		"reports at the start of %s that holds a link the parser doesn't place",
		(_description, text, place) => {
			expect(places(text)).toEqual([place]);
		},
	);

	it('reports two holders that start at the same place once, naming the links in both', () => {
		const text = source('# Title', '', '*a/www.one.invalid* b/www.two.invalid');
		expect(places(text)).toEqual(['3:1']);
		expect(messageTexts(text)).toEqual([
			expect.stringContaining('GFM makes `www.one.invalid` and `www.two.invalid` '),
		]);
	});

	it('reports holders in the order they are written, one inside another included', () => {
		expect(
			places(
				source(
					'# Title',
					'',
					'Text *a/www.one.invalid* b/www.two.invalid',
					'',
					'## c/www.three.invalid',
				),
			),
		).toEqual(['3:1', '3:6', '5:1']);
	});

	it('lints Markdown whose nodes are all placed as the published plugin does', () => {
		const text = source(
			'# Title',
			'',
			'See https://example.com, some ** spaced** emphasis, a [missing] label and [a link][x].',
		);
		const found = lint(text, markdown);
		expect(found.map((message) => message.ruleId)).toEqual([
			'markdown/no-bare-urls',
			'markdown/no-space-in-emphasis',
			'markdown/no-missing-label-refs',
			'markdown/no-missing-label-refs',
		]);
		expect(found).toStrictEqual(lint(text, published));
	});

	it("reports the parser's own failure as it is", () => {
		using parse = vi.spyOn(MarkdownLanguage.prototype, 'parse');
		parse.mockReturnValueOnce({
			ok: false,
			errors: [{ message: 'Failed.', line: 1, column: 2 }],
		});
		const found = lint(source('# Title'), markdown);
		expect(found.map(({ message, line, column }) => ({ message, line, column }))).toStrictEqual(
			[{ message: 'Parsing error: Failed.', line: 1, column: 2 }],
		);
	});

	it('brings itself, not the published plugin, in its configs', () => {
		const blocks = [...markdown.configs.recommended, ...markdown.configs.processor];
		const brought = blocks.flatMap(({ plugins = {} }) => Object.values(plugins));
		expect(brought.map((plugin) => plugin === markdown)).toEqual([true, true]);
	});

	it('fails the parse when its recommended config is extended', () => {
		const linter = new Linter();
		const found = linter.verify(
			source('# Title', '', 'See a/www.example.invalid for more.'),
			[...markdown.configs.recommended, { files: ['**/*.md'], language: 'markdown/gfm' }],
			'docs/page.md',
		);
		expect(found).toMatchObject([{ fatal: true, line: 3, column: 1 }]);
	});
});

// Each rule throws on each of the texts, linted with the plugin as published. When one doesn't, a
// release has fixed that rule for that text. Once none do, remove the workaround, as the header of
// eslint/markdown-plugin.ts says.
describe('the canary: @eslint/markdown as published', () => {
	it.each(throwing)("throws in %s on a node the parser doesn't place", (rule) => {
		for (const [text] of unplaced) {
			expect(() => lint(source(text), published, [rule])).toThrow();
		}
	});
});
