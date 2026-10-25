// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ESLint, type Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { packageVersion } from './version-tags.ts';

const root = path.resolve(import.meta.dirname, '..');

// The repository's own config, imported for the same reason as in determinism.spec.ts, with only the
// doc comment rules, and `eqeqeq` to show an example's code is linted. None of them needs type
// information, so the fixtures can be linted at paths no tsconfig includes.
const eslint = new ESLint({
	cwd: root,
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => {
		return (
			/^(?:jsdoc|tsdoc)\//v.test(ruleId) ||
			[
				'local/version-tags',
				'local/enum-tag',
				'eqeqeq',
				'@typescript-eslint/no-restricted-imports',
			].includes(ruleId)
		);
	},
});

async function ruleIds(code: string, file = 'packages/api/src/fixture.ts'): Promise<string[]> {
	const results = await eslint.lintText(`${code}\n`, { filePath: path.join(root, file) });
	const ids = results.flatMap((result) =>
		result.messages.map((message) => String(message.ruleId)),
	);
	return [...new Set(ids)].toSorted((a, b) => a.localeCompare(b));
}

async function rulesFor(file: string): Promise<NonNullable<Linter.Config['rules']>> {
	const { rules = {} } = (await eslint.calculateConfigForFile(
		path.join(root, file),
	)) as Linter.Config;
	return rules;
}

/**
Wraps lines in a doc comment, in the house style.
@param lines - The comment's lines.
@returns The comment.
*/
function comment(...lines: string[]): string {
	return ['/**', ...lines, '*/'].join('\n');
}

const example = ['@example', '```ts', 'double(2); // 4', '```'];
const double = [
	comment(
		'Doubles a number.',
		'@param value - Any number.',
		'@returns Twice `value`.',
		...example,
	),
	'export function double(value: number): number {',
	'	return value * 2;',
	'}',
].join('\n');
const doubler = comment('Doubles numbers.', '@example', '```ts', 'new Doubler();', '```');

