// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable local/avoided-terms -- This spec's strings quote the words the rule flags. */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import markdown from '@eslint/markdown';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import { avoidedTerms } from './avoided-terms.ts';

const root = path.join(import.meta.dirname, 'fixtures', 'repository');

// Words the fixture glossary avoids, and two it doesn't: a term of its own, and a word it never
// names.
const avoided = ['survey', 'vote', 'proof of vote', 'audit trail', 'electorate'];
const notAvoided = ['poll', 'gone'];

function source(...lines: string[]): string {
	return `${lines.join('\n')}\n`;
}

function configFor(words: readonly string[]): Linter.Config[] {
	const local = { rules: { 'avoided-terms': avoidedTerms(root, words) } };
	return [
		{
			files: ['**/*.js'],
			plugins: { local },
			rules: { 'local/avoided-terms': 'error' },
		},
		{
			files: ['**/*.md'],
			plugins: { markdown, local },
			language: 'markdown/gfm',
			rules: { 'local/avoided-terms': 'error' },
		},
	];
}

// Lints code, or Markdown when `file` ends `.md`, as though it were `file` in the fixture repository.
function messages(
	text: string,
	file = 'src/fixture.js',
	words: readonly string[] = [...avoided, ...notAvoided],
): Linter.LintMessage[] {
	const linter = new Linter({ cwd: root });
	return linter.verify(text, configFor(words), path.join(root, file));
}

function messageIds(text: string, file?: string): (string | undefined)[] {
	return messages(text, file).map((message) => message.messageId);
}

describe('avoided terms in code', () => {
	it.each([
		['a line comment', '// A survey.'],
		['a block comment', '/* A survey. */'],
		['a doc comment', '/** A survey. */\nexport const a = 1;'],
		['a string', "const a = 'A survey.';"],
		['a template literal', 'const a = `${b} is a survey.`;'],
		['a plural', '// Surveys.'],
		['another case', '// SURVEY'],
		['a possessive', "// The survey's options."],
		['a hyphenated word', '// A survey-based poll.'],
		['a phrase with a plural first word', '// Proofs of vote.'],
		['a phrase with more than one space', '// An audit  trail.'],
		['a phrase that wraps a line comment', '// An audit\n// trail.'],
		['a phrase that wraps a block comment', '/* An audit\ntrail. */'],
	])('rejects a word in %s', (_description, text) => {
		expect(messageIds(text)).toEqual(['avoided']);
	});

	it.each([
		['a code span', '// A `survey`.'],
		[
			'a doc comment fence',
			source('/**', 'A poll.', '@example', '```ts', 'survey();', '```', '*/'),
		],
		['an identifier', 'const survey = 1;'],
		['a longer word', '// A surveyor.'],
		['a phrase a blank line apart', '// An audit\n\n// trail.'],
		['a word the list leaves out', '// A pollster.'],
		[
			"a directive's reason, and the line it excuses",
			"// eslint-disable-next-line local/avoided-terms -- Quotes a survey's name.\nconst a = 'A survey.';",
		],
	])('accepts a word in %s', (_description, text) => {
		expect(messageIds(text)).toEqual([]);
	});

	it("doesn't flag a listed word the glossary doesn't avoid, which lint reports on the glossary", () => {
		expect(messageIds('// Gone.')).toEqual([]);
	});

	it('names the term to use instead', () => {
		expect(messages('// Surveys.')).toMatchObject([
			{ message: 'GLOSSARY.md avoids "Surveys". Use "Poll" instead.' },
		]);
	});

	it('names every term when the glossary avoids the word for more than one', () => {
		expect(messages('// A vote.')).toMatchObject([
			{ message: 'GLOSSARY.md avoids "vote". Use "Poll" or "Ballot" instead.' },
		]);
	});

	it('reads a word with a note in the glossary without its note', () => {
		expect(messages('// An electorate.')).toMatchObject([
			{ message: 'GLOSSARY.md avoids "electorate". Use "District" instead.' },
		]);
	});

	it('reports a word inside a longer one only as part of it', () => {
		expect(
			messages('// A vote, proofs of vote, and a vote.').map((message) => message.column),
		).toEqual([6, 12, 34]);
	});

	it('reports where the word is', () => {
		expect(messages('const a = 1;\n// An audit\n// trail.')).toMatchObject([
			{ line: 2, column: 7, endLine: 3, endColumn: 9 },
		]);
	});

	it('names a phrase that wraps a line on one line', () => {
		expect(messages('// An Audit\n//   trail.')).toMatchObject([
			{ message: 'GLOSSARY.md avoids "Audit trail". Use "Trace" instead.' },
		]);
	});
});

