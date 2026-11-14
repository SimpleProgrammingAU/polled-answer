// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import published from '@eslint/markdown';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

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

// Text in which GFM makes a link that the parser doesn't place, nor the text on each side of it.
const unplaced = [
	'See a/www.example.invalid for more.',
	'See [https://example.invalid] here.',
	'Visit <www.example.invalid> for details.',
	'Hello [World][https://example.invalid]',
	'Mail [x@example.invalid] here.',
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

describe('the copy of @eslint/markdown', () => {
	it('fails the parse, saying how to rewrite the text', () => {
		const found = lint(source('# Title', '', 'See a/www.example.invalid for more.'), markdown);
		// What reported each message: a rule, or the parser, which has no id.
		const reported = found.map(({ ruleId, ...rest }) => ({ by: ruleId ?? 'parser', ...rest }));
		expect(reported).toStrictEqual([
			{
				by: 'parser',
				fatal: true,
				severity: 2,
				message:
					"Parsing error: The text that starts here holds a link GFM makes but `@eslint/markdown` can't place, which five of its rules throw on (eslint/markdown#619). Write the URL or email address as an autolink, such as `<https://…>`, as a link, or in a code span.",
				line: 3,
				column: 1,
			},
		]);
	});

	it('reports each paragraph that holds such a link', () => {
		expect(
			places(
				source(
					'# Title',
					'',
					'See a/www.example.invalid.',
					'',
					'And b/www.example.invalid.',
				),
			),
		).toEqual(['3:1', '5:1']);
	});

	it('reports a paragraph that holds two such links once', () => {
		expect(
			places(source('# Title', '', 'See a/www.example.invalid and b/www.example.invalid.')),
		).toEqual(['3:1']);
	});

	it.each([
		['emphasis', source('# Title', '', 'Some *a/www.example.invalid* text.'), '3:6'],
		['a heading', source('# Title', '', '## See a/www.example.invalid'), '3:1'],
		[
			'a table cell',
			source('# Title', '', '| A | B |', '| - | - |', '| x | a/www.example.invalid |'),
			'5:5',
		],
	])('reports at the start of %s that holds such a link', (_description, text, place) => {
		expect(places(text)).toEqual([place]);
	});

	it('lints Markdown whose nodes are all placed as the published plugin does', () => {
		const text = source(
			'# Title',
			'',
			'See https://example.com, some ** spaced** emphasis, a [missing] label and [a link][x].',
		);
		const messages = lint(text, markdown);
		expect(messages.map((message) => message.ruleId)).toEqual([
			'markdown/no-bare-urls',
			'markdown/no-space-in-emphasis',
			'markdown/no-missing-label-refs',
			'markdown/no-missing-label-refs',
		]);
		expect(messages).toStrictEqual(lint(text, published));
	});

	// The only Markdown known to make the GFM parse itself fail: a nest this deep overflows the stack
	// in GFM's autolink transform.
	it("reports the parser's own failure as it is", () => {
		const messages = lint(`${'>'.repeat(20_000)} a\n`, markdown);
		expect(messages.map((message) => message.message)).toEqual([
			'Parsing error: Maximum call stack size exceeded',
		]);
	});
});

// Each rule throws on each of the texts, linted with the plugin as published. When one doesn't, a
// release has fixed it: once none do, delete eslint/markdown-plugin.ts and this spec, and lint with
// the published plugin again.
describe('the canary: @eslint/markdown as published', () => {
	it.each(throwing)('throws in %s on a node the parser does not place', (rule) => {
		for (const text of unplaced) {
			expect(() => lint(source(text), published, [rule])).toThrow(
				/Custom get(?:Loc|Range)\(\) method must be implemented in the subclass\./v,
			);
		}
	});
});