describe('doc comment lint', () => {
	it('accepts a complete doc comment', async () => {
		expect(await ruleIds(double)).toEqual([]);
	});

	it('accepts undocumented private members', async () => {
		expect(
			await ruleIds(
				[
					doubler,
					'export class Doubler {',
					'	private readonly a = 1;',
					'	readonly #b = 2;',
					'	private double(): void {}',
					'}',
				].join('\n'),
			),
		).toEqual([]);
	});

	it('accepts an enumeration marked @enum', async () => {
		expect(
			await ruleIds(
				`${comment('Ways to go.', '@enum')}\nexport const Direction = { up: 'up', down: 'down' } as const;`,
			),
		).toEqual([]);
	});

	it('accepts @throws that links its error after an article', async () => {
		expect(
			await ruleIds(
				`${comment('Always fails.', '@throws An {@link Error} when called.', ...example)}\nexport function fail(): never { throw new Error('No.'); }`,
			),
		).toEqual([]);
	});

	it('accepts an undocumented helper', async () => {
		expect(
			await ruleIds('function triple(value: number): number { return value * 3; }'),
		).toEqual([]);
	});

	it.each([
		['an undocumented function', 'export function answer(): number { return 42; }'],
		['an undocumented class', 'export class Doubler {}'],
		['an undocumented interface', 'export interface Doubled {}'],
		['an undocumented type alias', 'export type Doubled = number;'],
		['an undocumented constant', 'export const two = 2;'],
		[
			'an undocumented property',
			`${doubler}\nexport class Doubler {\n\treadonly factor = 2;\n}`,
		],
		['an undocumented method', `${doubler}\nexport class Doubler {\n\tdouble(): void {}\n}`],
		[
			'an undocumented constructor',
			`${doubler}\nexport class Doubler {\n\tconstructor() {}\n}`,
		],
		[
			'an undocumented protected member',
			`${doubler}\nexport class Doubler {\n\tprotected readonly factor = 2;\n}`,
		],
		[
			'an undocumented abstract member',
			`${doubler}\nexport abstract class Doubler {\n\tabstract double(): number;\n}`,
		],
		[
			'an undocumented member of a default export',
			`${doubler}\nexport default class Doubler {\n\treadonly factor = 2;\n}`,
		],
		[
			'an undocumented getter',
			`${doubler}\nexport class Doubler {\n\tget factor(): number {\n\t\treturn 2;\n\t}\n}`,
		],
		[
			'an undocumented interface property',
			`${comment('Doubles.')}\nexport interface Doubled {\n\treadonly factor: number;\n}`,
		],
		[
			'an undocumented interface method',
			`${comment('Doubles.')}\nexport interface Doubled {\n\tdouble(): number;\n}`,
		],
	])('rejects %s', async (_description, code) => {
		expect(await ruleIds(code)).toEqual(['jsdoc/require-jsdoc']);
	});

	it.each([
		[
			'a comment with no description',
			`${comment('@returns Forty-two.', ...example)}\nexport function answer(): number { return 42; }`,
			['jsdoc/require-description'],
		],
		[
			"a constant's comment with no description",
			`${comment('@remarks Forty-two, always.')}\nexport const answer = 42;`,
			['jsdoc/require-description'],
		],
		[
			'a description that only repeats the name',
			`${comment('Doubles.')}\nexport const doubles = 2;`,
			['jsdoc/informative-docs'],
		],
		[
			'a missing @param',
			`${comment('Doubles a number.', '@returns Twice it.', ...example)}\nexport function double(value: number): number { return value * 2; }`,
			['jsdoc/require-param'],
		],
		[
			'an extra @param',
			`${comment('Gives the answer.', '@param value - Any number.', '@returns Forty-two.', ...example)}\nexport function answer(): number { return 42; }`,
			['jsdoc/check-param-names'],
		],
		[
			'a misnamed @param',
			`${comment('Doubles a number.', '@param other - Any number.', '@returns Twice it.', ...example)}\nexport function double(value: number): number { return value * 2; }`,
			['jsdoc/check-param-names', 'jsdoc/require-param'],
		],
		[
			'a @param without a hyphen',
			`${comment('Doubles a number.', '@param value Any number.', '@returns Twice it.', ...example)}\nexport function double(value: number): number { return value * 2; }`,
			['jsdoc/require-hyphen-before-param-description', 'tsdoc/syntax'],
		],
		[
			'a @param without a description',
			`${comment('Doubles a number.', '@param value', '@returns Twice it.', ...example)}\nexport function double(value: number): number { return value * 2; }`,
			['jsdoc/require-param-description', 'tsdoc/syntax'],
		],
		[
			"a missing @param on an interface's method",
			`${comment('Doubles.')}\nexport interface Doubled {\n\t/**\n\tDoubles a number.\n\t@returns Twice it.\n\t*/\n\tdouble(value: number): number;\n}`,
			['jsdoc/require-param'],
		],
		[
			"a missing @returns on an interface's method",
			`${comment('Doubles.')}\nexport interface Doubled {\n\t/** Gives the answer. */\n\tanswer(): number;\n}`,
			['jsdoc/require-returns'],
		],
		[
			'a missing @typeParam',
			`${comment('Returns its argument.', '@param value - Anything.', '@returns The same value.', ...example)}\nexport function same<T>(value: T): T { return value; }`,
			['jsdoc/require-template'],
		],
		[
			'an extra @typeParam',
			`${comment('Gives the answer.', '@typeParam T - Anything.', '@returns Forty-two.', ...example)}\nexport function answer(): number { return 42; }`,
			['jsdoc/check-template-names'],
		],
		[
			'a missing @returns',
			`${comment('Gives the answer.', ...example)}\nexport function answer(): number { return 42; }`,
			['jsdoc/require-returns'],
		],
		[
			'@returns on a void function',
			`${comment('Does nothing.', '@returns Nothing at all.', ...example)}\nexport function nothing(): void {}`,
			['jsdoc/require-returns-check'],
		],
		[
			'@returns on an async void function',
			`${comment('Does nothing.', '@returns Nothing at all.', ...example)}\nexport async function nothing(): Promise<void> {}`,
			['jsdoc/require-returns-check'],
		],
		[
			'a throw without @throws',
			`${comment('Always fails.', ...example)}\nexport function fail(): never { throw new Error('No.'); }`,
			['jsdoc/require-throws'],
		],
		[
			'a function without @example',
			`${comment('Gives the answer.', '@returns Forty-two.')}\nexport function answer(): number { return 42; }`,
			['jsdoc/require-example'],
		],
		[
			'@throws without a link',
			`${comment('Always fails.', '@throws When called.', ...example)}\nexport function fail(): never { throw new Error('No.'); }`,
			['jsdoc/no-restricted-syntax'],
		],
		[
			'@throws with its link first',
			`${comment('Always fails.', '@throws {@link Error} When called.', ...example)}\nexport function fail(): never { throw new Error('No.'); }`,
			['jsdoc/no-restricted-syntax'],
		],
		[
			'a default export without @example',
			`${comment('Gives the answer.', '@returns Forty-two.')}\nexport default function answer(): number { return 42; }`,
			['jsdoc/require-example'],
		],
		[
			'a class without @example',
			`${comment('Doubles numbers.')}\nexport class Doubler {}`,
			['jsdoc/require-example'],
		],
		[
			'an arrow function without @example',
			`${comment('Gives the answer.', '@returns Forty-two.')}\nexport const answer = (): number => 42;`,
			['jsdoc/require-example'],
		],
		[
			'an example whose code fails lint',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts', 'answer() == 42;', '```')}\nexport function answer(): number { return 42; }`,
			['eqeqeq'],
		],
		[
			'an example with an import',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts', "import { answer } from './answer.ts';", 'answer(); // 42', '```')}\nexport function answer(): number { return 42; }`,
			['@typescript-eslint/no-restricted-imports'],
		],
		[
			'an example outside a ts fence',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', 'answer(); // 42')}\nexport function answer(): number { return 42; }`,
			['jsdoc/no-restricted-syntax'],
		],
		[
			'`*` prefixes',
			`/**\n * Gives two.\n */\nexport const two = 2;`,
			['jsdoc/require-asterisk-prefix'],
		],
		[
			'an unknown tag',
			`${comment('Gives the answer.', '@frobnicate')}\nexport const two = 2;`,
			['jsdoc/check-tag-names', 'tsdoc/syntax'],
		],
		[
			'@alias',
			`${comment('Gives the answer.', '@alias Two')}\nexport const two = 2;`,
			['jsdoc/check-tag-names', 'tsdoc/syntax'],
		],
		['invalid TSDoc', `${comment('Gives {two}.')}\nexport const two = 2;`, ['tsdoc/syntax']],
		[
			'an enumeration without @enum',
			`${comment('Ways to go.')}\nexport const Direction = { up: 'up', down: 'down' } as const;`,
			['local/enum-tag'],
		],
		[
			'@since below 1.0.0',
			`${comment('Gives the answer.', '@since 0.1.0')}\nexport const two = 2;`,
			['local/version-tags'],
		],
	])('rejects %s', async (_description, code, expected) => {
		expect(await ruleIds(code)).toEqual(expected);
	});
});

