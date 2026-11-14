// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';

import {
	checkExamples,
	examplesPlugin,
	exampleTagsIn,
	exportsOf,
	fenceProblem,
	restOfArray,
	restOfObject,
	type Verdict,
} from './examples.ts';
import { toPosix } from './workspace.ts';

// What every module that runs an example starts with.
const runHeader = `import { expect as expectResult } from 'vitest'; import { restOfArray as __restOfArray__, restOfObject as __restOfObject__ } from ${JSON.stringify(path.join(import.meta.dirname, 'examples.ts'))};`;

function lines(...text: string[]): string {
	return text.join('\n');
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

// A temporary repository holding these files, and a `packages` folder.
function workspace(files: Readonly<Record<string, string>>): string {
	const directory = mkdtempSync(path.join(tmpdir(), 'examples-'));
	mkdirSync(path.join(directory, 'packages'));
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
		writeFileSync(path.join(directory, file), text);
	}
	return directory;
}

// A temporary repository, removed when the test ends.
function folder(files: Readonly<Record<string, string>>): string {
	const directory = workspace(files);
	onTestFinished(() => {
		rmSync(directory, { recursive: true });
	});
	return directory;
}

// Checks the examples in a temporary repository of these files, with a small tsconfig for its
// tooling, before a block's tests, and removes it after them. Each block checks once, so it builds
// one program. It gives a verdict by its name, and every verdict's name.
function checked(files: Readonly<Record<string, string>>): {
	readonly verdict: (name: string) => Verdict;
	readonly names: () => string[];
} {
	let directory = '';
	let verdicts: Verdict[] = [];
	beforeAll(async () => {
		directory = workspace({ 'tsconfig.json': tsconfig(), ...files });
		verdicts = await checkExamples(directory);
	});
	afterAll(() => {
		rmSync(directory, { recursive: true });
	});
	const names = (): string[] => verdicts.map(({ name }) => name);
	return {
		verdict: (name) => {
			const verdict = verdicts.find((found) => found.name === name);
			if (verdict === undefined) {
				throw new Error(`No ${name}, only ${names().join(', ')}.`);
			}
			return verdict;
		},
		names,
	};
}

// What the examples here use.
const exported = lines(
	'export function open(...values: unknown[]): any { return values.at(-1); }',
	"export const poll: any = { title: 'Lunch', options: [1, 2] };",
	'export const first: any[] = [1];',
	"export const key = 'k';",
	"export class Poll { readonly title = 'Lunch'; }",
);

// A module with one example of this code, which starts on line 5, then what the examples use.
function documented(code: string, fence = '```ts'): string {
	return lines('/**', 'Opens a poll.', '@example', fence, code, '```', '*/', exported);
}

// Each case's example, in a file of its own in `scripts`, named after the case.
function filesOf(cases: Readonly<Record<string, string>>, prefix = ''): Record<string, string> {
	const files: Record<string, string> = {};
	for (const [name, code] of Object.entries(cases)) {
		files[`scripts/${prefix}${name}.ts`] = documented(code);
	}
	return files;
}

// What's wrong with an example that a type check wouldn't catch.
function ownProblems({ problems }: Verdict): string[] {
	return problems.filter((problem) => !/^line \d+: TS\d+ /v.test(problem));
}

describe('checkExamples: fences', () => {
	const { verdict, names } = checked({
		'scripts/poll.ts': lines(
			'/**',
			'Opens a poll.',
			'@example',
			'```ts',
			'open(1); // 1',
			'```',
			'@example',
			'```js',
			'open(2);',
			'```',
			'*/',
			'export function open(value: unknown): unknown { return value; }',
			'export class Poll {',
			'\t/**',
			'\tCloses it.',
			'\t@example',
			'```ts',
			'new Poll().close(); // 3',
			'```',
			'\t*/',
			'\tclose(): number { return 3; }',
			'}',
		),
		'scripts/none.ts': lines(
			'/*',
			'@example',
			'```ts',
			'missing();',
			'```',
			'*/',
			'export const text = `',
			'@example',
			'```ts',
			'missing();',
			'```',
			'`;',
			'/**',
			'See @example',
			'```ts',
			'missing();',
			'```',
			'@examples',
			'```ts',
			'missing();',
			'```',
			'*/',
			'export const other = 1;',
		),
	});

	it('finds each example, a member’s included, named by the line its code starts on', async () => {
		expect(verdict('scripts/poll.ts:5').problems).toStrictEqual([]);
		expect(verdict('scripts/poll.ts:18').problems).toStrictEqual([]);
		await verdict('scripts/poll.ts:5').run?.();
		// Lint numbers only the fences it accepts, so the member's example is its file's second.
		await verdict('scripts/poll.ts:18').run?.();
	});

	it('names a tag that isn’t one fence by its line, and checks the file’s other examples', () => {
		expect(verdict('scripts/poll.ts:7')).toStrictEqual({
			name: 'scripts/poll.ts:7',
			problems: [`line 7: ${fenceProblem}`],
			run: undefined,
		});
	});

	it('finds none outside a doc comment, after a tag that doesn’t start its line, or in a longer tag', () => {
		expect(names().filter((name) => name.startsWith('scripts/none.ts:'))).toStrictEqual([]);
	});
});

