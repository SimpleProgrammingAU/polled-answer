// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { returnsTag } from './returns-tag.ts';

const config: Linter.Config[] = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser },
		plugins: { local: { rules: { 'returns-tag': returnsTag } } },
		rules: { 'local/returns-tag': 'error' },
	},
];

const linter = new Linter();

function problems(code: string): Linter.LintMessage[] {
	return linter.verify(`${code}\n`, config, 'fixture.ts');
}

function messageIds(code: string): string[] {
	return problems(code).map((message) => String(message.messageId));
}

/**
Wraps lines in a doc comment, in the house style.
@param lines - The comment's lines.
@returns The comment.
*/
function comment(...lines: string[]): string {
	return ['/**', ...lines, '*/'].join('\n');
}

const loads = (...tags: string[]): string => comment('Loads the things.', ...tags);

// A function of each kind, returning `type`, with `tags` in its doc comment. Only that function is
// documented, so it's the only one judged. A body returns a value, so jsdoc/require-returns-check,
// which goes by it, never disagrees.
const kinds = {
	'a function': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nfunction load(): ${type} {\n\treturn things;\n}`,
	'an exported function': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport function load(): ${type} {\n\treturn things;\n}`,
	'a default export': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport default function (): ${type} {\n\treturn things;\n}`,
	'a default arrow function': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport default (): ${type} => things;`,
	"a constant's arrow function": (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport const load = (): ${type} => things;`,
	"a later declarator's arrow function": (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport const two = 2,\n\tload = (): ${type} => things;`,
	"a later declarator's own": (type: string, ...tags: string[]) =>
		`export const two = 2,\n${loads(...tags)}\nload = (): ${type} => things;`,
	'an arrow function with `satisfies`': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport const load = ((): ${type} => things) satisfies Load;`,
	'an arrow function with `as`': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport const load = ((): ${type} => things) as Load;`,
	"a ternary's arrow function": (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport const load = ready ? (): ${type} => things : undefined;`,
	'an assigned function': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nLoader.prototype.load = function (): ${type} {\n\treturn things;\n};`,
	'a function expression': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport const load = function (): ${type} {\n\treturn things;\n};`,
	"an object's method": (type: string, ...tags: string[]) =>
		`export const loader = {\n${loads(...tags)}\nload(): ${type} {\n\treturn things;\n},\n};`,
	"an object's arrow function": (type: string, ...tags: string[]) =>
		`export const loader = {\n${loads(...tags)}\nload: (): ${type} => things,\n};`,
	"a class's method": (type: string, ...tags: string[]) =>
		`export class Loader {\n${loads(...tags)}\nload(): ${type} {\n\treturn things;\n}\n}`,
	"a class's arrow function": (type: string, ...tags: string[]) =>
		`export class Loader {\n${loads(...tags)}\nload = (): ${type} => things;\n}`,
	"a class's accessor arrow function": (type: string, ...tags: string[]) =>
		`export class Loader {\n${loads(...tags)}\naccessor load = (): ${type} => things;\n}`,
	'an abstract method': (type: string, ...tags: string[]) =>
		`export abstract class Loader {\n${loads(...tags)}\nabstract load(): ${type};\n}`,
	"a method's overload signature": (type: string, ...tags: string[]) =>
		`export class Loader {\n${loads(...tags)}\nload(): ${type};\nload(): unknown {\n\treturn things;\n}\n}`,
	"a function's overload signature": (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport function load(): ${type};\nexport function load(): unknown {\n\treturn things;\n}`,
	'a declared function': (type: string, ...tags: string[]) =>
		`${loads(...tags)}\nexport declare function load(): ${type};`,
	"an interface's method": (type: string, ...tags: string[]) =>
		`export interface Loader {\n${loads(...tags)}\nload(): ${type};\n}`,
	"an interface's call signature": (type: string, ...tags: string[]) =>
		`export interface Loader {\n${loads(...tags)}\n(): ${type};\n}`,
	"an interface's construct signature": (type: string, ...tags: string[]) =>
		`export interface Loader {\n${loads(...tags)}\nnew (): ${type};\n}`,
	"an object type's method": (type: string, ...tags: string[]) =>
		`export type Loader = {\n${loads(...tags)}\nload(): ${type};\n};`,
};
const each = Object.entries(kinds);
const method = kinds["an interface's method"];

describe('returns-tag', () => {
	it.each(each)('requires @returns on %s that returns a value', (_kind, fixture) => {
		expect(messageIds(fixture('Promise<number>'))).toEqual(['missing']);
		expect(messageIds(fixture('Promise<number>', '@returns How many.'))).toEqual([]);
	});

	it.each(each)('rejects @returns on %s that returns nothing', (_kind, fixture) => {
		expect(messageIds(fixture('Promise<void>', '@returns Nothing.'))).toEqual(['nothing']);
		expect(messageIds(fixture('Promise<void>'))).toEqual([]);
	});

	it.each([
		'void',
		'undefined',
		'never',
		'Promise<void>',
		'Promise<undefined>',
		'Promise<never>',
		'PromiseLike<void>',
		'globalThis.Promise<void>',
		'globalThis.PromiseLike<void>',
		'Promise<PromiseLike<void>>',
		'void | undefined',
		'void | Promise<void>',
		'Promise<void> | void',
		'Promise<void | undefined>',
		'asserts value is string',
		'asserts value',
		'asserts this is Loaded',
	])('counts %s as nothing', (type) => {
		expect(messageIds(method(type, '@returns Nothing.'))).toEqual(['nothing']);
		expect(messageIds(method(type))).toEqual([]);
	});

	it.each([
		'number',
		'Promise<number>',
		'Promise<void | number>',
		'void | number',
		'Promise<void>[]',
		'Generator<number>',
		'AsyncGenerator<void>',
		'Thenable<void>',
		'Nothing',
		'other.Promise<void>',
		'Promise',
		'null',
		'unknown',
		'this',
		'value is string',
	])('counts %s as a value', (type) => {
		expect(messageIds(method(type))).toEqual(['missing']);
		expect(messageIds(method(type, '@returns Something.'))).toEqual([]);
	});

	// The disagreement that jsdoc's rules have, which go by a body's `return` statements when there is
	// one and by the return type when there isn't.
	it.each([
		[
			'an overload signature and its implementation',
			`${loads()}\nexport function load(): Promise<void>;\n${loads()}\nexport function load(): Promise<void> {\n\treturn things;\n}`,
		],
		[
			"an interface's method and the class's that implements it",
			`export interface Loader {\n${loads()}\nload(): Promise<void>;\n}\nexport class FileLoader implements Loader {\n${loads()}\nload(): Promise<void> {\n\treturn things;\n}\n}`,
		],
	])('agrees on %s that return nothing', (_kind, code) => {
		expect(messageIds(code)).toEqual([]);
	});

	it.each([
		["an interface's", 'export interface Loader {', 'get ready(): Promise<void>;', '}'],
		["an object type's", 'export type Loader = {', 'get ready(): Promise<void>;', '};'],
		[
			'an abstract',
			'export abstract class Loader {',
			'abstract get ready(): Promise<void>;',
			'}',
		],
		[
			"a class's",
			'export class Loader {',
			'get ready(): Promise<void> {\n\treturn things;\n}',
			'}',
		],
		["an untyped class's", 'export class Loader {', 'get ready() {\n\treturn things;\n}', '}'],
		["an object's", 'export const loader = {', 'get ready() {\n\treturn things;\n},', '};'],
	])('requires @returns on %s getter, whatever it returns', (_kind, open, getter, close) => {
		const fixture = (...tags: string[]): string => {
			return [open, comment('Settles once loading can start.', ...tags), getter, close].join(
				'\n',
			);
		};
		expect(messageIds(fixture())).toEqual(['getter']);
		expect(messageIds(fixture('@returns A promise that settles then.'))).toEqual([]);
	});

	it.each([
		["an interface's", 'export interface Box {', 'set value(value: number);', '}'],
		["an object type's", 'export type Box = {', 'set value(value: number);', '};'],
		['an abstract', 'export abstract class Box {', 'abstract set value(value: number);', '}'],
		[
			"a class's",
			'export class Box {',
			'set value(value: number) {\n\tthis.held = value;\n}',
			'}',
		],
		[
			"an object's",
			'export const box = {',
			'set value(value: number) {\n\tthis.held = value;\n},',
			'};',
		],
	])('rejects @returns on %s setter', (_kind, open, setter, close) => {
		const fixture = (...tags: string[]): string =>
			[open, comment('Replaces the value.', ...tags), setter, close].join('\n');
		expect(messageIds(fixture('@returns The box.'))).toEqual(['setter']);
		expect(messageIds(fixture())).toEqual([]);
	});

	it.each([
		['a function without a return type', 'export function load() {\n\treturn things;\n}'],
		['an arrow function without a return type', 'export const load = () => things;'],
	])('leaves %s to jsdoc', (_kind, code) => {
		expect(messageIds(`${loads()}\n${code}`)).toEqual([]);
		expect(messageIds(`${loads('@returns The things.')}\n${code}`)).toEqual([]);
	});

	it.each([
		['a constructor', 'constructor() {}'],
		["a constructor's overload signature", 'constructor();\nconstructor(value?: number) {}'],
	])('rejects @returns on %s', (_kind, constructor) => {
		const fixture = (...tags: string[]): string =>
			`export class Box {\n${comment('Makes a box.', ...tags)}\n${constructor}\n}`;
		expect(messageIds(fixture('@returns The box.'))).toEqual(['constructor']);
		expect(messageIds(fixture())).toEqual([]);
	});

	it('says why a constructor takes no @returns', () => {
		const [problem] = problems(
			`export class Box {\n${comment('Makes a box.', '@returns The box.')}\nconstructor() {}\n}`,
		);
		expect(problem?.message).toBe(
			"Leave out `@returns`: a constructor's class documents what it makes.",
		);
	});

	// jsdoc/require-returns-check reports a second @returns on a function with a body, and on a
	// `declare`d one.
	it.each([
		["an interface's method", method('number', '@returns One.', '@returns Two.'), ['extra']],
		[
			'an abstract method',
			kinds['an abstract method']('number', '@returns One.', '@returns Two.'),
			['extra'],
		],
		[
			"an interface's getter",
			`export interface Box {\n${comment('The value.', '@returns One.', '@returns Two.', '@returns Three.')}\nget value(): number;\n}`,
			['extra', 'extra'],
		],
		[
			'a function with a body',
			kinds['an exported function']('number', '@returns One.', '@returns Two.'),
			[],
		],
		[
			'a declared function',
			kinds['a declared function']('number', '@returns One.', '@returns Two.'),
			[],
		],
	])('reports each @returns after the first on %s', (_kind, code, expected) => {
		expect(messageIds(code)).toEqual(expected);
	});

	it('reports a second @returns at its line', () => {
		const [problem] = problems(method('number', '@returns One.', '@returns Two.'));
		expect(problem).toMatchObject({ line: 5, message: 'Write `@returns` once.' });
	});

	it.each([
		['an undocumented function', 'export function load(): number {}'],
		[
			"an undocumented abstract method, by its class's doc comment",
			`${loads('@returns Nothing.')}\nexport abstract class Loader {\n\tabstract load(): void;\n}`,
		],
		[
			"an undocumented class method, by its class's doc comment",
			`${loads()}\nexport class Loader {\n\tload(): number {\n\t\treturn 1;\n\t}\n}`,
		],
		['a line comment', '// @returns Nothing.\nexport function load(): void {}'],
	])('judges no doc comment for %s', (_kind, code) => {
		expect(messageIds(code)).toEqual([]);
	});

	it('finds the doc comment past a line comment, as jsdoc and TypeDoc do', () => {
		expect(
			messageIds(
				`${loads()}\n// A note that isn't documentation.\nexport function load(): number {}`,
			),
		).toEqual(['missing']);
	});

	it.each([
		['a code fence', loads('@example', '```ts', '@returns', '```')],
		['inline text', loads('Unlike `@returns` here.')],
	])('reads no @returns in %s', (_kind, documentation) => {
		expect(messageIds(`${documentation}\nexport function load(): number {}`)).toEqual([
			'missing',
		]);
	});

	it('reads @returns behind `*` prefixes', () => {
		expect(
			messageIds(
				'/**\n * Loads one.\n * @returns One.\n */\nexport function load(): number {\n\treturn 1;\n}',
			),
		).toEqual([]);
	});

	it('reports a missing @returns at the doc comment', () => {
		const [problem] = problems(`const two = 2;\n${loads()}\nexport function load(): number {}`);
		expect(problem).toMatchObject({
			line: 2,
			endLine: 4,
			message: 'Add `@returns`: the function returns a value.',
		});
	});

	it('reports each unwanted @returns at its line, naming the type', () => {
		const reported = problems(
			`${loads('@returns Nothing.', '@returns Still nothing.')}\nexport function load(): Promise<void> {\n\treturn things;\n}`,
		);
		expect(reported.map(({ line, message }) => ({ line, message }))).toEqual([
			{
				line: 3,
				message: 'Leave out `@returns`: the function returns nothing (`Promise<void>`).',
			},
			{
				line: 4,
				message: 'Leave out `@returns`: the function returns nothing (`Promise<void>`).',
			},
		]);
	});

	it.each([
		[
			'getter',
			`${comment('The value.')}\nget value(): number;`,
			"Add `@returns`: a getter returns its property's value.",
		],
		[
			'setter',
			`${comment('Replaces the value.', '@returns The box.')}\nset value(value: number);`,
			'Leave out `@returns`: a setter returns nothing.',
		],
	])('says why a %s is different', (_kind, member, message) => {
		const [problem] = problems(`export interface Box {\n${member}\n}`);
		expect(problem?.message).toBe(message);
	});
});

describe('returns-tag, on Windows line endings', () => {
	it('finds the tags in a file saved with them', () => {
		const code = `${loads('@returns The things.')}\nfunction load(): string[] {\n\treturn things;\n}`;
		expect(messageIds(code.replaceAll('\n', '\r\n'))).toEqual([]);
	});
});