describe('doc comment scoping', () => {
	it.each([
		'packages/api/src/fixture.ts',
		'packages/api/scripts/fixture.ts',
		'packages/engine/src/fixture.mts',
		'eslint/fixture.ts',
		'scripts/fixture.js',
		'scripts/lib/fixture.ts',
	])('applies the doc comment rules to %s', async (file) => {
		expect(Object.keys(await rulesFor(file))).toEqual(
			expect.arrayContaining([
				'jsdoc/require-jsdoc',
				'tsdoc/syntax',
				'local/version-tags',
				'local/enum-tag',
			]),
		);
	});

	it.each([
		'packages/api/src/fixture.spec.ts',
		'eslint/fixture.spec.ts',
		'packages/api/vitest.config.ts',
		'eslint.config.js',
		'typedoc.config.js',
		'docs/fixture.md',
		'packages/api/src/fixture.ts/1_jsdoc-example.ts',
	])('applies none to %s', async (file) => {
		const rules = Object.keys(await rulesFor(file));
		expect(
			rules.filter((rule) => /^(?:jsdoc|tsdoc)\/|^local\/(?:version|enum)/v.test(rule)),
		).toEqual([]);
	});

	it.each([
		['packages/api/src/fixture.ts', 'packages/api'],
		['packages/engine/src/fixture.ts', 'packages/engine'],
		['eslint/fixture.ts', '.'],
		['scripts/fixture.ts', '.'],
	])("gates %s's version tags on %s's version", async (file, directory) => {
		const rules = await rulesFor(file);
		expect(rules['local/version-tags']).toEqual([
			2,
			{ version: packageVersion(path.join(root, directory)) },
		]);
	});
});

describe('TSDoc config', () => {
	// tsdoc/syntax reads tsdoc.json only beside the tsconfig that owns a file, and without one falls
	// back to TSDoc's own tags, which lack @enum and @since.
	it.each(readdirSync(path.join(root, 'packages')))(
		"gives packages/%s a tsdoc.json that extends the root's",
		async (name) => {
			const file = await readFile(path.join(root, 'packages', name, 'tsdoc.json'), 'utf8');
			expect(file).toContain('"extends": ["../../tsdoc.json"]');
		},
	);

	it("lints an API file with its tsconfig, its tsdoc.json and its examples' code", async () => {
		const typed = new ESLint({
			cwd: root,
			overrideConfigFile: true,
			overrideConfig: config,
			ruleFilter: ({ ruleId }) => ruleId === 'tsdoc/syntax' || ruleId === 'eqeqeq',
		});
		// An example is linted without type information: no tsconfig includes it, so the project
		// service would fail to parse it.
		const code = [
			comment('Ways to go.', '@enum'),
			"export const Direction = { up: 'up' } as const;",
			double,
		].join('\n');
		const [result] = await typed.lintText(`${code}\n`, {
			filePath: path.join(root, 'packages', 'api', 'src', 'port.ts'),
		});
		expect(result?.messages).toEqual([]);
	});
});