// Each example's code, by the name of its file, all checked in one repository.
const problemCases = {
	declare: lines(
		'const count = 1;',
		'declare const app: object;',
		'declare function scan(text: string): void;',
		"declare module 'poll' {}",
		'scan(String(count));',
	),
	'result-line': 'open(); // 1',
	'result-declaration': 'const { status } = open(); // 404',
	'result-lines': 'open(\n\t1,\n); // 1',
	'result-await': 'await open(); // undefined',
	'rest-in-string': "open(); // 'and so on…'",
	'rest-array': 'open(); // [1, …]',
	'rest-object': "open(); // { title: 'Lunch', … }",
	'rest-nested': 'open(); // [{ options: [1, …], … }, …]',
	'rest-alone': 'open(); // […]',
	'rest-keys': "open(); // { title: [1, …], 'a b': { id: 1, … }, [key]: [2, …], 3: [4, …] }",
	'spread-without-rest': 'open(); // [...first, 2, { id: 1 }]',
	'spread-property': "open(); // { ...poll, title: 'Lunch', … }",
	'rest-in-template-or-regex': 'open(); // [`a${1}…`, /a…/]',
	comma: 'open(), 2; // 2',
	comments: lines(
		'// Opens it.',
		'open();',
		'if (poll) {',
		'\topen(); // 1',
		'}',
		'open(',
		'\t// the poll',
		'\tpoll,',
		');',
	),
	'not-expression': lines(
		'const { status, body } = open(); // 404',
		'if (poll) {} // true',
		"import 'poll'; // 1",
	),
	'not-value': 'open(); // one for each ADR',
	'two-values': 'open(); // 1, 2',
	'rest-before-end': 'open(); // […, 1]',
	'rest-as-value': 'open(); // { title: … }',
	'rest-as-name': 'open(); // { …: 1 }',
	'rest-in-call': 'open(); // new Set([1, …])',
	'rest-after-spread': 'open(); // [...first, …]',
	'array-after-spread': 'open(); // [...first, [1, …]]',
	'object-after-spread': 'open(); // [...first, { id: 1, … }]',
};

