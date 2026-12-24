// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { determinismRules } from './determinism.ts';
import { lintingOnly } from './linting-only.ts';

const root = path.resolve(import.meta.dirname, '..');
const fixture = await readFile(
	path.join(import.meta.dirname, 'fixtures', 'nondeterministic.ts'),
	'utf8',
);
const bannedLines = fixture
	.split(/\r?\n/v)
	.flatMap((line, index) => (line.endsWith('// banned') ? [index + 1] : []));

// Only the determinism rules, which need no type information, so the fixture can be linted at paths
// no tsconfig includes.
const eslint = new ESLint(lintingOnly(({ ruleId }) => determinismRules.has(ruleId)));

async function flaggedLines(filePath: string): Promise<number[]> {
	const results = await eslint.lintText(fixture, { filePath: path.join(root, filePath) });
	return results.flatMap((result) => result.messages.map((message) => message.line));
}

describe('determinism rules', () => {
	it('mark some lines in the fixture as banned', () => {
		expect(bannedLines.length).toBeGreaterThan(0);
	});

	it.each([
		'packages/engine/src/fixture.ts',
		'packages/schemas/src/fixture.ts',
		'packages/verifier/src/fixture.ts',
	])('reject each banned construct once in %s', async (filePath) => {
		expect(await flaggedLines(filePath)).toEqual(bannedLines);
	});

	it('reject spec files in the engine too', async () => {
		expect(await flaggedLines('packages/engine/src/fixture.spec.ts')).toEqual(bannedLines);
	});

	it("reject what the engine's tests share too", async () => {
		expect(await flaggedLines('packages/engine/testing/fixture.ts')).toEqual(bannedLines);
	});

	it("leave the engine's golden tests alone", async () => {
		expect(await flaggedLines('packages/engine/golden/lib/fixture.ts')).toEqual([]);
		expect(await flaggedLines('packages/engine/golden/fixture.spec.ts')).toEqual([]);
	});

	it('leave the script and the page that time the engine alone', async () => {
		expect(await flaggedLines('packages/engine/performance/senate.ts')).toEqual([]);
		expect(await flaggedLines('packages/engine/performance/browser/fixture.ts')).toEqual([]);
	});

	it('reject the random polls those count, and their specs', async () => {
		expect(await flaggedLines('packages/engine/performance/lib/fixture.ts')).toEqual(
			bannedLines,
		);
		expect(await flaggedLines('packages/engine/performance/lib/fixture.spec.ts')).toEqual(
			bannedLines,
		);
	});

	it('leave other packages alone', async () => {
		expect(await flaggedLines('packages/api/src/fixture.ts')).toEqual([]);
	});
});
