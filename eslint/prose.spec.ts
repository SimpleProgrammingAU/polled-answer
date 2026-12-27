// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Linter, Rule } from 'eslint';
import { describe, expect, it } from 'vitest';

import { lintInFixture, source } from './fixture-repo.ts';
import { proseLanguages, readProse } from './prose.ts';

// Finds each `pin cushion` in some text, with any whitespace or backticks between its words.
function pinCushionsIn(text: string): { index: number; length: number; phrase: string }[] {
	return text
		.matchAll(/\bpin[\s`]+cushion\b/giv)
		.map(({ 0: phrase, index }) => ({ index, length: phrase.length, phrase }))
		.toArray();
}

// A rule that reports where each `pin cushion` is, unless it's written in capitals.
function pinCushion({ skipsDirectives }: { readonly skipsDirectives: boolean }): Rule.RuleModule {
	return {
		meta: {
			languages: [...proseLanguages],
			schema: [],
			messages: { found: 'Found in {{place}}.' },
		},
		create: (context) => {
			return readProse(context, {
				find: pinCushionsIn,
				problemWith: ({ phrase }, place) => {
					return phrase === phrase.toUpperCase()
						? undefined
						: { messageId: 'found', data: { place } };
				},
				skipsDirectives,
			});
		},
	};
}

// Lints code, or a Svelte file or Markdown when `file` ends `.svelte` or `.md`, with the rule.
function messages(
	text: string,
	file = 'src/fixture.js',
	rule = pinCushion({ skipsDirectives: false }),
): Linter.LintMessage[] {
	return lintInFixture(text, file, { 'pin-cushion': rule });
}

function found(text: string, file?: string): string[] {
	return messages(text, file).map((message) => message.message);
}

describe('prose in code', () => {
	it.each([
		['a line comment', '// A pin cushion.'],
		['a block comment', '/* A pin cushion. */'],
		['a doc comment', '/** A pin cushion. */\nexport const a = 1;'],
		['a single-quoted string', "const a = 'A pin cushion.';"],
		['a double-quoted string', 'const a = "A pin cushion.";'],
		['a template literal', 'const a = `A pin cushion.`;'],
		['a template literal, after an expression', 'const a = `${b} is a pin cushion`;'],
		['a template literal, before an expression', 'const a = `A pin cushion, ${b}`;'],
		['a run of line comments', '// A pin\n// cushion.'],
		['an indented run of line comments', '// A pin\n\t// cushion.'],
		['a block comment over two lines', '/* A pin\ncushion. */'],
		[
			"a directive's reason",
			'// eslint-disable-next-line local/pin-cushion -- A pin cushion.\n// A pin cushion.',
		],
	])('reads %s', (_description, text) => {
		expect(found(text)).toEqual(['Found in code.']);
	});

	it.each([
		['code outside comments and strings', 'pin\ncushion;'],
		['line comments a blank line apart', '// A pin\n\n// cushion.'],
		['line comments with code between them', '// A pin\nconst a = 1; // cushion.'],
		['a block comment and a line comment', '/* A pin */\n// cushion.'],
		[
			'a directive and the comment after it',
			'// eslint-disable-next-line local/pin-cushion -- A pin\n// cushion, and a pin cushion.',
		],
	])("doesn't join or read %s", (_description, text) => {
		expect(found(text)).toEqual([]);
	});

	it("skips a directive's reason when the rule asks", () => {
		const text =
			'// eslint-disable-next-line local/pin-cushion -- A pin cushion.\n// A pin cushion.';
		expect(messages(text, 'src/fixture.js', pinCushion({ skipsDirectives: true }))).toEqual([]);
	});

	it.each([
		['a comment', '// A `pin cushion`.'],
		['a double-backtick span', '// ``A `pin` cushion``.'],
		['a string', "const a = 'A `pin cushion`.';"],
		['a template literal, with escaped backticks', 'const a = `${b} is a \\`pin cushion\\`.`;'],
		[
			"a doc comment's fence",
			source(
				'/**',
				'A poll.',
				'@example',
				'```ts',
				'// A pin cushion.',
				'```',
				'*/',
				'export const a = 1;',
			),
		],
	])("doesn't read a code span in %s", (_description, text) => {
		expect(found(text)).toEqual([]);
	});

	it('reads a match only partly in a code span', () => {
		expect(found('// A `pin` cushion.')).toEqual(['Found in code.']);
	});

	it("reports nothing for a match the rule doesn't call a problem", () => {
		expect(found('// A PIN CUSHION.')).toEqual([]);
	});

	it('reports where the match is', () => {
		expect(messages("const a = 1;\nconst b = 'A pin cushion';")).toMatchObject([
			{ line: 2, column: 14, endLine: 2, endColumn: 25 },
		]);
	});

	it('reports where the match is in a run of line comments', () => {
		expect(messages('const a = 1;\n// A pin\n\t//   cushion.')).toMatchObject([
			{ line: 2, column: 6, endLine: 3, endColumn: 14 },
		]);
	});
});

