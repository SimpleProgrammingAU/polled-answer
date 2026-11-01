// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
	documentedExamples,
	exampleModule,
	exampleProblems,
	examplesIn,
	examplesPlugin,
	exportsOf,
	restOfArray,
	restOfObject,
	runModule,
	typeErrors,
} from './examples.ts';

const root = path.resolve(import.meta.dirname, '..', '..');

// What every module that runs an example starts with.
const runHeader = `import { expect as expectResult } from 'vitest'; import { restOfArray as __restOfArray__, restOfObject as __restOfObject__ } from ${JSON.stringify(path.join(import.meta.dirname, 'examples.ts'))};`;

function lines(...text: string[]): string {
	return text.join('\n');
}

// A folder of files, removed when the test ends.
function folder(files: Readonly<Record<string, string>>): string {
	const directory = mkdtempSync(path.join(tmpdir(), 'examples-'));
	onTestFinished(() => {
		rmSync(directory, { recursive: true });
	});
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
		writeFileSync(path.join(directory, file), text);
	}
	return directory;
}

// A tsconfig small enough to build a program quickly: no Node types, and no files of its own.
function tsconfig(options: Readonly<Record<string, unknown>> = {}): string {
	return JSON.stringify({
		compilerOptions: {
			strict: true,
			target: 'es2024',
			lib: ['esnext'],
			module: 'esnext',
			moduleResolution: 'bundler',
			allowImportingTsExtensions: true,
			noEmit: true,
			verbatimModuleSyntax: true,
			types: [],
			...options,
		},
		files: [],
	});
}

describe('examplesIn', () => {
	it('finds each example, with the line its code starts on', () => {
		expect(
			examplesIn(
				lines(
					'/**',
					'Gives the answer.',
					'@example',
					'```ts',
					'answer(); // 42',
					'```',
					'*/',
					'export function answer(): number { return 42; }',
					'export class Answers {',
					'\t/**',
					'\tGives them all.',
					'\t@example',
					'```ts no-run',
					'const answers = new Answers();',
					'answers.all();',
					'```',
					'\t*/',
					'\tall(): number[] { return [42]; }',
					'}',
				),
			),
		).toStrictEqual([
			{ line: 5, code: 'answer(); // 42', isRunnable: true },
			{ line: 14, code: 'const answers = new Answers();\nanswers.all();', isRunnable: false },
		]);
	});

	it('reads a fence with the blank lines and spaces lint allows around it', () => {
		expect(examplesIn('@example \n\n\t\n```ts\nanswer(); // 42\n``` \nMore.')).toStrictEqual([
			{ line: 5, code: 'answer(); // 42', isRunnable: true },
		]);
	});

	it.each([
		['a tag that doesn’t start its line', 'See @example\n```ts\nanswer();\n```'],
		['a longer tag', '@examples\n```ts\nanswer();\n```'],
		['no tag', '```ts\nanswer();\n```'],
	])('finds none in %s', (_, text) => {
		expect(examplesIn(text)).toStrictEqual([]);
	});

	it.each([
		['a fence in another language', '@example\n```js\nanswer();\n```'],
		['a fence with another word after `ts`', '@example\n```ts ignore\nanswer();\n```'],
		['text after the tag', '@example Answers.\n```ts\nanswer();\n```'],
		['no fence', '@example\nanswer();'],
		['a fence that isn’t closed', '@example\n```ts\nanswer();'],
	])('throws, naming its line, for %s', (_, text) => {
		expect(() => examplesIn(`/**\nGives the answer.\n${text}`)).toThrow(
			'line 3: Write each @example as one ```ts or ```ts no-run fence.',
		);
	});
});

