// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// One table of code and the nodes in it that are a package's API, checked four ways: by eslint/package-api.ts's selectors, by what jsdoc/require-jsdoc reports undocumented through the repository's config, by where local/version-tags accepts a version tag, and by the names exportsOf (scripts/lib/examples.ts) finds.

import path from 'node:path';

import { ESLint, Linter, type Rule } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { exportsOf } from '../scripts/lib/examples.ts';
import { apiDeclarations, apiMembers } from './package-api.ts';
import { versionTags } from './version-tags.ts';

const root = path.resolve(import.meta.dirname, '..');
const linter = new Linter();

// The repository's own config with only jsdoc/require-jsdoc, as in documentation-comments.spec.ts.
const eslint = new ESLint({
	cwd: root,
	overrideConfigFile: true,
	overrideConfig: [...config, { languageOptions: { parserOptions: { projectService: false } } }],
	ruleFilter: ({ ruleId }) => ruleId === 'jsdoc/require-jsdoc',
});

/** A node, read only as far as naming it needs. */
interface Node {
	readonly type: string;
	readonly parent?: Node | null;
	readonly key?: Node;
	readonly value?: unknown;
	readonly name?: string;
	readonly id?: Node | null;
	readonly declaration?: Node | null;
	readonly declarations?: readonly Node[];
	readonly properties?: readonly Node[];
	readonly specifiers?: readonly { readonly exported: Node }[];
}

/** A node a doc comment could document, and where it starts. */
interface Candidate {
	readonly name: string;
	/** Its line, from 1. */
	readonly line: number;
	/** Its column, from 0. */
	readonly column: number;
	/** Its offset in the code. */
	readonly offset: number;
}

/** What a fixture holds, read with the module's selectors. */
interface Reading {
	/** Every node a doc comment could document, in order. */
	readonly candidates: readonly Candidate[];
	/** The names of those the selectors match, in order. */
	readonly api: readonly string[];
	/** The names an import of every export would bring in: its declarations' and export lists'. */
	readonly exported: readonly string[];
}

// Every node a doc comment could document: a statement, a namespace's statement, a class's or
// interface's member, a type literal's member, or an object literal's property.
const candidate = [
	'Program > *',
	'TSModuleBlock > *',
	'ClassBody > *',
	'TSInterfaceBody > *',
	'TSTypeLiteral > *',
	'ObjectExpression > Property',
].join(', ');
const api = [...apiDeclarations, ...apiMembers].join(', ');

// A member's name: its key, with `#` for a private name.
function keyName(key: Node | undefined): string {
	const prefix = key?.type === 'PrivateIdentifier' ? '#' : '';
	return `${prefix}${String(key?.name ?? key?.value)}`;
}

// The names a declaration binds: its own, or its variables', or a destructured object's.
function namesOf(declaration: Node): string[] {
	const ids =
		declaration.type === 'VariableDeclaration'
			? (declaration.declarations ?? []).map(({ id }) => id)
			: [declaration.id];
	return ids.flatMap((id) => {
		return id?.type === 'ObjectPattern'
			? (id.properties ?? []).map(({ value }) => String((value as Node).name))
			: [String(id?.name)];
	});
}

// A top-level statement's name: what it declares, or the names an export list exports.
function statementName(statement: Node): string {
	const { type, declaration, specifiers = [] } = statement;
	if (type === 'ExportDefaultDeclaration') {
		return declaration?.id?.name ?? 'default';
	}
	const listed = specifiers.map(({ exported }) => String(exported.name));
	return !declaration && type === 'ExportNamedDeclaration'
		? `export { ${listed.join(', ')} }`
		: namesOf(declaration ?? statement).join(', ');
}

function isCandidate(node: Node): boolean {
	const parent = node.parent?.type;
	return (
		parent === 'Program' ||
		parent === 'TSModuleBlock' ||
		parent === 'ClassBody' ||
		parent === 'TSInterfaceBody' ||
		parent === 'TSTypeLiteral' ||
		(node.type === 'Property' && parent === 'ObjectExpression')
	);
}

