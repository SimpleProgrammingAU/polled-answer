// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { inlineExports } from './inline-exports.ts';

const config: Linter.Config[] = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser },
		plugins: { local: { rules: { 'inline-exports': inlineExports } } },
		rules: { 'local/inline-exports': 'error' },
	},
];

const linter = new Linter();

function messageIds(code: string): (string | undefined)[] {
	return linter.verify(`${code}\n`, config, 'fixture.ts').map((message) => message.messageId);
}

describe('inline-exports', () => {
	it.each([
		['an export list', 'const double = 2;\nexport { double };'],
		['a renamed export', 'const double = 2;\nexport { double as twice };'],
		['a type export list', 'type Doubled = number;\nexport type { Doubled };'],
		['an empty export list', 'export {};'],
		['an imported name', "import { double } from './double.ts';\nexport { double };"],
	])('rejects %s', (_kind, code) => {
		expect(messageIds(code)).toEqual(['list']);
	});

	it('rejects a default export of a name', () => {
		expect(messageIds('const double = 2;\nexport default double;')).toEqual(['defaultName']);
	});

	it.each([
		['a constant', 'export const double = 2;'],
		['a function', 'export function double(): number { return 2; }'],
		['a type', 'export type Doubled = number;'],
		['a default function', 'export default function double(): number { return 2; }'],
		['a default expression', 'export default { double: 2 };'],
		['a re-export', "export { double } from './double.ts';"],
		['a namespace re-export', "export * as doubles from './double.ts';"],
	])('accepts %s', (_kind, code) => {
		expect(messageIds(code)).toEqual([]);
	});
});