describe('exportsOf', () => {
	it('reads inline declarations', () => {
		expect(
			exportsOf(
				lines(
					'export function answer(): number { return 42; }',
					'export class Poll {}',
					'export const [first, , third] = [1, 2, 3], { title, options: { count } } = poll;',
					'export interface Ballot {}',
					'export type Choice = string;',
					'export declare function count(): number;',
					'export declare function count(options: object): number;',
				),
			),
		).toStrictEqual([
			{ name: 'answer', isType: false, isDefault: false },
			{ name: 'Poll', isType: false, isDefault: false },
			{ name: 'first', isType: false, isDefault: false },
			{ name: 'third', isType: false, isDefault: false },
			{ name: 'title', isType: false, isDefault: false },
			{ name: 'count', isType: false, isDefault: false },
			{ name: 'Ballot', isType: true, isDefault: false },
			{ name: 'Choice', isType: true, isDefault: false },
		]);
	});

	it.each([
		['a value, then a type', 'export const Poll = {};\nexport type Poll = object;'],
		['a type, then a value', 'export type Poll = object;\nexport const Poll = {};'],
	])('reads a name for %s as a value', (_, text) => {
		expect(exportsOf(text)).toStrictEqual([{ name: 'Poll', isType: false, isDefault: false }]);
	});

	it('reads a named default export', () => {
		expect(exportsOf('export default function answer(): number { return 42; }')).toStrictEqual([
			{ name: 'answer', isType: false, isDefault: true },
		]);
	});

	it('reads re-exports', () => {
		expect(
			exportsOf(
				lines(
					"export { answer, type Poll } from './answer.ts';",
					"export type { Ballot } from './ballot.ts';",
					"export * as choices from './choices.ts';",
				),
			),
		).toStrictEqual([
			{ name: 'answer', isType: false, isDefault: false },
			{ name: 'Poll', isType: true, isDefault: false },
			{ name: 'Ballot', isType: true, isDefault: false },
			{ name: 'choices', isType: false, isDefault: false },
		]);
	});

	it('skips what it has no name to import by, and what isn’t exported', () => {
		expect(
			exportsOf(
				lines(
					"export * from './answer.ts';",
					"export { default } from './app.ts';",
					"export { start as default, start as 'the start' } from './start.ts';",
					'export default function (): number { return 42; }',
					'export enum Direction { Up }',
					'function helper(): void {}',
					'const hidden = 1;',
					'helper();',
				),
			),
		).toStrictEqual([]);
	});
});

describe('exampleModule', () => {
	it('imports every export, by kind, beside its module', () => {
		expect(
			exampleModule(
				'/repo/src/poll.mts',
				2,
				{ line: 9, code: 'const poll = open();', isRunnable: true },
				[
					{ name: 'open', isType: false, isDefault: false },
					{ name: 'Poll', isType: true, isDefault: false },
					{ name: 'close', isType: false, isDefault: true },
					{ name: 'Options', isType: true, isDefault: true },
				],
			),
		).toStrictEqual({
			path: '/repo/src/poll.mts.example-2.ts',
			text: "import { open, type Poll, default as close, type default as Options } from './poll.mts'; const poll = open();",
			line: 9,
		});
	});

	it('imports nothing from a module without exports', () => {
		expect(
			exampleModule(
				'/repo/src/main.ts',
				1,
				{ line: 3, code: 'main();', isRunnable: true },
				[],
			).text,
		).toBe("import {  } from './main.ts'; main();");
	});
});