describe('checkExamples: what a type check wouldn’t catch', () => {
	const { verdict } = checked({
		...filesOf(problemCases),
		'scripts/no-run.ts': documented('open();', '```ts no-run'),
		'scripts/no-run-comments.ts': documented('// Opens it.\nopen(); // 1', '```ts no-run'),
	});
	const problems = (name: string): string[] => ownProblems(verdict(`scripts/${name}.ts:5`));

	it('reports each declare, by line', () => {
		const declares = 'An example declares nothing: build or import what it uses.';
		expect(problems('declare')).toStrictEqual([
			`line 6: ${declares}`,
			`line 7: ${declares}`,
			`line 8: ${declares}`,
		]);
	});

	it.each([
		['the end of a top-level line', 'result-line'],
		['a declaration of one name', 'result-declaration'],
		['a statement over several lines', 'result-lines'],
		['an await', 'result-await'],
		['a … in a string', 'rest-in-string'],
		['a … ending an array', 'rest-array'],
		['a … ending an object', 'rest-object'],
		['… ending nested arrays and objects', 'rest-nested'],
		['… alone', 'rest-alone'],
		['… under named, quoted and computed keys', 'rest-keys'],
		['a spread with no … after it', 'spread-without-rest'],
		['a spread property', 'spread-property'],
		['… in a template or a regex', 'rest-in-template-or-regex'],
		['a comma expression', 'comma'],
	])('accepts a result comment at %s', (_, name) => {
		expect(problems(name)).toStrictEqual([]);
	});

	it('accepts a no-run example without comments', () => {
		expect(problems('no-run')).toStrictEqual([]);
	});

	it("reports a comment that isn't a result", () => {
		const comment =
			"A comment in an example is a result, at the end of a top-level statement's line.";
		expect(problems('comments')).toStrictEqual([
			`line 5: ${comment}`,
			`line 8: ${comment}`,
			`line 11: ${comment}`,
		]);
	});

	it('reports a result on anything but an expression or a declaration of one name', () => {
		const result = 'A result comment follows an expression, or a declaration of one name.';
		expect(problems('not-expression')).toStrictEqual([
			`line 5: ${result}`,
			`line 6: ${result}`,
			`line 7: ${result}`,
		]);
	});

	it("reports a result that isn't a value", () => {
		expect(problems('not-value')).toStrictEqual([
			"line 5: A result comment is a JavaScript value, and this isn't one: ')' expected.",
		]);
	});

	it('reports a result that’s more than one value', () => {
		expect(problems('two-values')).toStrictEqual([
			'line 5: A result comment is one value: put a list in an array, as in `[1, 2]`.',
		]);
	});

	it.each([
		['before the end of an array', 'rest-before-end'],
		['as a property’s value', 'rest-as-value'],
		['as a property’s name', 'rest-as-name'],
		['in a call', 'rest-in-call'],
		['after a spread', 'rest-after-spread'],
		['in an array after a spread', 'array-after-spread'],
		['in an object after a spread', 'object-after-spread'],
	])('reports a … %s', (_, name) => {
		expect(problems(name)).toStrictEqual([
			'line 5: A `…` stands for the rest of an array or an object, as its last element or property, and not after a spread.',
		]);
	});

	it('reports each comment in a no-run example', () => {
		const comment = 'A no-run example has no result comments, since nothing would check them.';
		expect(problems('no-run-comments')).toStrictEqual([
			`line 5: ${comment}`,
			`line 6: ${comment}`,
		]);
	});
});

// Each example's code, by the name of its file, all checked and run in one repository.
const passing = {
	value: 'open(1); // 1',
	declaration: "const { title } = open({ title: 'Lunch' }); // 'Lunch'",
	lines: 'open(\n\t2,\n); // 2',
	await: 'await Promise.resolve(open(5)); // 5',
	'rest-array': 'open([1, 2, 3]); // [1, …]',
	'rest-object': "open({ id: 1, title: 'Lunch' }); // { id: 1, … }",
	'rest-nested': 'open([{ id: 1, options: [1, 2] }, 3]); // [{ options: [1, …], … }, …]',
	'rest-class': 'open(new Poll()); // { … }',
	keys: "open({ 'a b': [1, 2], k: [2, 3], 3: [4, 5] }); // { 'a b': [1, …], [key]: [2, …], 3: [4, …] }",
	comma: 'open(), 2; // 2',
	several: lines(
		"const lunch = open({ title: 'Lunch' });",
		'open(1), 2; // 2',
		'const { title } = open(',
		"\t{ title: 'Tea' },",
		"); // 'Tea'",
		"lunch; // { title: 'Lunch' }",
	),
};
const failing = {
	value: 'open(2); // 1',
	declaration: 'const total = open(3); // 4',
	map: 'open([new Map([[1, 3]])]); // [new Map([[1, 2]]), …]',
	set: 'open(new Set([2])); // new Set([1])',
	class: "open([new Poll()]); // [{ title: 'Lunch' }]",
	'undefined-from-missing': 'open([{ title: undefined }]); // [{}, …]',
};

