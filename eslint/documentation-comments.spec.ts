// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { globSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ESLint, type Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import {
	code,
	documentedFilesIn,
	packageVersion,
	workspacePackages,
} from '../scripts/lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');

// The repository's own config, imported for the same reason as in determinism.spec.ts, with only the
// doc comment rules, and `eqeqeq` to show an example's code is linted. None of them needs type
// information, so the fixtures can be linted at paths no tsconfig includes.
const options: ESLint.Options = {
	cwd: root,
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => {
		return (
			/^(?:jsdoc|tsdoc)\//v.test(ruleId) ||
			[
				'local/version-tags',
				'local/enum-tag',
				'local/inline-exports',
				'local/returns-tag',
				'eqeqeq',
				'@typescript-eslint/no-restricted-imports',
			].includes(ruleId)
		);
	},
};
const eslint = new ESLint(options);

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
const forget = 'Forgets every number doubled so far.';
const resetExample = ['@example', '```ts', 'reset();', '```'];
const resetComment = comment(forget, ...resetExample);

// An overload's implementation, with its signature's return type, and documented with its tags. It
// returns a promise without being `async`, so jsdoc would want @returns on it, going by its
// `return`, even where its signature takes none.
const implementation = (type: string): string =>
	`reset(): ${type} {\n\treturn Promise.resolve();\n}`;

// A function with no body, of each kind, returning `type`, with `tags` in its doc comment. An
// overload's signature comes with its implementation, which has the same.
const bodiless = {
	"an interface's method": (type: string, ...tags: string[]) =>
		`${comment('Loads things.')}\nexport interface Loader {\n${comment('Loads every thing.', ...tags)}\nload(): ${type};\n}`,
	'an abstract method': (type: string, ...tags: string[]) =>
		`${doubler}\nexport abstract class Doubler {\n${comment(forget, ...tags)}\nabstract reset(): ${type};\n}`,
	"a method's overload signature": (type: string, ...tags: string[]) =>
		`${doubler}\nexport class Doubler {\n${comment(forget, ...tags)}\nreset(): ${type};\n${comment(forget, ...tags)}\n${implementation(type)}\n}`,
	"an exported function's overload signature": (type: string, ...tags: string[]) =>
		`${comment(forget, ...tags)}\nexport function reset(): ${type};\n${comment(forget, ...tags, ...resetExample)}\nexport function ${implementation(type)}`,
	"a default export's overload signature": (type: string, ...tags: string[]) =>
		`${comment(forget, ...tags)}\nexport default function reset(): ${type};\n${comment(forget, ...tags, ...resetExample)}\nexport default function ${implementation(type)}`,
	"an unexported function's overload signature": (type: string, ...tags: string[]) =>
		`${comment(forget, ...tags)}\nfunction reset(): ${type};\n${comment(forget, ...tags)}\nfunction ${implementation(type)}`,
	"an interface's call signature": (type: string, ...tags: string[]) =>
		`${comment('Loads things.')}\nexport interface Loader {\n${comment('Loads every thing.', ...tags)}\n(): ${type};\n}`,
	"an object type's construct signature": (type: string, ...tags: string[]) =>
		`${comment('Makes loaders.')}\nexport type Loaders = {\n${comment('Makes a loader.', ...tags)}\nnew (): ${type};\n};`,
	'a declared function': (type: string, ...tags: string[]) =>
		`${comment(forget, ...tags)}\nexport declare function reset(): ${type};`,
};
const kinds = Object.entries(bodiless);

// A getter with no body, of each kind, returning a promise, with `tags` in its doc comment.
const getters = {
	"an interface's getter": (...tags: string[]) =>
		`${comment('Loads things.')}\nexport interface Loader {\n${comment('Settles once loading can start.', ...tags)}\nget ready(): Promise<void>;\n}`,
	'an abstract getter': (...tags: string[]) =>
		`${doubler}\nexport abstract class Doubler {\n${comment('Settles once doubling can start.', ...tags)}\nabstract get ready(): Promise<void>;\n}`,
};

