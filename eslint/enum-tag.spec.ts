// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { enumTag } from './enum-tag.ts';

const config: Linter.Config[] = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser },
		plugins: { local: { rules: { 'enum-tag': enumTag } } },
		rules: { 'local/enum-tag': 'error' },
	},
];

const linter = new Linter();

function messages(...lines: string[]): string[] {
	return linter
		.verify(`${lines.join('\n')}\n`, config, 'fixture.ts')
		.map((message) => message.message);
}

describe('enum-tag', () => {
	it.each([
		['strings', "export const Direction = { up: 'up', down: 'down' } as const;"],
		['numbers', 'export const Level = { low: 1, high: 2 } as const;'],
		['a mix', "export const Mixed = { name: 'mixed', size: 2 } as const;"],
		[
			'satisfies',
			"export const Direction = { up: 'up' } as const satisfies Record<string, string>;",
		],
		['one of several declarators', "export const a = 1, Direction = { up: 'up' } as const;"],
		['negative numbers', 'export const Offset = { back: -1, forward: 1 } as const;'],
		[
			'satisfies inside as const',
			"export const Direction = ({ up: 'up' } satisfies Record<string, string>) as const;",
		],
		['an export list', "const Direction = { up: 'up' } as const;\nexport { Direction };"],
	])('rejects an unmarked enumeration of %s', (_kind, declaration) => {
		expect(messages('/** Ways to go. */', declaration)).toHaveLength(1);
	});

	it('rejects an undocumented enumeration', () => {
		expect(messages("export const Direction = { up: 'up' } as const;")).toHaveLength(1);
	});

	it.each([
		['a line comment', "// @enum\nexport const Direction = { up: 'up' } as const;"],
		['a block comment', "/* @enum */\nexport const Direction = { up: 'up' } as const;"],
		[
			'a code fence',
			"/**\nWays to go.\n@example\n```ts\n@enum\n```\n*/\nexport const Direction = { up: 'up' } as const;",
		],
	])('rejects @enum in %s, where it marks nothing', (_kind, code) => {
		expect(messages(code)).toHaveLength(1);
	});

	it('accepts @enum above a constant an export list names', () => {
		expect(
			messages(
				"/**\nWays to go.\n@enum\n*/\nconst Direction = { up: 'up' } as const;\nexport { Direction };",
			),
		).toEqual([]);
	});

	it.each([
		['its own line', '/**\nWays to go.\n@enum\n*/'],
		['a `*` prefix', '/**\n * Ways to go.\n * @enum\n */'],
		['one line', '/** @enum */'],
	])('accepts @enum on %s', (_kind, comment) => {
		expect(messages(comment, "export const Direction = { up: 'up' } as const;")).toEqual([]);
	});

	it.each([
		['a boolean', "export const Flags = { up: 'up', on: true } as const;"],
		['a negative string', "export const Levels = { up: 'up', down: -'down' } as const;"],
		['a negated variable', 'const one = 1;\nexport const Levels = { up: -one } as const;'],
		['a computed key', "export const Keys = { up: 'up', ['down']: 'down' } as const;"],
		['a spread', "export const More = { ...{ up: 'up' }, down: 'down' } as const;"],
		['no `as const`', "export const Direction = { up: 'up' };"],
		['`as` another type', "export const Direction = { up: 'up' } as Record<string, string>;"],
		['`as` a keyword type', "export const name = 'up' as string;"],
		['no properties', 'export const Empty = {} as const;'],
		['a string', "export const name = 'up' as const;"],
		['`let`', "export let Direction = { up: 'up' } as const;"],
		['no export', "const Direction = { up: 'up' } as const;"],
		['a declaration with no value', 'export declare const Direction: string;'],
		[
			'a `let` in an export list',
			"let Direction = { up: 'up' } as const;\nexport { Direction };",
		],
		['a re-export', "export { Direction } from './direction.ts';"],
		['a name with no declaration', 'export { Direction };'],
		['a function', 'export function direction(): string { return "up"; }'],
	])('leaves an object with %s alone', (_kind, code) => {
		expect(messages('/** Something else. */', code)).toEqual([]);
	});
});