/**
Names a candidate by its path from its top-level statement, as in `Direction.up`, `Box[index]`,
`Box()`, `new Box()` and `Doubler.#secret`.
@param node - The candidate.
@returns Its name.
*/
function nameOf(node: Node): string {
	if (node.parent?.type === 'Program') {
		return statementName(node);
	}
	let owner = node.parent;
	while (owner && !isCandidate(owner)) {
		owner = owner.parent;
	}
	const ownerName = owner ? nameOf(owner) : '?';
	if (node.parent?.type === 'TSModuleBlock') {
		return `${ownerName}.${statementName(node)}`;
	}
	switch (node.type) {
		case 'TSIndexSignature': {
			return `${ownerName}[index]`;
		}
		case 'TSCallSignatureDeclaration': {
			return `${ownerName}()`;
		}
		case 'TSConstructSignatureDeclaration': {
			return `new ${ownerName}()`;
		}
		case 'StaticBlock': {
			return `${ownerName}.static`;
		}
		default: {
			return `${ownerName}.${keyName(node.key)}`;
		}
	}
}

/**
Reads a fixture: its candidates, which of them the module's selectors match, and the names its
exports would bring in.
@param code - The fixture.
@returns What it holds.
*/
function read(code: string): Reading {
	const candidates: Candidate[] = [];
	const matched: string[] = [];
	const exported: string[] = [];
	const recorder: Rule.RuleModule = {
		create: (context) => {
			return {
				[candidate](node: Rule.Node) {
					const { start } = context.sourceCode.getLoc(node);
					const [offset] = context.sourceCode.getRange(node);
					const named = node as unknown as Node;
					candidates.push({ name: nameOf(named), ...start, offset });
					const { type, declaration, specifiers = [] } = named;
					if (type === 'ExportNamedDeclaration' && !declaration) {
						exported.push(...specifiers.map(({ exported: name }) => String(name.name)));
					}
				},
				[api](node: Rule.Node) {
					const statement = node as unknown as Node;
					matched.push(nameOf(statement));
					if (statement.parent?.type === 'Program') {
						exported.push(
							...statementName(statement)
								.split(', ')
								.filter((name) => name !== 'default'),
						);
					}
				},
			};
		},
	};
	const messages = linter.verify(
		code,
		[
			{
				files: ['**/*.ts'],
				languageOptions: { parser: ts.parser },
				plugins: { spec: { rules: { recorder } } },
				rules: { 'spec/recorder': 'error' },
			},
		],
		'fixture.ts',
	);
	expect(messages).toEqual([]);
	return { candidates, api: matched, exported: [...new Set(exported)] };
}

function lines(...code: string[]): string {
	return code.join('\n');
}

