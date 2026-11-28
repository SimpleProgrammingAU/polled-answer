// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { ESLint, type Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';

const root = path.resolve(import.meta.dirname, '..');
const filePath = path.join(root, 'docs', 'fixture.md');

// The repository's own config, imported for the same reason as in determinism.spec.ts. Markdown
// needs no type information, so nothing is overridden.
const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: config });

function source(...lines: string[]): string {
	return `${lines.join('\n')}\n`;
}

async function messagesOf(text: string): Promise<Linter.LintMessage[]> {
	const results = await eslint.lintText(text, { filePath });
	return results.flatMap((result) => result.messages);
}

async function ruleIds(text: string): Promise<(string | null)[]> {
	const messages = await messagesOf(text);
	return messages.map((message) => message.ruleId);
}

async function rulesFor(file: string): Promise<string[]> {
	const { rules = {} } = (await eslint.calculateConfigForFile(
		path.join(root, file),
	)) as Linter.Config;
	return Object.keys(rules);
}

describe('Markdown lint', () => {
	it('accepts a doc shaped like an ADR', async () => {
		expect(
			await ruleIds(
				source(
					'---',
					'status: accepted',
					'---',
					'',
					'# Title',
					'',
					'See [the decision](#decision).',
					'',
					'## Decision',
					'',
					'| Option | Chosen |',
					'| ------ | ------ |',
					'| A      | Yes    |',
				),
			),
		).toEqual([]);
	});

	it('accepts the same heading under different parents', async () => {
		expect(
			await ruleIds(
				source('# Title', '', '## One', '', '### Notes', '', '## Two', '', '### Notes'),
			),
		).toEqual([]);
	});

	it.each([
		[
			'a link to a missing heading',
			source('# Title', '', 'See [below](#missing).'),
			'local/markdown-links',
		],
		[
			// Without the front matter option, its last line underlines it as a heading.
			'a link to front matter, which is not a heading',
			source(
				'---',
				'status: accepted',
				'---',
				'',
				'# Title',
				'',
				'See [the status](#status-accepted).',
			),
			'local/markdown-links',
		],
		[
			'a link fragment in the wrong case',
			source('# Title', '', 'See [below](#Poll-model).', '', '## Poll model'),
			'local/markdown-links',
		],
		[
			'a heading that gives itself an id, which GitHub doesn’t honour',
			source('# Title', '', '## Poll model {#poll-model}'),
			'local/markdown-links',
		],
		[
			'a code fence without a language',
			source('# Title', '', '```', 'code', '```'),
			'markdown/fenced-code-language',
		],
		[
			'a skipped heading level',
			source('# Title', '', '### Detail'),
			'markdown/heading-increment',
		],
		['a second H1', source('# Title', '', '# Another'), 'markdown/no-multiple-h1'],
		['a bare URL', source('# Title', '', 'See https://example.com.'), 'markdown/no-bare-urls'],
		['raw HTML', source('# Title', '', '<div>Text</div>'), 'markdown/no-html'],
		[
			'a table row with too few cells',
			source('# Title', '', '| A | B |', '| - | - |', '| 1 |'),
			'markdown/table-column-count',
		],
		[
			'the same heading twice under one parent',
			source('# Title', '', '## Notes', '', '## Notes'),
			'markdown/no-duplicate-headings',
		],
	])('rejects %s', async (_description, text, ruleId) => {
		expect(await ruleIds(text)).toEqual([ruleId]);
	});

	it('rejects a link to the id a heading gives itself, as GitHub does, as well as the heading', async () => {
		const text = source('# Title', '', '## Poll model {#model}', '', 'See [above](#model).');
		expect(await ruleIds(text)).toEqual(['local/markdown-links', 'local/markdown-links']);
	});

	// GFM makes a link in each that the parser doesn't place, and five of @eslint/markdown's rules
	// throw on such a link, so the parse fails instead (eslint/markdown-plugin.ts).
	it.each([
		'See a/www.example.invalid for more.',
		'See [https://example.invalid] here.',
		'Visit <www.example.invalid> for details.',
		'Hello [World][https://example.invalid]',
		'Mail [x@example.invalid] here.',
	])('fails the parse of %j at its paragraph, citing the issue', async (text) => {
		const messages = await messagesOf(source('# Title', '', text));
		expect(messages).toMatchObject([{ fatal: true, line: 3, column: 1 }]);
		// The parser reports it, so it has no rule's id.
		expect(messages[0]?.ruleId).toBeNull();
		expect(messages[0]?.message).toContain('eslint/markdown#619');
	});

	it("fails the parse of a link the parser doesn't place after front matter, at its paragraph", async () => {
		const messages = await messagesOf(
			source(
				'---',
				'status: accepted',
				'---',
				'',
				'# Title',
				'',
				'See a/www.example.invalid for more.',
			),
		);
		expect(messages).toMatchObject([{ fatal: true, line: 7, column: 1 }]);
	});
});

describe('lint scoping', () => {
	it('applies only Markdown rules, and the link, citation and glossary rules, to Markdown', async () => {
		const rules = await rulesFor('docs/fixture.md');
		expect(rules).toContain('markdown/no-html');
		expect(rules.filter((rule) => !rule.startsWith('markdown/'))).toEqual([
			'local/markdown-links',
			'local/citations',
			'local/avoided-terms',
		]);
	});

	it.each([
		'eslint/determinism.ts',
		'scripts/fixture.js',
		'scripts/fixture.mjs',
		'scripts/fixture.cjs',
		'scripts/fixture.mts',
		'packages/engine/src/fixture.cts',
	])('applies the code rules, and no Markdown rules, to %s', async (file) => {
		const rules = await rulesFor(file);
		expect(rules).toEqual(
			expect.arrayContaining([
				'no-dupe-keys',
				'@typescript-eslint/no-floating-promises',
				'unicorn/no-null',
				'local/license-header',
				'local/citations',
				'local/avoided-terms',
			]),
		);
		expect(rules.filter((rule) => rule.startsWith('markdown/'))).toEqual([]);
	});
});