describe('avoided terms in Markdown', () => {
	it.each([
		['a paragraph', 'A survey.'],
		['a heading', '# A survey'],
		['a list item', '- A survey'],
		['a table cell', source('| Kind | Count |', '| ---- | ----- |', '| Survey | 1 |')],
		['a phrase that wraps a line', 'An audit\ntrail.'],
		['link text', '[A survey](results.md)'],
		['alt text', '![A survey](chart.png)'],
		["a reference's alt text", source('![A survey][chart]', '', '[chart]: chart.png')],
		["a link's title", '[Results](results.md "The survey")'],
		["an image's title", '![Chart](chart.png "The survey")'],
		["a definition's title", '[results]: results.md "The survey"'],
	])('rejects a word in %s', (_description, text) => {
		expect(messageIds(text, 'docs/page.md')).toEqual(['avoided']);
	});

	it.each([
		['inline code', 'A `survey`.'],
		['a code block', source('```text', 'A survey.', '```')],
		['a URL', '[Results](survey.md)'],
		['an HTML comment', '<!-- A survey. -->'],
		[
			'a line a directive excuses',
			source(
				'<!-- eslint-disable-next-line local/avoided-terms -- Quotes a name. -->',
				'A survey.',
			),
		],
	])('accepts a word in %s', (_description, text) => {
		expect(messageIds(text, 'docs/page.md')).toEqual([]);
	});

	it('reports where the word is', () => {
		expect(messages('# Title\n\nAn audit\ntrail.', 'docs/page.md')).toMatchObject([
			{ line: 3, column: 4, endLine: 4, endColumn: 6 },
		]);
	});

	it('reports a word in alt text or a title on its node', () => {
		expect(messages('See ![A survey](chart.png).', 'docs/page.md')).toMatchObject([
			{ line: 1, column: 5, endLine: 1, endColumn: 27 },
		]);
	});
});

describe('avoided terms in the glossary', () => {
	const glossary = readFileSync(path.join(root, 'GLOSSARY.md'), 'utf8');

	it("doesn't flag the words it names", () => {
		expect(messages(glossary, 'GLOSSARY.md', avoided)).toEqual([]);
	});

	it("reports each listed word it doesn't avoid", () => {
		expect(messages(glossary, 'GLOSSARY.md')).toMatchObject([
			{
				message: 'eslint.config.js flags "poll", which isn\'t an _Avoid_ term here.',
				line: 1,
				column: 1,
			},
			{ message: 'eslint.config.js flags "gone", which isn\'t an _Avoid_ term here.' },
		]);
	});
});

describe('avoided terms, fixed', () => {
	it('offers no fix, since a word can need its sentence reworded', () => {
		const { meta } = avoidedTerms(root, avoided);
		expect(meta?.fixable).toBeUndefined();
		expect(meta?.hasSuggestions).toBeUndefined();
		const linter = new Linter({ cwd: root });
		const text = '// A survey.\n';
		const { fixed, output } = linter.verifyAndFix(
			text,
			configFor(avoided),
			path.join(root, 'src/fixture.js'),
		);
		expect({ fixed, output }).toEqual({ fixed: false, output: text });
	});
});
