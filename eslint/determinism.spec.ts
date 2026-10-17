// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { determinismRules } from './determinism.ts';

const root = path.resolve(import.meta.dirname, '..');
const fixture = await readFile(
	path.join(import.meta.dirname, 'fixtures', 'nondeterministic.ts'),
	'utf8',
);
const bannedLines = fixture
	.split('\n')
	.flatMap((line, index) => (line.endsWith('// banned') ? [index + 1] : []));

// The repository's own config, with only the determinism rules. Those need no type information, so
// the fixture can be linted at paths no tsconfig includes. The config is imported here rather than
// left for ESLint to load, so the modules it imports are the ones coverage sees.
const eslint = new ESLint({
	cwd: root,
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => determinismRules.has(ruleId),
});

async function flaggedLines(filePath: string): Promise<number[]> {
	const results = await eslint.lintText(fixture, { filePath: path.join(root, filePath) });
	return results.flatMap((result) => result.messages.map((message) => message.line));
}

describe('determinism rules', () => {
	it('mark some lines in the fixture as banned', () => {
		expect(bannedLines.length).toBeGreaterThan(0);
	});

	it.each(['packages/engine/src/fixture.ts', 'packages/verifier/src/fixture.ts'])(
		'reject each banned construct once in %s',
		async (filePath) => {
			expect(await flaggedLines(filePath)).toEqual(bannedLines);
		},
	);

	it('reject spec files in the engine too', async () => {
		expect(await flaggedLines('packages/engine/src/fixture.spec.ts')).toEqual(bannedLines);
	});

	it('leave other packages alone', async () => {
		expect(await flaggedLines('packages/api/src/fixture.ts')).toEqual([]);
	});
});
