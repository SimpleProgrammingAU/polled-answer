// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { apiSpecRules } from './api-specs.ts';

const root = path.resolve(import.meta.dirname, '..');

// The repository's own config, with only the rules apiSpecs sets. Those need no type information,
// so code can be linted at paths no tsconfig includes. The config is imported here rather than left
// for ESLint to load, so the modules it imports are the ones coverage sees.
const eslint = new ESLint({
	cwd: root,
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => apiSpecRules.has(ruleId),
});

const spec = 'packages/api/src/fixture.spec.ts';

async function flagged(code: string, filePath = spec): Promise<ESLint.LintResult['messages']> {
	const results = await eslint.lintText(`${code}\n`, { filePath: path.join(root, filePath) });
	return results.flatMap((result) => result.messages);
}

async function ruleIds(code: string, filePath = spec): Promise<(string | null)[]> {
	const messages = await flagged(code, filePath);
	return messages.map((message) => message.ruleId);
}

const named = "import { buildApp } from './app.ts';";
const dynamic = "const methods = await import('./methods.ts');";

describe('api-specs', () => {
	it.each([
		['a named import', named],
		['a renamed import', "import { buildApp as build } from './app.ts';"],
		['a namespace import', "import * as app from './app.ts';"],
		['a type-only import', "import type { buildApp } from './app.ts';"],
		['a re-export', "export { buildApp } from './app.ts';"],
		['an import under .js', "import { buildApp } from './app.js';"],
	])('rejects %s of buildApp in a spec', async (_kind, code) => {
		expect(await ruleIds(code)).toEqual(['no-restricted-imports']);
	});

	it('rejects buildApp in a spec below src', async () => {
		expect(
			await ruleIds(
				"import { buildApp } from '../app.ts';",
				'packages/api/src/polls/fixture.spec.ts',
			),
		).toEqual(['no-restricted-imports']);
	});

	it('points to testApp()', async () => {
		const [message] = await flagged(named);
		expect(message?.message).toContain(
			"A route's spec injects through testApp(), from test-app.ts",
		);
	});

	it('rejects a dynamic import in a spec', async () => {
		expect(await ruleIds(dynamic)).toEqual(['no-restricted-syntax']);
	});

	it.each([
		['testApp', "import { testApp } from './test-app.ts';"],
		["app.ts's other exports", "import type { AppOptions } from './app.ts';"],
	])('accepts %s in a spec', async (_kind, code) => {
		expect(await ruleIds(code)).toEqual([]);
	});

	it.each([
		['app.spec.ts', 'packages/api/src/app.spec.ts', `${named}\n${dynamic}`],
		['a module', 'packages/api/src/test-app.ts', `${named}\n${dynamic}`],
		[
			'a script',
			'packages/api/scripts/gen-openapi.ts',
			"import { buildApp } from '../src/app.ts';",
		],
		["another package's spec", 'packages/engine/src/fixture.spec.ts', `${named}\n${dynamic}`],
	])('leaves %s alone', async (_kind, filePath, code) => {
		expect(await ruleIds(code, filePath)).toEqual([]);
	});
});