describe('exampleProblems', () => {
	it('reports each declare, by line', () => {
		expect(
			exampleProblems({
				line: 10,
				code: lines(
					'const poll = 1;',
					'declare const app: object;',
					'declare function scan(text: string): void;',
					"declare module 'poll' {}",
					'scan(String(poll));',
				),
				isRunnable: true,
			}),
		).toStrictEqual([
			'line 11: An example declares nothing: build or import what it uses.',
			'line 12: An example declares nothing: build or import what it uses.',
			'line 13: An example declares nothing: build or import what it uses.',
		]);
	});

	it.each([
		['the end of a top-level line', 'open(); // 1'],
		['a declaration of one name', 'const { status } = open(); // 404'],
		['a statement over several lines', 'open(\n\t1,\n); // 1'],
		['an await', 'await open(); // undefined'],
		['a … in a string', "open(); // 'and so on…'"],
		['a … ending an array', 'open(); // [1, …]'],
		['a … ending an object', "open(); // { title: 'Lunch', … }"],
		['… ending nested arrays and objects', 'open(); // [{ options: [1, …], … }, …]'],
		['… alone', 'open(); // […]'],
		[
			'… under named, quoted and computed keys',
			"open(); // { title: [1, …], 'a b': { id: 1, … }, [key]: [2, …], 3: [4, …] }",
		],
		['a spread with no … after it', 'open(); // [...first, 2, { id: 1 }]'],
		['a spread property', "open(); // { ...poll, title: 'Lunch', … }"],
		['… in a template or a regex', 'open(); // [`a${1}…`, /a…/]'],
		['a comma expression', 'open(), 2; // 2'],
	])('accepts a result comment at %s', (_, code) => {
		expect(exampleProblems({ line: 1, code, isRunnable: true })).toStrictEqual([]);
	});

	it('accepts a no-run example without comments', () => {
		expect(exampleProblems({ line: 1, code: 'open();', isRunnable: false })).toStrictEqual([]);
	});

	it("reports a comment that isn't a result", () => {
		expect(
			exampleProblems({
				line: 4,
				code: lines(
					'// Opens it.',
					'open(); /* 1 */',
					'if (poll) {',
					'\topen(); // 1',
					'}',
					'open(\n\t// the poll\n\tpoll,\n);',
				),
				isRunnable: true,
			}),
		).toStrictEqual([
			"line 4: A comment in an example is a result, at the end of a top-level statement's line.",
			"line 5: A comment in an example is a result, at the end of a top-level statement's line.",
			"line 7: A comment in an example is a result, at the end of a top-level statement's line.",
			"line 10: A comment in an example is a result, at the end of a top-level statement's line.",
		]);
	});

	it('reports a result on anything but an expression or a declaration of one name', () => {
		expect(
			exampleProblems({
				line: 2,
				code: "const { status, body } = open(); // 404\nif (poll) {} // true\nimport 'poll'; // 1",
				isRunnable: true,
			}),
		).toStrictEqual([
			'line 2: A result comment follows an expression, or a declaration of one name.',
			'line 3: A result comment follows an expression, or a declaration of one name.',
			'line 4: A result comment follows an expression, or a declaration of one name.',
		]);
	});

	it("reports a result that isn't a value", () => {
		expect(
			exampleProblems({ line: 6, code: 'open(); // one for each ADR', isRunnable: true }),
		).toStrictEqual([
			"line 6: A result comment is a JavaScript value, and this isn't one: ')' expected.",
		]);
	});

	it('reports a result that’s more than one value', () => {
		expect(
			exampleProblems({ line: 2, code: 'open(); // 1, 2', isRunnable: true }),
		).toStrictEqual([
			'line 2: A result comment is one value: put a list in an array, as in `[1, 2]`.',
		]);
	});

	it.each([
		['before the end of an array', '[…, 1]'],
		['as a property’s value', '{ title: … }'],
		['as a property’s name', '{ …: 1 }'],
		['in a call', 'new Set([1, …])'],
		['after a spread', '[...first, …]'],
		['in an array after a spread', '[...first, [1, …]]'],
		['in an object after a spread', '[...first, { id: 1, … }]'],
	])('reports a … %s', (_, value) => {
		expect(
			exampleProblems({ line: 3, code: `open(); // ${value}`, isRunnable: true }),
		).toStrictEqual([
			'line 3: A `…` stands for the rest of an array or an object, as its last element or property, and not after a spread.',
		]);
	});

	it('reports each comment in a no-run example', () => {
		expect(
			exampleProblems({ line: 8, code: '// Opens it.\nopen(); // 1', isRunnable: false }),
		).toStrictEqual([
			'line 8: A no-run example has no result comments, since nothing would check them.',
			'line 9: A no-run example has no result comments, since nothing would check them.',
		]);
	});
});