describe('prose in a Svelte file', () => {
	const file = 'src/fixture.svelte';

	it.each([
		['text', '<p>A pin cushion.</p>'],
		['text over two lines', '<p>\n\tA pin\n\tcushion.\n</p>'],
		['text beside an expression', '<p>{a}, a pin cushion</p>'],
		["an attribute's text", '<p title="A pin cushion, {a}">Text.</p>'],
		['an HTML comment', '<!-- A pin cushion. -->'],
		[
			"an HTML comment that's a component's description",
			'<!--\n@component\nA pin cushion.\n-->',
		],
		[
			"a string in the component's script",
			"<script>\n\tconst a = 'A pin cushion.';\n</script>",
		],
		["a comment in the component's script", '<script>\n\t// A pin cushion.\n</script>'],
		['a string in an expression', "<p>{a ? 'A pin cushion.' : b}</p>"],
		['a template literal in an expression', '<p>{`A pin cushion, ${a}`}</p>'],
	])('reads %s', (_description, text) => {
		expect(found(text, file)).toEqual(['Found in code.']);
	});

	it.each([
		['text that an element divides', '<p>A pin <b>cushion</b>.</p>'],
		['text that an expression divides', '<p>A pin {a} cushion.</p>'],
		['text and the attribute before it', '<p title="pin">cushion</p>'],
		['a code span in an HTML comment', '<!-- A `pin cushion`. -->'],
	])("doesn't join or read %s", (_description, text) => {
		expect(found(text, file)).toEqual([]);
	});

	it("skips a directive's reason when the rule asks", () => {
		const text =
			'<!-- eslint-disable-next-line local/other -- A pin cushion. -->\n<p>Text.</p>';
		expect(found(text, file)).toEqual(['Found in code.']);
		expect(messages(text, file, pinCushion({ skipsDirectives: true }))).toEqual([]);
	});

	it('reports where the match is', () => {
		expect(messages('<h1>Title</h1>\n<p>\n\tA pin\n\tcushion.\n</p>', file)).toMatchObject([
			{ line: 3, column: 4, endLine: 4, endColumn: 9 },
		]);
	});
});

