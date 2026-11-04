// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';
import { describe, expect, it } from 'vitest';

import { lintInFixture } from './fixture-repo.ts';

// A rule that reports each file it lints, in the languages given, or in any when none are.
function everywhere(languages?: string[]): Rule.RuleModule {
	return {
		meta: languages === undefined ? {} : { languages },
		create: (context) => {
			const report = (): void => {
				context.report({ loc: context.sourceCode.getLocFromIndex(0), message: 'Linted.' });
			};
			return { Program: report, root: report };
		},
	};
}

// How many times the rule reports a file, of text that's both code and Markdown.
function linted(file: string, rule: Rule.RuleModule): number {
	const messages = lintInFixture('a;\n', file, { everywhere: rule });
	return messages.filter((message) => message.message === 'Linted.').length;
}

describe('lintInFixture', () => {
	it.each([
		['code', 'src/fixture.js'],
		['Markdown', 'docs/page.md'],
	])('lints %s with a rule that names no languages', (_description, file) => {
		expect(linted(file, everywhere())).toBe(1);
	});

	it.each([
		['lints code with a rule for code', 'src/fixture.js', ['js/js'], 1],
		["doesn't lint Markdown with a rule for code", 'docs/page.md', ['js/js'], 0],
		[
			"doesn't lint code with a rule for Markdown",
			'src/fixture.js',
			['markdown/commonmark', 'markdown/gfm'],
			0,
		],
		[
			'lints Markdown with a rule for Markdown',
			'docs/page.md',
			['markdown/commonmark', 'markdown/gfm'],
			1,
		],
	])('%s', (_description, file, languages, count) => {
		expect(linted(file, everywhere(languages))).toBe(count);
	});
});