// Each fixture, and the nodes in it that are the package's API, named as nameOf names them.
const table: [description: string, code: string, api: string[]][] = [
	// Declarations
	[
		'a function',
		'export function double(value: number): number { return value * 2; }',
		['double'],
	],
	['a declared function', 'export declare function double(value: number): number;', ['double']],
	['a class', 'export class Doubler {}', ['Doubler']],
	['an interface', 'export interface Doubled {}', ['Doubled']],
	['a type alias', 'export type Doubled = number;', ['Doubled']],
	['a constant', 'export const two = 2;', ['two']],
	[
		'a constant holding a function',
		'export const double = (value: number): number => value * 2;',
		['double'],
	],
	['a default function', 'export default function double(): number { return 2; }', ['double']],
	['a default expression', 'export default 2;', ['default']],
	[
		'an overloaded function',
		lines(
			'export function reset(): void;',
			'export function reset(value: number): void;',
			'export function reset(value?: number): void {}',
		),
		['reset', 'reset', 'reset'],
	],
	['a helper', 'function triple(): number { return 3; }', []],
	['an export list', lines('const two = 2;', 'export { two };'), []],
	['a re-export', "export { two } from './two.ts';", []],

	// Class and interface members
	[
		"an exported class's members",
		lines(
			'export abstract class Doubler {',
			'	constructor() {}',
			'	readonly factor = 2;',
			'	protected limit = 3;',
			'	private secret = 4;',
			'	readonly #hidden = 5;',
			'	static {}',
			'	[name: string]: unknown;',
			'	abstract double(): number;',
			'	private halve(): void {}',
			'	get ready(): boolean { return true; }',
			'	accessor size = 1;',
			'	abstract accessor depth: number;',
			'}',
		),
		[
			'Doubler',
			'Doubler.constructor',
			'Doubler.factor',
			'Doubler.limit',
			'Doubler[index]',
			'Doubler.double',
			'Doubler.ready',
			'Doubler.size',
			'Doubler.depth',
		],
	],
	[
		"a default class's members",
		'export default class Doubler { readonly factor = 2; }',
		['Doubler', 'Doubler.factor'],
	],
	["an unexported class's members", 'class Doubler { readonly factor = 2; }', []],
	[
		"an exported interface's members",
		lines(
			'export interface Box {',
			'	readonly value: number;',
			'	resize(factor: number): Box;',
			'	[name: string]: unknown;',
			'	(value: number): Box;',
			'	new (value: number): Box;',
			'}',
		),
		['Box', 'Box.value', 'Box.resize', 'Box[index]', 'Box()', 'new Box()'],
	],
	[
		"a default interface's members",
		'export default interface Box { readonly value: number; (value: number): Box; }',
		['Box', 'Box.value', 'Box()'],
	],
	["an unexported interface's members", 'interface Box { readonly value: number; }', []],

	// Object properties
	[
		'an enumeration',
		"export const Direction = { up: 'up', down: 'down' } as const;",
		['Direction', 'Direction.up', 'Direction.down'],
	],
	[
		'an object that satisfies a type',
		'export const limits = { page: 50 } as const satisfies Record<string, number>;',
		['limits', 'limits.page'],
	],
	[
		'nested objects',
		'export const limits = { page: { most: 100, least: 1 } };',
		['limits', 'limits.page', 'limits.page.most', 'limits.page.least'],
	],
	['a default object', 'export default { page: 50 };', ['default', 'default.page']],
	[
		'an object with a type annotation',
		"export const rule: Rule.RuleModule = { meta: { type: 'problem' }, create: () => ({}) };",
		['rule'],
	],
	['an object cast to a type', 'export const limits = { page: 50 } as Limits;', ['limits']],
	['an object in an array', 'export const pages = [{ size: 50 }];', ['pages']],
	[
		'an object passed to a call',
		'export const limits = Object.freeze({ page: 50 });',
		['limits'],
	],
	[
		'an object in a function',
		'export function limits(): object { return { page: 50 }; }',
		['limits'],
	],
	[
		"an object in a class's property",
		'export class Limits { readonly pages = { size: 50 }; }',
		['Limits', 'Limits.pages'],
	],
	[
		'a destructured object',
		'export const { page, size } = { page: 1, size: 50 };',
		['page, size'],
	],
	['an unexported object', 'const limits = { page: 50 };', []],

	// Schema properties
	[
		'a schema and its options',
		lines(
			'export const Page = Type.Object(',
			"	{ cursor: Type.Optional(Type.String({ description: 'Where the page starts.' })) },",
			"	{ description: 'One page.' },",
			');',
		),
		['Page', 'Page.cursor'],
	],
	[
		'a nested schema',
		'export const Page = Type.Object({ cursor: Type.Object({ end: Type.String() }) });',
		['Page', 'Page.cursor', 'Page.cursor.end'],
	],
	[
		'a composed schema',
		'export const Query = Type.Interface([Base], { limit: Type.Integer() }, { additionalProperties: false });',
		['Query', 'Query.limit'],
	],
	[
		'an unexported schema',
		'const Content = Type.Object({ code: Type.String() });',
		['Content.code'],
	],
	[
		'a schema built in a function',
		'export function pageOf(item: TSchema) { return Type.Object({ items: Type.Array(item) }); }',
		['pageOf', 'pageOf.items'],
	],
	[
		"another library's object schema",
		'export const Page = z.object({ cursor: z.string() });',
		['Page'],
	],

	// Type-literal members
	[
		'a type literal in an intersection',
		'export type Located = Comment & { readonly loc: Location };',
		['Located', 'Located.loc'],
	],
	[
		'type literals in a union',
		'export type Result = { readonly ok: true; readonly value: number } | { readonly ok: false };',
		['Result', 'Result.ok', 'Result.value', 'Result.ok'],
	],
	[
		"a type literal in an interface member's type",
		'export interface Box { readonly size: { readonly width: number; readonly height: number }; }',
		['Box', 'Box.size', 'Box.size.width', 'Box.size.height'],
	],
	[
		"a type literal in an index signature's type",
		'export interface Box { readonly [name: string]: { readonly width: number }; }',
		['Box', 'Box[index]', 'Box[index].width'],
	],
	[
		"a type literal in a class property's type",
		lines(
			'export class Box {',
			'	readonly size: { readonly width: number };',
			'	private readonly hidden: { readonly depth: number };',
			'}',
		),
		['Box', 'Box.size', 'Box.size.width'],
	],
	[
		"type literals in a function's parameters and return type",
		'export declare function area(size: { readonly width: number }): { readonly value: number };',
		['area'],
	],
	[
		"a type literal in a generic's type arguments",
		'export type Boxes = Array<{ readonly width: number }>;',
		['Boxes'],
	],
	[
		"a type literal in a constant's annotation",
		'export const origin: { readonly x: number } = { x: 0 };',
		['origin'],
	],
	['an unexported type alias', 'type Located = { readonly loc: Location };', []],
];