describe('prose in Markdown', () => {
	it.each([
		['a paragraph', 'A pin cushion.'],
		['a heading', '# A pin cushion'],
		['a list item', '- A pin cushion'],
		['a table cell', source('| Kind | Count |', '| ---- | ----- |', '| Pin cushion | 1 |')],
		['a paragraph over two lines', 'A pin\ncushion.'],
		['a blockquote over two lines', '> A pin\n> cushion.'],
		['a nested blockquote over two lines', '> > A pin\n> > cushion.'],
		["a blockquote's lazy line", '> A pin\ncushion.'],
		['a list item in a blockquote', '> - A pin\n>   cushion.'],
		['a blockquote in a list item', '- > A pin\n  > cushion.'],
		['a blockquote with CRLF line breaks', '> A pin\r\n> cushion.'],
		['a blockquote with CR line breaks', '> A pin\r> cushion.'],
		['emphasis', '_A pin cushion_'],
		['a phrase partly emphasised', 'A pin _cushion_.'],
		['a phrase partly strong', 'A **pin** cushion.'],
		['a phrase partly struck through', 'A ~~pin~~ cushion.'],
		['a phrase partly emphasised, with a code span', 'A _`pin`_ cushion.'],
		['text after a link', '[Pins](pins.md) and a pin cushion.'],
		['text after an escape', String.raw`\* A pin cushion.`],
		['text after a character reference', '&amp; a pin cushion.'],
		[
			"text beside a `www.` autolink after punctuation, which the parser doesn't place",
			'A pin cushion, see a/www.example.invalid.',
		],
	])('reads %s as text', (_description, text) => {
		expect(found(text, 'docs/page.md')).toEqual(['Found in text.']);
	});

	it.each([
		["a link's text", '[A pin cushion](pins.md)'],
		["a link's emphasised text", '[_A pin cushion_](pins.md)'],
		["a link's partly emphasised text", '[A pin _cushion_](pins.md)'],
		["a reference's text", source('[A pin cushion][pins]', '', '[pins]: pins.md')],
		["a collapsed reference's text", source('[pin cushion][]', '', '[pin cushion]: pins.md')],
		[
			"an autolink's text, where a reference is as written",
			'<https://a.invalid/&amp;pin`cushion>',
		],
	])('reads %s as a link', (_description, text) => {
		expect(found(text, 'docs/page.md')).toEqual(['Found in link.']);
	});

	it.each([
		["an image's alt text", '![A pin cushion](pins.png)'],
		["an image reference's alt text", source('![A pin cushion][pins]', '', '[pins]: pins.png')],
		["a linked image's alt text", '[![A pin cushion](pins.png)](pins.md)'],
		['alt text after brackets', '![[A] pin cushion](pins.png)'],
		['alt text after an escaped bracket', String.raw`![A \] pin cushion](pins.png)`],
		['alt text after a code span with a bracket', '![A `]` pin cushion](pins.png)'],
		['alt text over two lines of a blockquote', '> ![A pin\n> cushion](pins.png)'],
		['alt text over two lines of a nested blockquote', '> > ![A pin\n> > cushion](pins.png)'],
		["a link's title", '[Pins](pins.md "A pin cushion")'],
		["an image's title", '![Pins](pins.png "A pin cushion")'],
		["a definition's title", '[pins]: pins.md "A pin cushion"'],
	])('reads %s as an attribute', (_description, text) => {
		expect(found(text, 'docs/page.md')).toEqual(['Found in attribute.']);
	});

	it.each([
		['inline code', 'A `pin cushion`.'],
		['inline code over two lines of a blockquote', '> A `pin\n> cushion`.'],
		['a code span in alt text', '![A `pin cushion`](pins.png)'],
		['a code block', source('```text', 'A pin cushion.', '```')],
		['a URL', '[Pins](<pin cushion.md>)'],
		['an HTML comment', '<!-- A pin cushion. -->'],
		[
			'a line a directive excuses',
			source(
				'<!-- eslint-disable-next-line local/pin-cushion -- Quotes a name. -->',
				'A pin cushion.',
			),
		],
	])("doesn't read %s", (_description, text) => {
		expect(found(text, 'docs/page.md')).toEqual([]);
	});

	it.each([
		['text', 'A `pin` cushion.', 'Found in text.'],
		["a link's text", '[A `pin` cushion](pins.md)', 'Found in link.'],
		['text after a link', '[Pins](pins.md) and a pin `cushion`.', 'Found in text.'],
	])('reads a match only partly in a code span in %s', (_description, text, expected) => {
		expect(found(text, 'docs/page.md')).toEqual([expected]);
	});

	it('reads text after an escaped backtick as text', () => {
		expect(found('A \\`pin cushion, and a `code` span.', 'docs/page.md')).toEqual([
			'Found in text.',
		]);
	});

	it("doesn't read a code span after an escaped backtick", () => {
		expect(found('A \\` and a `pin cushion`.', 'docs/page.md')).toEqual([]);
	});

	it.each([
		['a link', 'A pin [cushion](pins.md).'],
		['emphasised text and a link', '_A pin_ [cushion](pins.md).'],
		['an autolink', 'A pin cushion@example.invalid.'],
		['an image', 'A pin ![x](pins.png) cushion.'],
		['inline HTML', 'A pin <b>cushion</b>.'],
		['a hard line break', 'A pin  \ncushion.'],
		['a hard line break after a backslash', 'A pin\\\ncushion.'],
		['a footnote reference', source('A pin[^1] cushion.', '', '[^1]: A note.')],
		["a code span's backtick", 'A pin `cush`ion.'],
		[
			"a `>` that starts alt text's later line, outside a blockquote",
			'![A pin\n    > cushion](x.png)',
		],
	])("doesn't join text across %s", (_description, text) => {
		expect(found(text, 'docs/page.md')).toEqual([]);
	});

	it('reports where the match is', () => {
		expect(messages('# Title\n\nA pin\ncushion.', 'docs/page.md')).toMatchObject([
			{ line: 3, column: 3, endLine: 4, endColumn: 8 },
		]);
	});

	it('reports where a match that ends in a code span is', () => {
		expect(messages('# Title\n\nA pin `cushion`.', 'docs/page.md')).toMatchObject([
			{ line: 3, column: 3, endLine: 3, endColumn: 15 },
		]);
	});

	it.each([
		['across emphasis', 'A pin _cushion_.', [1, 3, 1, 15]],
		['over two lines of a blockquote', '> A pin\n> cushion.', [1, 5, 2, 10]],
		["on a blockquote's lazy line", '> > A pin\n> cushion.', [1, 7, 2, 10]],
		['after a `>` of its own', 'A > pin cushion.', [1, 5, 1, 16]],
		['after an escape', String.raw`\* A pin cushion.`, [1, 6, 1, 17]],
		['after a character reference', '&amp; a pin cushion.', [1, 9, 1, 20]],
		[
			'after many character references',
			`${'&amp; '.repeat(20_000)}a pin cushion.`,
			[1, 120_003, 1, 120_014],
		],
		[
			"after what looks like a character reference but isn't one",
			'&foo; a pin cushion.',
			[1, 9, 1, 20],
		],
		['that starts with a character reference', '&#112;in cushion.', [1, 1, 1, 17]],
		[
			'that ends in a code span over two lines of a blockquote',
			'> A pin `\n> cushion`.',
			[1, 5, 2, 10],
		],
		[
			'that ends in a code span whose line breaks at each end are stripped',
			'A pin `\ncushion\n`.',
			[1, 3, 2, 8],
		],
		[
			'that ends in a code span with a tab a list item takes part of',
			'- A pin `\n\tcushion`',
			[1, 5, 2, 9],
		],
		[
			'that ends in a code span with an escaped pipe, in a table cell',
			source('| a |', '| - |', '| A pin `cushion \\| x` |'),
			[3, 5, 3, 17],
		],
		[
			'that ends in a code span with an escaped pipe, outside a table',
			'A pin `cushion \\| x`.',
			[1, 3, 1, 15],
		],
		[
			'in an autolink, after a reference',
			'<https://a.invalid/&amp;pin`cushion>',
			[1, 25, 1, 36],
		],
	])('reports where a match %s is', (_description, text, [line, column, endLine, endColumn]) => {
		expect(messages(text, 'docs/page.md')).toMatchObject([
			{ line, column, endLine, endColumn },
		]);
	});

	it.each([
		['after an escaped `>` that starts a line', '> A\n> \\> pin cushion.', [1, 3, 2, 18]],
		['after a NUL, which the parser replaces', 'A\u{0} pin cushion.', [1, 1, 1, 16]],
		[
			"beside a `www.` autolink after punctuation, which the parser doesn't place",
			'# Title\n\nA pin cushion, see a/www.example.invalid.',
			[3, 1, 3, 42],
		],
	])(
		"reports a match on its node when the node's text can't be read from the source, %s",
		(_description, text, [line, column, endLine, endColumn]) => {
			expect(messages(text, 'docs/page.md')).toMatchObject([
				{ line, column, endLine, endColumn },
			]);
		},
	);

	it('reports where the match is in alt text', () => {
		expect(messages('See ![A pin cushion](pins.png).', 'docs/page.md')).toMatchObject([
			{ line: 1, column: 9, endLine: 1, endColumn: 20 },
		]);
	});

	it('reports where the match is in alt text over two lines of a blockquote', () => {
		expect(messages('> ![A pin\n> cushion](pins.png)', 'docs/page.md')).toMatchObject([
			{ line: 1, column: 7, endLine: 2, endColumn: 10 },
		]);
	});

	it('reports a match in a title on its node', () => {
		expect(messages('See [Pins](pins.md "A pin cushion").', 'docs/page.md')).toMatchObject([
			{ line: 1, column: 5, endLine: 1, endColumn: 36 },
		]);
	});
});

describe('empty matches', () => {
	// A rule that reports an empty match before each `cushion`, and one where each stretch ends.
	const empty: Rule.RuleModule = {
		meta: { languages: [...proseLanguages], schema: [], messages: { found: 'Found.' } },
		create: (context) => {
			return readProse(context, {
				find: (text) => {
					return text
						.matchAll(/(?=cushion)|$/gv)
						.map(({ index }) => ({ index, length: 0 }))
						.toArray();
				},
				problemWith: () => ({ messageId: 'found' }),
			});
		},
	};

	it.each([
		['code', '// A pin cushion', 'src/fixture.js', [10, 17]],
		['Markdown', 'A pin cushion', 'docs/page.md', [7, 14]],
	])('reports each where it is, in %s', (_description, text, file, columns) => {
		const reported = lintInFixture(text, file, { empty });
		expect(reported).toMatchObject(columns.map((column) => ({ column, endColumn: column })));
	});
});