describe('runModule', () => {
	const exports = [{ name: 'open', isType: false, isDefault: false }];

	it('checks each result with expect, filling in its … from the actual value, keeping lines', () => {
		expect(
			runModule(
				'/repo/src/poll.ts',
				1,
				{
					line: 5,
					code: lines(
						'const poll = open();',
						'open(), 1; // 1',
						'const { status } = open(\n\t2,\n); // 404',
						"await open(); // ['a…', …]",
						"poll; // { title: 'Lunch', options: [1, …], … }",
						'poll.options; // [{ id: 1, votes: [2, …] }, [3]]',
					),
					isRunnable: true,
				},
				exports,
			),
		).toBe(
			lines(
				`${runHeader} import { open } from './poll.ts'; const poll = open();`,
				"{ const __actual__ = (open(), 1); expectResult(__actual__, 'line 6').toStrictEqual(1); } // 1",
				"const { status } = open(\n\t2,\n); expectResult(status, 'line 9').toStrictEqual(404); // 404",
				"{ const __actual__ = (await open()); expectResult(__actual__, 'line 10').toStrictEqual(__restOfArray__(__actual__, ['a…'])); } // ['a…', …]",
				`{ const __actual__ = (poll); expectResult(__actual__, 'line 11').toStrictEqual(__restOfObject__(__actual__, { title: 'Lunch', options: __restOfArray__(__actual__["options"], [1]) })); } // { title: 'Lunch', options: [1, …], … }`,
				`{ const __actual__ = (poll.options); expectResult(__actual__, 'line 12').toStrictEqual([{ id: 1, votes: __restOfArray__(__actual__[0]["votes"], [2]) }, [3]]); } // [{ id: 1, votes: [2, …] }, [3]]`,
			),
		);
	});

	it('reads properties by quoted and computed keys', () => {
		expect(
			runModule(
				'/repo/src/poll.ts',
				1,
				{ line: 1, code: "open(); // { 'a b': [1, …], [key]: [2, …] }", isRunnable: true },
				exports,
			),
		).toBe(
			`${runHeader} import { open } from './poll.ts'; { const __actual__ = (open()); expectResult(__actual__, 'line 1').toStrictEqual({ 'a b': __restOfArray__(__actual__['a b'], [1]), [key]: __restOfArray__(__actual__[key], [2]) }); } // { 'a b': [1, …], [key]: [2, …] }`,
		);
	});

	it('leaves out the checks it can’t make', () => {
		expect(
			runModule(
				'/repo/src/poll.ts',
				1,
				{ line: 1, code: 'open(); // […, 1]', isRunnable: true },
				exports,
			),
		).toBe(`${runHeader} import { open } from './poll.ts'; open(); // […, 1]`);
	});
});

// A class whose instances a result comment can't write.
class Poll {
	readonly title = 'Lunch';
}

describe('restOfArray', () => {
	it.each([
		['the actual elements past those written', [1, 2, 3], [1], [1, 2, 3]],
		['those written, for a shorter array', [1], [1, 2], [1, 2]],
		['those written, for something else', '12', ['1', '2'], ['1', '2']],
	])('takes %s', (_, actual, values, expected) => {
		expect(restOfArray(actual, values)).toStrictEqual(expected);
	});

	it.each([
		['a Map', [new Map([[1, 3]])], [new Map([[1, 2]])]],
		['a Set', [new Set([2])], [new Set([1])]],
		['a class from a plain object', [new Poll()], [{ title: 'Lunch' }]],
		['undefined from missing', [{ title: undefined }], [{}]],
	])('lets toStrictEqual tell %s apart', (_, actual, values) => {
		expect(actual).not.toStrictEqual(restOfArray(actual, values));
	});
});

describe('restOfObject', () => {
	it('takes the actual properties past those written, and its class', () => {
		const poll = new Poll();
		expect(poll).toStrictEqual(restOfObject(poll, {}));
		expect(restOfObject({ id: 1, title: 'Lunch' }, { id: 2 })).toStrictEqual({
			id: 2,
			title: 'Lunch',
		});
	});

	it('keeps an object without a prototype', () => {
		const actual = Object.assign(Object.create(null) as object, { id: 1 });
		expect(actual).toStrictEqual(restOfObject(actual, { id: 1 }));
	});

	it.each([
		['something else', 'Lunch'],
		// eslint-disable-next-line unicorn/no-null -- An example's line can give null, as JSON does.
		['null', null],
	])('takes those written, for %s', (_, actual) => {
		expect(restOfObject(actual, { title: 'Lunch' })).toStrictEqual({ title: 'Lunch' });
	});

	it.each([
		['undefined from missing', { a: { b: undefined }, c: 1 }, { a: {} }],
		['a Map', { a: new Map([[1, 3]]) }, { a: new Map([[1, 2]]) }],
	])('lets toStrictEqual tell %s apart', (_, actual, properties) => {
		expect(actual).not.toStrictEqual(restOfObject(actual, properties));
	});
});