describe('checkExamples: runs', () => {
	const { verdict } = checked({
		...filesOf(passing),
		...filesOf(failing, 'failing-'),
		// Lint reads each line without its indent, which would change the string.
		'scripts/as-written.ts': documented(
			lines('const text = `a', '\tb`;', String.raw`text; // 'a\n\tb'`),
		),
		'scripts/no-run.ts': documented('open(1);', '```ts no-run'),
		'scripts/unchecked.ts': documented('open(1); // […, 1]'),
		'scripts/failing-later.ts': documented(
			lines(
				"const lunch = open({ title: 'Lunch' });",
				'open(1), 2; // 2',
				'const { title } = open(',
				"\t{ title: 'Tea' },",
				"); // 'Tea'",
				"lunch; // { title: 'Tea' }",
			),
		),
	});

	it.each(Object.keys(passing))('runs %s and checks its result', async (name) => {
		const { problems, run } = verdict(`scripts/${name}.ts:5`);
		expect(problems).toStrictEqual([]);
		await run?.();
	});

	it.each(Object.keys(failing))('fails %s, naming its line', async (name) => {
		const { problems, run } = verdict(`scripts/failing-${name}.ts:5`);
		expect(problems).toStrictEqual([]);
		await expect(run?.()).rejects.toThrow('line 5');
	});

	it('checks each of several results, naming the line of the one that fails', async () => {
		const { problems, run } = verdict('scripts/failing-later.ts:5');
		expect(problems).toStrictEqual([]);
		await expect(run?.()).rejects.toThrow('line 10');
	});

	it('runs the code as its file has it, its indent included', async () => {
		await verdict('scripts/as-written.ts:5').run?.();
	});

	it("doesn't run an example with problems, since a result might go unchecked", async () => {
		const { problems, run } = verdict('scripts/unchecked.ts:5');
		expect(problems).toHaveLength(1);
		await expect(run?.()).rejects.toThrow(
			`scripts/unchecked.ts:5 doesn't run until its problems are fixed:\n${problems.join('\n')}`,
		);
	});

	it('has no run for a no-run example', () => {
		expect(verdict('scripts/no-run.ts:5')).toStrictEqual({
			name: 'scripts/no-run.ts:5',
			problems: [],
			run: undefined,
		});
	});
});

describe('checkExamples: imports', () => {
	const { verdict } = checked({
		'scripts/poll.mts': lines(
			'/**',
			'Opens a poll.',
			'@example',
			'```ts',
			"const poll: Poll = { title: 'Lunch' };",
			'const choice: Choice = poll.title;',
			'open() + close(); // 3',
			'```',
			'*/',
			'export function open(): number { return 1; }',
			'export interface Poll { readonly title: string }',
			'export type Choice = string;',
			'export default function close(): number { return 2; }',
		),
		'scripts/main.ts': lines(
			'/**',
			'Adds.',
			'@example',
			'```ts',
			'const two = 1 + 1;',
			'two; // 2',
			'```',
			'*/',
			'export {};',
		),
	});

	it.each(['scripts/poll.mts:5', 'scripts/main.ts:5'])(
		'gives %s every value, type and default its module exports',
		async (name) => {
			const { problems, run } = verdict(name);
			expect(problems).toStrictEqual([]);
			await run?.();
		},
	);
});

describe('checkExamples: type errors', () => {
	const { verdict } = checked({
		'scripts/answer.ts': lines(
			'/**',
			'Answers.',
			'@example',
			'```ts',
			"answer('Why?'); // 4",
			'```',
			'@example',
			'```ts',
			"const length = answer('Why?');",
			'answer(length);',
			'missing();',
			'```',
			'*/',
			'export function answer(question: string): number { return question.length; }',
		),
		'scripts/syntax.ts': documented('const poll = ;'),
		'scripts/order.ts': documented('declare const app: object;\nmissing();'),
	});

	it("reports each error, by line in its example's file", () => {
		expect(verdict('scripts/answer.ts:5').problems).toStrictEqual([]);
		expect(verdict('scripts/answer.ts:9').problems).toStrictEqual([
			"line 10: TS2345 Argument of type 'number' is not assignable to parameter of type 'string'.",
			"line 11: TS2304 Cannot find name 'missing'.",
		]);
	});

	it('reports a syntax error', () => {
		expect(verdict('scripts/syntax.ts:5').problems).toStrictEqual([
			'line 5: TS1109 Expression expected.',
		]);
	});

	it('lists what a type check wouldn’t catch before the type errors', () => {
		expect(verdict('scripts/order.ts:5').problems).toStrictEqual([
			'line 5: An example declares nothing: build or import what it uses.',
			"line 6: TS2304 Cannot find name 'missing'.",
		]);
	});

	it("applies the tsconfig's options, but not to the imports it adds", async () => {
		const directory = folder({
			'tsconfig.json': tsconfig({ noUnusedLocals: true, noUnusedParameters: true }),
			'scripts/answer.ts': lines(
				'/**',
				'Answers.',
				'@example',
				'```ts no-run',
				'process.exit(answer);',
				'```',
				'*/',
				'export const answer = 42;',
				"export const question = 'Why?';",
			),
		});
		const [verdict] = await checkExamples(directory);
		expect(verdict?.problems).toStrictEqual([
			"line 5: TS2591 Cannot find name 'process'. Do you need to install type definitions for node? Try `npm i --save-dev @types/node` and then add 'node' to the types field in your tsconfig.",
		]);
	});

	it.each([
		['a missing extends', JSON.stringify({ extends: './missing.json' }), "missing.json'."],
		[
			'options that clash',
			JSON.stringify({ compilerOptions: { allowImportingTsExtensions: true } }),
			"Option 'allowImportingTsExtensions' can only be used when",
		],
		[
			'a type package it can’t find',
			tsconfig({ types: ['missing'] }),
			"Cannot find type definition file for 'missing'.",
		],
	])('rejects for %s', async (_, config, message) => {
		const directory = folder({
			'tsconfig.json': config,
			'scripts/answer.ts': documented('open();'),
		});
		await expect(checkExamples(directory)).rejects.toThrow(message);
	});

	it('rejects when the tsconfig is missing', async () => {
		const directory = folder({ 'scripts/answer.ts': documented('open();') });
		await expect(checkExamples(directory)).rejects.toThrow(
			`Cannot read file '${toPosix(path.join(directory, 'tsconfig.json'))}'.`,
		);
	});
});