/**
Puts a doc comment with `@deprecated` before every candidate, each on its own lines.
@param code - The fixture.
@param candidates - Its candidates.
@returns The documented code, and each candidate's name with the line its tag is on.
*/
function deprecated(
	code: string,
	candidates: readonly Candidate[],
): { text: string; tagged: { name: string; line: number }[] } {
	let text = code;
	// From the last, so that each candidate's offset still holds.
	const latestFirst = candidates
		.entries()
		.toArray()
		.toSorted(([, a], [, b]) => b.offset - a.offset);
	for (const [index, { offset }] of latestFirst) {
		text = `${text.slice(0, offset)}\n/** @deprecated Use candidate ${String(index)}. */\n${text.slice(offset)}`;
	}
	const textLines = text.split('\n');
	const tagged = candidates.map(({ name }, index) => {
		const line =
			textLines.findIndex((each) => each.includes(`candidate ${String(index)}.`)) + 1;
		return { name, line };
	});
	return { text, tagged };
}

/**
Checks that a fixture's API is what the module's selectors match, what jsdoc/require-jsdoc reports
undocumented, and where local/version-tags accepts a version tag.
@param code - The fixture.
@param expected - The names of its nodes that are API.
*/
function itAgrees(code: string, expected: readonly string[]): void {
	const { candidates, api: matched } = read(code);

	it('is what the selectors match', () => {
		expect(matched).toEqual(expected);
	});

	it('is what jsdoc/require-jsdoc reports undocumented', async () => {
		const [result] = await eslint.lintText(`${code}\n`, {
			filePath: path.join(root, 'packages/api/src/fixture.ts'),
		});
		const reported = (result?.messages ?? []).map(({ line, column }) => {
			const found = candidates.find(
				(node) => node.line === line && node.column === column - 1,
			);
			return found?.name ?? `line ${String(line)}, column ${String(column)}`;
		});
		expect(reported).toEqual(expected);
	});

	it('is where local/version-tags accepts a version tag', () => {
		const { text, tagged } = deprecated(code, candidates);
		const messages = linter.verify(
			text,
			[
				{
					files: ['**/*.ts'],
					languageOptions: { parser: ts.parser },
					plugins: { local: { rules: { 'version-tags': versionTags } } },
					rules: { 'local/version-tags': ['error', { version: '0.1.0' }] },
				},
			],
			'fixture.ts',
		);
		// Below 1.0.0 every version tag is reported: on the API as too early, and elsewhere as out of
		// place.
		const linesOf = (messageId: string): Set<number> => {
			const reported = messages.filter((message) => message.messageId === messageId);
			return new Set(reported.map(({ line }) => line));
		};
		const early = linesOf('beforeOne');
		const misplaced = linesOf('notApi');
		expect(tagged.filter(({ line }) => early.has(line)).map(({ name }) => name)).toEqual(
			expected,
		);
		expect(tagged.filter(({ line }) => misplaced.has(line))).toEqual(
			tagged.filter(({ line }) => !early.has(line)),
		);
		expect(messages).toHaveLength(candidates.length);
	});
}

describe.each(table)("a package's API: %s", (_description, code, expected) => {
	itAgrees(code, expected);

	it('names the declarations exportsOf finds, and the names export lists export', () => {
		expect(exportsOf(code).map(({ name }) => name)).toEqual(read(code).exported);
	});
});

// Outside the table, because exportsOf doesn't read namespaces, which nothing here declares.
describe("a package's API: a declared namespace's own exports", () => {
	itAgrees(
		'export declare namespace Shapes { export interface Box { readonly width: number } }',
		['Shapes'],
	);
});