describe('examplesPlugin', () => {
	const plugin = examplesPlugin();

	it('goes before Vite’s resolver', () => {
		expect(plugin.enforce).toBe('pre');
	});

	it.each([
		'/repo/src/poll.ts',
		'/repo/src/poll.ts.example-0.ts',
		'/repo/src/poll.ts.example-1.js',
		'/repo/src/poll.ts?example=1',
	])('leaves %s to Vite', (id) => {
		expect(plugin.resolveId(id)).toBeUndefined();
		expect(plugin.load(id)).toBeUndefined();
	});

	it("serves a file's example as the module that runs it", () => {
		const directory = folder({
			'poll.js': lines(
				'/**',
				'@example',
				'```ts',
				'open();',
				'```',
				'@example',
				'```ts',
				'open(); // 1',
				'```',
				'*/',
				'export function open() { return 1; }',
			),
		});
		const id = `${path.join(directory, 'poll.js')}.example-2.ts`;
		expect(plugin.resolveId(id)).toBe(id);
		expect(plugin.load(id)).toBe(
			`${runHeader} import { open } from './poll.js'; { const __actual__ = (open()); expectResult(__actual__, 'line 8').toStrictEqual(1); } // 1`,
		);
	});

	it('throws for an example the file lacks', () => {
		const directory = folder({ 'poll.ts': 'export function open() {}' });
		const file = path.join(directory, 'poll.ts');
		expect(() => plugin.load(`${file}.example-1.ts`)).toThrow(`${file} has no example 1.`);
	});
});

describe('typeErrors', () => {
	it("reports each module's errors, by line in its example's file", () => {
		const directory = folder({
			'tsconfig.json': tsconfig(),
			'answer.ts':
				'export function answer(question: string): number { return question.length; }',
		});
		const modules = [
			{ line: 5, code: "answer('Why?'); // 4", isRunnable: true },
			{
				line: 20,
				code: "const length = answer('Why?');\nanswer(length);\nmissing();",
				isRunnable: true,
			},
		].map((example, index) => {
			return exampleModule(
				path.join(directory, 'answer.ts'),
				index + 1,
				example,
				exportsOf('export function answer() {}'),
			);
		});
		expect(typeErrors(path.join(directory, 'tsconfig.json'), modules)).toStrictEqual([
			[],
			[
				"line 21: TS2345 Argument of type 'number' is not assignable to parameter of type 'string'.",
				"line 22: TS2304 Cannot find name 'missing'.",
			],
		]);
	});

	it('reports a syntax error', () => {
		const directory = folder({ 'tsconfig.json': tsconfig(), 'answer.ts': 'export {};' });
		const module = exampleModule(
			path.join(directory, 'answer.ts'),
			1,
			{ line: 4, code: 'const poll = ;', isRunnable: true },
			[],
		);
		expect(typeErrors(path.join(directory, 'tsconfig.json'), [module])).toStrictEqual([
			['line 4: TS1109 Expression expected.'],
		]);
	});

	it("applies the tsconfig's options, but not to the imports it adds", () => {
		const directory = folder({
			'tsconfig.json': tsconfig({ noUnusedLocals: true, noUnusedParameters: true }),
			'answer.ts': 'export const answer = 42;\nexport const question = "Why?";',
		});
		const module = exampleModule(
			path.join(directory, 'answer.ts'),
			1,
			{ line: 7, code: 'process.exit(answer);', isRunnable: true },
			exportsOf('export const answer = 42;\nexport const question = "Why?";'),
		);
		expect(typeErrors(path.join(directory, 'tsconfig.json'), [module])).toStrictEqual([
			[
				"line 7: TS2591 Cannot find name 'process'. Do you need to install type definitions for node? Try `npm i --save-dev @types/node` and then add 'node' to the types field in your tsconfig.",
			],
		]);
	});

	it.each([
		['a missing extends', { extends: './missing.json' }, "missing.json'."],
		[
			'options that clash',
			{ compilerOptions: { allowImportingTsExtensions: true } },
			"Option 'allowImportingTsExtensions' can only be used when",
		],
	])('throws for %s', (_, config, message) => {
		const directory = folder({ 'tsconfig.json': JSON.stringify(config) });
		expect(() => typeErrors(path.join(directory, 'tsconfig.json'), [])).toThrow(message);
	});

	it('throws for a type package it can’t find', () => {
		const directory = folder({
			'tsconfig.json': tsconfig({ types: ['missing'] }),
			'answer.ts': 'export const answer = 42;',
		});
		const module = exampleModule(
			path.join(directory, 'answer.ts'),
			1,
			{ line: 3, code: 'answer;', isRunnable: true },
			exportsOf('export const answer = 42;'),
		);
		expect(() => typeErrors(path.join(directory, 'tsconfig.json'), [module])).toThrow(
			"Cannot find type definition file for 'missing'.",
		);
	});

	it('throws when the tsconfig is missing', () => {
		expect(() => typeErrors('/nowhere/tsconfig.json', [])).toThrow(
			"Cannot read file '/nowhere/tsconfig.json'.",
		);
	});
});