describe('doc comment lint', () => {
	it('accepts a complete doc comment', async () => {
		expect(await ruleIds(double)).toEqual([]);
	});

	it('accepts an enumeration marked @enum', async () => {
		expect(
			await ruleIds(
				`${comment('Ways to go.', '@enum')}\nexport const Direction = {\n\t/** Toward the top. */\n\tup: 'up',\n\t/** Toward the bottom. */\n\tdown: 'down',\n} as const;`,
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

	it('accepts one @param, under any name, for a destructured parameter', async () => {
		expect(
			await ruleIds(
				`${comment('Says where a value is.', '@param location - Its label and pointer.', '@returns Both, in a sentence.', '@example', '```ts', "where({ label: 'a', pointer: '/a' }); // 'a at /a'", '```')}\nexport function where({ label, pointer }: { label: string; pointer: string }): string { return \`\${label} at \${pointer}\`; }`,
			),
		).toEqual([]);
	});

	// local/returns-tag's own spec covers each return type that means nothing comes back.
	it.each(kinds)(
		'accepts %s that returns Promise<void> without @returns',
		async (_kind, fixture) => {
			expect(await ruleIds(fixture('Promise<void>'))).toEqual([]);
		},
	);

	it.each(kinds)(
		'accepts %s that returns Promise<number> with @returns',
		async (_kind, fixture) => {
			expect(
				await ruleIds(fixture('Promise<number>', '@returns A number, once known.')),
			).toEqual([]);
		},
	);

	it.each([
		[
			"an interface's setter",
			`${comment('Holds a value.')}\nexport interface Box {\n${comment('Replaces the value.', '@param value - Any number.')}\nset value(value: number);\n}`,
		],
		[
			"an object type's setter",
			`${comment('Holds a value.')}\nexport type Box = {\n${comment('Replaces the value.', '@param value - Any number.')}\nset value(value: number);\n};`,
		],
		[
			'an abstract setter',
			`${doubler}\nexport abstract class Doubler {\n${comment('Replaces the factor.', '@param value - Any number.')}\nabstract set factor(value: number);\n}`,
		],
	])('accepts %s without @returns', async (_kind, code) => {
		expect(await ruleIds(code)).toEqual([]);
	});

	// A getter's promise is its property's value, so it takes @returns even when it settles to nothing.
	it.each(Object.entries(getters))(
		'accepts %s that returns Promise<void> with @returns',
		async (_kind, fixture) => {
			expect(await ruleIds(fixture('@returns A promise that settles then.'))).toEqual([]);
		},
	);

	it.each(Object.entries(getters))(
		'rejects %s that returns Promise<void> without @returns',
		async (_kind, fixture) => {
			expect(await ruleIds(fixture())).toEqual(['local/returns-tag']);
		},
	);

	it('accepts a function that returns Promise<void> without being async, and without @returns', async () => {
		expect(
			await ruleIds(
				`${resetComment}\nexport function reset(): Promise<void> {\n\treturn Promise.resolve();\n}`,
			),
		).toEqual([]);
	});

	it("accepts an interface's method and the class's that implements it without @returns", async () => {
		expect(
			await ruleIds(
				[
					comment('Loads things.'),
					'export interface Loader {',
					comment('Loads every thing.'),
					'load(): Promise<void>;',
					'}',
					comment('Loads files.', '@example', '```ts', 'new FileLoader();', '```'),
					'export class FileLoader implements Loader {',
					comment('Loads every file.'),
					'load(): Promise<void> {',
					'\treturn Promise.resolve();',
					'}',
					'}',
				].join('\n'),
			),
		).toEqual([]);
	});

	it.each([
		['its next line', ['@throws An {@link Error}', 'when called.']],
		['punctuation', ['@throws An {@link Error}, always.']],
	])('accepts @throws that continues with %s after its link', async (_kind, tag) => {
		expect(
			await ruleIds(
				`${comment('Always fails.', ...tag, ...example)}\nexport function fail(): never { throw new Error('No.'); }`,
			),
		).toEqual([]);
	});

	it("accepts a member's example whose fence starts its line", async () => {
		expect(
			await ruleIds(
				`${doubler}\nexport class Doubler {\n\t/**\n\tDoubles a number.\n\t@param value - Any number.\n\t@returns Twice \`value\`.\n\t@example\n\`\`\`ts\nnew Doubler().double(2); // 4\n\`\`\`\n\t*/\n\tdouble(value: number): number {\n\t\treturn value * 2;\n\t}\n}`,
			),
		).toEqual([]);
	});

	it('accepts a no-run example', async () => {
		expect(
			await ruleIds(
				`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts no-run', 'answer();', '```')}\nexport function answer(): number { return 42; }`,
			),
		).toEqual([]);
	});

	it('accepts an example that imports from a package', async () => {
		expect(
			await ruleIds(
				`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts', "import assert from 'node:assert/strict';", 'assert.equal(answer(), 42);', '```')}\nexport function answer(): number { return 42; }`,
			),
		).toEqual([]);
	});

	it('reports an unescaped tag in prose without rewriting it', async () => {
		const fixing = new ESLint({ ...options, fix: true });
		const [result] = await fixing.lintText(
			`${comment('Builds the document with @fastify/swagger, which', '- lists every route.')}\nexport const two = 2;\n`,
			{ filePath: path.join(root, 'packages/api/src/fixture.ts') },
		);
		expect(result?.output).toBeUndefined();
		expect(result?.messages.map((message) => message.ruleId)).toContain(
			'jsdoc/escape-inline-tags',
		);
	});

	// Which nodes need a doc comment is eslint/package-api.spec.ts's table. These guard the @returns
	// rules, which mustn't add their own report to the missing comment, whether they'd force @returns
	// or reject it.
	it.each([
		[
			'an abstract method that returns a value',
			`${doubler}\nexport abstract class Doubler {\n\tabstract double(): number;\n}`,
		],
		[
			"an interface's method that returns a value",
			`${comment('Doubles.')}\nexport interface Doubled {\n\tdouble(): number;\n}`,
		],
		[
			'an abstract method that returns a promise of nothing',
			`${doubler}\nexport abstract class Doubler {\n\tabstract reset(): Promise<void>;\n}`,
		],
	])('rejects only the missing doc comment on an undocumented %s', async (_kind, code) => {
		expect(await ruleIds(code)).toEqual(['jsdoc/require-jsdoc']);
	});

	// jsdoc looks past a named export's later overload signatures to the first's doc comment, but not a
	// default export's.
	it("accepts a named export's overloads documented on their first signature", async () => {
		expect(
			await ruleIds(
				`${comment(forget)}\nexport function reset(): void;\nexport function reset(value: number): void;\nexport function reset(value?: number): void {}`,
			),
		).toEqual([]);
	});

	it("rejects a default export's overloads documented only on their first signature", async () => {
		expect(
			await ruleIds(
				`${comment(forget)}\nexport default function reset(): void;\nexport default function reset(value: number): void;\nexport default function reset(value?: number): void {}`,
			),
		).toEqual(['jsdoc/require-jsdoc']);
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
			"a missing @param on an interface's call signature",
			`${comment('Doubles.')}\nexport interface Doubled {\n\t/**\n\tDoubles a number.\n\t@returns Twice it.\n\t*/\n\t(value: number): number;\n}`,
			['jsdoc/require-param'],
		],
		[
			"a missing @param and @returns on an interface's construct signature",
			`${comment('Doubles.')}\nexport interface Doubled {\n\t/** Makes a doubler. */\n\tnew (factor: number): Doubled;\n}`,
			['jsdoc/require-param', 'local/returns-tag'],
		],
		[
			"a function in an exported constant's later declarator without @example",
			`${comment('Two, and doubling.', '@param value - Any number.', '@returns Twice `value`.')}\nexport const two = 2,\n\tdouble = (value: number): number => value * 2;`,
			['jsdoc/require-example'],
		],
		[
			"a missing @returns on an interface's method",
			`${comment('Doubles.')}\nexport interface Doubled {\n\t/** Gives the answer. */\n\tanswer(): number;\n}`,
			['local/returns-tag'],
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
			['local/returns-tag'],
		],
		[
			// A function without a return type goes by its `return` statements.
			'a missing @returns on a function without a return type',
			`${comment('Gives the answer.', ...example)}\nexport function answer() { return 42; }`,
			['jsdoc/require-returns'],
		],
		[
			'@returns on a function without a return type that returns nothing',
			`${comment('Does nothing.', '@returns Nothing at all.', ...example)}\nexport function nothing() {}`,
			['jsdoc/require-returns-check'],
		],
		[
			// local/returns-tag alone wants it, though jsdoc would go by the `return` too.
			'a missing @returns on a getter without a return type',
			`${doubler}\nexport class Doubler {\n\t/** The factor numbers are doubled by. */\n\tget factor() {\n\t\treturn 2;\n\t}\n}`,
			['local/returns-tag'],
		],
		[
			"@returns on an interface's setter",
			`${comment('Holds a value.')}\nexport interface Box {\n${comment('Replaces the value.', '@param value - Any number.', '@returns Nothing.')}\nset value(value: number);\n}`,
			['local/returns-tag'],
		],
		[
			'@returns on a constructor',
			`${doubler}\nexport class Doubler {\n${comment('Starts with a factor of two.', '@returns One ready to use.')}\nconstructor() {}\n}`,
			['local/returns-tag'],
		],
		[
			"a second @returns on an interface's method",
			`${comment('Doubles.')}\nexport interface Doubled {\n${comment('Gives the answer.', '@returns Forty-two.', '@returns Still forty-two.')}\nanswer(): number;\n}`,
			['local/returns-tag'],
		],
		[
			'a missing @returns on an arrow function with `satisfies`',
			`${comment('Gives the answer.')}\nexport const answer = ((): number => 42) satisfies (() => number);`,
			['local/returns-tag'],
		],
		[
			'@returns on a void function',
			`${comment('Does nothing.', '@returns Nothing at all.', ...example)}\nexport function nothing(): void {}`,
			['jsdoc/require-returns-check', 'local/returns-tag'],
		],
		[
			'@returns on an async void function',
			`${comment('Does nothing.', '@returns Nothing at all.', ...example)}\nexport async function nothing(): Promise<void> {}`,
			['jsdoc/require-returns-check', 'local/returns-tag'],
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
			'a no-run example whose code fails lint',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts no-run', 'answer() == 42;', '```')}\nexport function answer(): number { return 42; }`,
			['eqeqeq'],
		],
		[
			'an example with a relative import',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts', "import { answer } from './answer.ts';", 'answer(); // 42', '```')}\nexport function answer(): number { return 42; }`,
			['@typescript-eslint/no-restricted-imports'],
		],
		[
			'an example with an absolute import',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts', "import { answer } from '/repo/answer.ts';", 'answer(); // 42', '```')}\nexport function answer(): number { return 42; }`,
			['@typescript-eslint/no-restricted-imports'],
		],
		[
			'an example outside a ts fence',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', 'answer(); // 42')}\nexport function answer(): number { return 42; }`,
			['jsdoc/no-restricted-syntax'],
		],
		[
			'an example in a fence with another word after ts',
			`${comment('Gives the answer.', '@returns Forty-two.', '@example', '```ts ignore', 'answer();', '```')}\nexport function answer(): number { return 42; }`,
			['jsdoc/no-restricted-syntax'],
		],
		[
			'`*` prefixes',
			`/**\n * Gives two.\n */\nexport const two = 2;`,
			['jsdoc/require-asterisk-prefix'],
		],
		// A tag nothing defines, so it's no word either.
		// cspell:ignore frobnicate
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
			`${comment('Ways to go.')}\nexport const Direction = {\n\t/** Toward the top. */\n\tup: 'up',\n\t/** Toward the bottom. */\n\tdown: 'down',\n} as const;`,
			['local/enum-tag'],
		],
		[
			'an export list',
			`${comment('Gives two.')}\nconst two = 2;\nexport { two };`,
			['local/inline-exports'],
		],
		[
			'a default export of a name',
			`${comment('Gives two.')}\nconst two = 2;\nexport default two;`,
			['jsdoc/require-jsdoc', 'local/inline-exports'],
		],
		[
			'a destructured parameter without @param',
			`${comment('Says where a value is.', '@returns Its label.', ...example)}\nexport function where({ label }: { label: string }): string { return label; }`,
			['jsdoc/require-param'],
		],
		[
			"an abstract method's missing @param and @returns",
			`${doubler}\nexport abstract class Doubler {\n\t/** Doubles a number by its factor. */\n\tabstract double(value: number): number;\n}`,
			['jsdoc/require-param', 'local/returns-tag'],
		],
		[
			"an overload signature's missing @returns",
			`${doubler}\nexport class Doubler {\n\t/**\n\tDoubles a number.\n\t@param value - Any number.\n\t*/\n\tdouble(value: number): number;\n\t/**\n\tDoubles a number or string.\n\t@param value - Any number or string.\n\t@returns Twice \`value\`.\n\t*/\n\tdouble(value: number | string): number | string {\n\t\treturn value;\n\t}\n}`,
			['local/returns-tag'],
		],
		[
			'a default arrow function without @example',
			`${comment('Gives the answer.', '@returns Forty-two.')}\nexport default (): number => 42;`,
			['jsdoc/require-example'],
		],
		[
			"a member's example whose fence is indented",
			`${doubler}\nexport class Doubler {\n\t/**\n\tDoubles two.\n\t@example\n\t\`\`\`ts\n\tconst four = 4;\n\t\`\`\`\n\t*/\n\treadonly four = 4;\n}`,
			['tsdoc/syntax'],
		],
		[
			'@since below 1.0.0',
			`${comment('Gives the answer.', '@since 0.1.0')}\nexport const two = 2;`,
			['local/version-tags'],
		],
	])('rejects %s', async (_description, code, expected) => {
		expect(await ruleIds(code)).toEqual(expected);
	});

	it.each(kinds)(
		'rejects %s that returns Promise<number> without @returns',
		async (_kind, fixture) => {
			expect(await ruleIds(fixture('Promise<number>'))).toEqual(['local/returns-tag']);
		},
	);

	it.each([
		...kinds.map(
			([kind, fixture]) => [kind, 'Promise<void>', fixture, ['local/returns-tag']] as const,
		),
		// require-returns-check also rejects it, going by the return type.
		[
			'a declared function',
			'void',
			bodiless['a declared function'],
			['jsdoc/require-returns-check', 'local/returns-tag'],
		] as const,
	])('rejects @returns on %s that returns %s', async (_kind, type, fixture, expected) => {
		expect(await ruleIds(fixture(type, '@returns Nothing.'))).toEqual(expected);
	});
});

describe('doc comment scoping', () => {
	it.each([
		'packages/api/src/fixture.ts',
		'packages/api/scripts/fixture.ts',
		'packages/engine/src/fixture.mts',
		'eslint/fixture.ts',
		'eslint/rules/fixture.ts',
		'scripts/fixture.js',
		'scripts/lib/fixture.ts',
	])('applies the doc comment rules to %s', async (file) => {
		expect(Object.keys(await rulesFor(file))).toEqual(
			expect.arrayContaining([
				'jsdoc/require-jsdoc',
				'tsdoc/syntax',
				'local/version-tags',
				'local/enum-tag',
				'local/inline-exports',
				'local/returns-tag',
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
			rules.filter((rule) =>
				/^(?:jsdoc|tsdoc)\/|^local\/(?:version|enum|inline|returns)/v.test(rule),
			),
		).toEqual([]);
	});

	// Lint takes its globs and ignores from scripts/lib/workspace.ts, and the examples check its list
	// of files, so the two check the same files unless the config stops using them. The candidates
	// are every code file, and the examples check's own, since a glob skips dotfiles.
	it('applies them to exactly the files the examples check reads', async () => {
		const documented = await documentedFilesIn(root);
		const checked = documented.map(({ file }) => file);
		const globbed = globSync(code, {
			cwd: root,
			exclude: (file) => path.basename(file) === 'node_modules',
		});
		const candidates = new Set(globbed);
		for (const file of checked) {
			candidates.add(file);
		}
		const configs = await Promise.all(
			[...candidates].map(async (file) => {
				const config = (await eslint.calculateConfigForFile(path.join(root, file))) as
					Linter.Config | undefined;
				return { file, rules: config?.rules ?? {} };
			}),
		);
		const linted = configs
			.filter(({ rules }) => 'jsdoc/require-jsdoc' in rules)
			.map(({ file }) => file);
		expect(linted.toSorted((a, b) => a.localeCompare(b))).toStrictEqual(
			checked.toSorted((a, b) => a.localeCompare(b)),
		);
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
	it.each(workspacePackages(root))(
		"gives packages/%s a tsdoc.json that extends the root's",
		async (name) => {
			const file = await readFile(path.join(root, 'packages', name, 'tsdoc.json'), 'utf8');
			expect(file).toContain('"extends": ["../../tsdoc.json"]');
		},
	);

	// It builds a TypeScript program for the API, which has taken up to 6 s in CI.
	it(
		"lints an API file with its tsconfig, its tsdoc.json and its examples' code",
		{ timeout: 15_000 },
		async () => {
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
		},
	);
});
