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

async function ruleIds(text: string): Promise<(string | null)[]> {
	const results = await eslint.lintText(text, { filePath });
	return results.flatMap((result) => result.messages.map((message) => message.ruleId));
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
			'markdown/no-missing-link-fragments',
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
			'markdown/no-missing-link-fragments',
		],
		[
			'a link fragment in the wrong case',
			source('# Title', '', 'See [below](#Poll-model).', '', '## Poll model'),
			'markdown/no-missing-link-fragments',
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

	it('applies only Markdown rules to Markdown', async () => {
		const { rules = {} } = (await eslint.calculateConfigForFile(filePath)) as Linter.Config;
		expect(Object.keys(rules)).toContain('markdown/no-html');
		expect(Object.keys(rules).filter((rule) => !rule.startsWith('markdown/'))).toEqual([]);
	});
});