describe('checkExamples: layout', () => {
	// Only a strict tsconfig rejects an implicit any, so each file's error shows which one checked it.
	const example = documented('const same = (value) => value;');
	const { verdict } = checked({
		'packages/engine/package.json': '{}',
		'packages/engine/tsconfig.json': tsconfig({ strict: false }),
		'packages/engine/tsconfig.src.json': tsconfig(),
		'packages/engine/src/answer.ts': example,
		'packages/engine/scripts/build.ts': example,
		'scripts/answer.mts': example,
	});
	const implicitAny = "line 5: TS7006 Parameter 'value' implicitly has an 'any' type.";

	it.each([
		['scripts/answer.mts:5', 'the root’s tsconfig', [implicitAny]],
		['packages/engine/src/answer.ts:5', 'its package’s tsconfig.src.json', [implicitAny]],
		['packages/engine/scripts/build.ts:5', 'its package’s tsconfig.json', []],
	])("checks %s with %s, as the workspace's layout says", (name, _, problems) => {
		expect(verdict(name).problems).toStrictEqual(problems);
	});
});

describe('exampleTagsIn', () => {
	it('reads an example from a comment saved with Windows line endings', () => {
		const comment = '/**\n@example\n```ts\nanswer(); // 42\n```\n*/';
		const [tag] = exampleTagsIn(comment.replaceAll('\n', '\r\n'));
		expect(tag?.example).toMatchObject({ code: 'answer(); // 42', isRunnable: true });
		expect(exampleTagsIn(comment.replaceAll('\n', '\r\n'))).toEqual(exampleTagsIn(comment));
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
		'/repo/src/poll.ts/0_jsdoc-example.ts',
		'/repo/src/poll.ts/1_jsdoc-example.js',
		'/repo/src/poll.ts.example-1.ts',
		'/repo/src/poll.ts?example=1',
	])('leaves %s to Vite', (id) => {
		expect(plugin.resolveId(id)).toBeUndefined();
		expect(plugin.load(id)).toBeUndefined();
	});

	// Vite calls the plugin in Vitest's main process, which coverage doesn't see, so it's called here.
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
		// With `/`, as the check names an example's module.
		const id = toPosix(path.join(directory, 'poll.js', '2_jsdoc-example.ts'));
		expect(plugin.resolveId(id)).toBe(id);
		expect(plugin.load(id)).toBe(
			`${runHeader} import { open } from '../poll.js'; { const __actual__ = (open()); expectResult(__actual__, 'line 8').toStrictEqual(1); } // 1`,
		);
	});

	it('throws for an example the file lacks', () => {
		const directory = folder({ 'poll.ts': 'export function open() {}' });
		const file = toPosix(path.join(directory, 'poll.ts'));
		expect(() => plugin.load(`${file}/1_jsdoc-example.ts`)).toThrow(
			`${file} has no example 1.`,
		);
	});
});
