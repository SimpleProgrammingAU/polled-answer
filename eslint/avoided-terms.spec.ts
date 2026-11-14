// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable local/avoided-terms -- This spec's strings quote the words the rule flags. */

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import { avoidedTerms } from './avoided-terms.ts';
import { fixtureConfig, lintInFixture, fixtureRoot as root } from './fixture-repo.ts';

// Words the fixture glossary avoids, and two it doesn't: a term of its own, and a word it never
// names.
const avoided = ['survey', 'vote', 'proof of vote', 'audit trail', 'electorate'];
const notAvoided = ['poll', 'gone'];

// Lints code, or Markdown when `file` ends `.md`, as though it were `file` in the fixture repository.
function messages(
	text: string,
	file = 'src/fixture.js',
	words: readonly string[] = [...avoided, ...notAvoided],
): Linter.LintMessage[] {
	return lintInFixture(text, file, { 'avoided-terms': avoidedTerms(root, words) });
}

function messageIds(text: string): (string | undefined)[] {
	return messages(text).map((message) => message.messageId);
}

describe('avoided terms', () => {
	it.each([
		['a word', '// A survey.'],
		['a plural', '// Surveys.'],
		['another case', '// SURVEY'],
		['a possessive', "// The survey's options."],
		['a hyphenated word', '// A survey-based poll.'],
		['a phrase with a plural first word', '// Proofs of vote.'],
		['a phrase with more than one space', '// An audit  trail.'],
		['a phrase that wraps a line comment', '// An audit\n// trail.'],
		['a phrase that wraps a block comment', '/* An audit\ntrail. */'],
	])('rejects %s', (_description, text) => {
		expect(messageIds(text)).toEqual(['avoided']);
	});

	it.each([
		['a longer word', '// A surveyor.'],
		['a word the list leaves out', '// A pollster.'],
		[
			"a directive's reason, and the line it excuses",
			"// eslint-disable-next-line local/avoided-terms -- Quotes a survey's name.\nconst a = 'A survey.';",
		],
	])('accepts %s', (_description, text) => {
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

	it('names a phrase that wraps a line on one line', () => {
		expect(messages('// An Audit\n//   trail.')).toMatchObject([
			{ message: 'GLOSSARY.md avoids "Audit trail". Use "Trace" instead.' },
		]);
	});

	it.each([
		['code', '// The `survey`s table.', 'src/fixture.js'],
		['Markdown', 'The `survey`s table.', 'docs/page.md'],
	])(
		'accepts a word in a code span with a suffix after it, in %s',
		(_description, text, file) => {
			expect(messages(text, file)).toEqual([]);
		},
	);

	it('reports a phrase over two lines of a blockquote where it is', () => {
		expect(messages('> An audit\n> trail.', 'docs/page.md')).toMatchObject([
			{
				message: 'GLOSSARY.md avoids "audit trail". Use "Trace" instead.',
				line: 1,
				column: 6,
				endLine: 2,
				endColumn: 8,
			},
		]);
	});
});

describe('avoided terms in the glossary', () => {
	const glossary = readFileSync(path.join(root, 'GLOSSARY.md'), 'utf8');

	it("doesn't flag the words it names", () => {
		expect(messages(glossary, 'GLOSSARY.md', avoided)).toEqual([]);
	});

	it('reads a glossary saved with Windows line endings', () => {
		expect(messages(glossary.replaceAll('\n', '\r\n'), 'GLOSSARY.md', avoided)).toEqual([]);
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
			fixtureConfig({ 'avoided-terms': avoidedTerms(root, avoided) }),
			path.join(root, 'src/fixture.js'),
		);
		expect({ fixed, output }).toEqual({ fixed: false, output: text });
	});
});