describe('documentedExamples', () => {
	it("finds the repository's examples, named by file and line, with their tsconfigs", () => {
		const examples = documentedExamples(root);
		const port = examples.find(({ name }) => name.startsWith('packages/api/src/port.ts:'));
		const versions = examples.find(({ name }) => name.startsWith('scripts/lib/versions.ts:'));
		expect(port?.tsconfig).toBe(path.join(root, 'packages/api/tsconfig.json'));
		expect(port?.module.path).toBe(path.join(root, 'packages/api/src/port.ts.example-1.ts'));
		expect(versions?.tsconfig).toBe(path.join(root, 'tsconfig.json'));
		expect(examples.filter(({ name }) => name.includes('.spec.'))).toStrictEqual([]);
	});

	it("checks a package's sources with its tsconfig.src.json, when it has one", () => {
		const example =
			'/**\nGives the answer.\n@example\n```ts\nanswer();\n```\n*/\nexport function answer() {}';
		const directory = folder({
			'packages/engine/package.json': '{}',
			'packages/engine/tsconfig.src.json': '{}',
			'packages/engine/src/answer.ts': example,
			'packages/engine/scripts/build.ts': example,
			'packages/engine/src/answer.spec.ts': example,
			'packages/api/package.json': '{}',
			'packages/api/src/answer.ts': example,
			'scripts/answer.mts': example,
		});
		expect(
			documentedExamples(directory).map(({ name, tsconfig: config, module }) => {
				return [
					name,
					path.relative(directory, config),
					path.relative(directory, module.path),
				];
			}),
		).toStrictEqual([
			['scripts/answer.mts:5', 'tsconfig.json', 'scripts/answer.mts.example-1.ts'],
			[
				'packages/api/src/answer.ts:5',
				'packages/api/tsconfig.json',
				'packages/api/src/answer.ts.example-1.ts',
			],
			[
				'packages/engine/src/answer.ts:5',
				'packages/engine/tsconfig.src.json',
				'packages/engine/src/answer.ts.example-1.ts',
			],
			[
				'packages/engine/scripts/build.ts:5',
				'packages/engine/tsconfig.json',
				'packages/engine/scripts/build.ts.example-1.ts',
			],
		]);
	});

	it('throws, naming the file and line, for an @example it can’t read', () => {
		const directory = folder({
			'packages/api/package.json': '{}',
			'packages/api/src/answer.ts':
				'/**\nGives the answer.\n@example answer();\n*/\nexport function answer() {}',
		});
		expect(() => documentedExamples(directory)).toThrow(
			'packages/api/src/answer.ts: line 3: Write each @example as one ```ts or ```ts no-run fence.',
		);
	});
});
