// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Finds each @example in the documented files, type-checks it against its module's exports, as though it imported them, and builds the module that runs it and checks its result comments (CONTRIBUTING.md, "Examples"). examples.spec.ts runs the checks.

import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import type { MatcherResult, MatcherState } from 'vitest';

import { documentedDirectories } from './packages.ts';

/** An `@example`'s code. */
export interface Example {
	/** The line its code starts on, in its file. */
	readonly line: number;
	/** Its code, without the fence. */
	readonly code: string;
	/** Whether it runs. It's only type-checked when its fence says `no-run` after the `ts`. */
	readonly isRunnable: boolean;
}

/** A name a module exports. */
export interface Export {
	/** The name. */
	readonly name: string;
	/** Whether it names only a type, so it's imported with `type`. */
	readonly isType: boolean;
	/** Whether it's the default export, so it's imported as `default`. */
	readonly isDefault: boolean;
}

/** The module an example becomes: its module's exports imported, then its code. */
export interface ExampleModule {
	/** Where it would be: beside its module, so its imports resolve from the same folder. */
	readonly path: string;
	/** Its code. Its first line holds the import and the example's first line, so lines match. */
	readonly text: string;
	/** The line the example's code starts on, in its file. */
	readonly line: number;
}

/** An example in the documented files, with what checks it. */
export interface DocumentedExample {
	/** Where it is, as `<file>:<line>`, from the repository's root. */
	readonly name: string;
	/** Its file. */
	readonly file: string;
	/** Which of its file's examples it is, from 1. */
	readonly number: number;
	/** The tsconfig that type-checks it: its package's, or the root's for the tooling. */
	readonly tsconfig: string;
	/** Its code. */
	readonly example: Example;
	/** The module it becomes. */
	readonly module: ExampleModule;
}

// An @example and its fence. Lint holds each to one ```ts or ```ts no-run fence, whose lines start
// their lines.
const fencedExample = /^[\t ]*@example\n```ts(?<noRun> no-run)?\n(?<code>[\s\S]*?)\n```$/gmv;
const closing = '\n```';

// What a result comment's `…` becomes while it's parsed: a name no result uses.
const rest = '__rest__';
// What a module that runs an example calls Vitest's `expect`, a name no example uses.
const expectResult = 'expectResult';

// Every JavaScript and TypeScript extension, as in eslint.config.js.
const extensions = '{js,mjs,cjs,ts,mts,cts}';

/**
Finds the examples in a module: each `@example` tag at the start of a line, followed by its fence.
@param text - The module's code.
@returns Each example's code, in order.
@example
```ts
examplesIn('@example\n```ts\nanswer(); // 42\n```'); // [{ line: 3, code: 'answer(); // 42', isRunnable: true }]
```
*/
export function examplesIn(text: string): Example[] {
	return text
		.matchAll(fencedExample)
		.map((match) => {
			const code = String(match.groups?.code);
			const start = match.index + match[0].length - closing.length - code.length;
			return {
				line: text.slice(0, start).split('\n').length,
				code,
				isRunnable: match.groups?.noRun === undefined,
			};
		})
		.toArray();
}

function bindingNames(name: ts.BindingName): string[] {
	return ts.isIdentifier(name)
		? [name.text]
		: name.elements.flatMap((element) =>
				ts.isOmittedExpression(element) ? [] : bindingNames(element.name),
			);
}

function exportsIn(statement: ts.Statement): Export[] {
	if (ts.isExportDeclaration(statement)) {
		const clause = statement.exportClause;
		if (clause === undefined) {
			return [];
		}
		const names = ts.isNamedExports(clause) ? clause.elements : [clause];
		return names.map((element) => {
			return {
				name: element.name.text,
				isType:
					statement.isTypeOnly || (ts.isExportSpecifier(element) && element.isTypeOnly),
				isDefault: false,
			};
		});
	}
	const modifiers = ts.canHaveModifiers(statement) ? (ts.getModifiers(statement) ?? []) : [];
	if (modifiers.every(({ kind }) => kind !== ts.SyntaxKind.ExportKeyword)) {
		return [];
	}
	const isDefault = modifiers.some(({ kind }) => kind === ts.SyntaxKind.DefaultKeyword);
	if (ts.isVariableStatement(statement)) {
		return statement.declarationList.declarations
			.flatMap(({ name }) => bindingNames(name))
			.map((name) => ({ name, isType: false, isDefault }));
	}
	if (
		(ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) &&
		statement.name !== undefined
	) {
		return [{ name: statement.name.text, isType: false, isDefault }];
	}
	return ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)
		? [{ name: statement.name.text, isType: true, isDefault }]
		: [];
}

/**
Reads the names a module exports from its code, as local/inline-exports has it write them: in each
declaration, or re-exported with `export … from`. A name that's both a type and a value, such as a
schema and the type it accepts, counts as a value, whose import brings both.
@param text - The module's code.
@returns Each name, once, in order.
@example
```ts
exportsOf('export const answer = 42;\nexport interface Poll { readonly title: string }'); // [{ name: 'answer', isType: false, isDefault: false }, { name: 'Poll', isType: true, isDefault: false }]
```
*/
export function exportsOf(text: string): Export[] {
	const source = ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest);
	const found = source.statements.flatMap((statement) => exportsIn(statement));
	const exports = new Map<string, Export>();
	for (const exported of found) {
		const known = exports.get(exported.name);
		exports.set(exported.name, {
			...exported,
			isType: exported.isType && (known?.isType ?? true),
		});
	}
	return exports.values().toArray();
}

// An import of every name a module exports, from beside it.
function importOf(file: string, exports: readonly Export[]): string {
	const names = exports.map(
		({ name, isType, isDefault }) =>
			`${isType ? 'type ' : ''}${isDefault ? `default as ${name}` : name}`,
	);
	return `import { ${names.join(', ')} } from './${path.basename(file)}';`;
}

/**
Builds the module an example becomes: an import of every name its module exports, then its code.
@param file - Where the example is written.
@param number - Which of the file's examples it is, from 1.
@param example - Its code, and the line that starts on.
@param exports - What the file exports.
@returns The module, beside its own.
@example
```ts
exampleModule('/repo/src/answer.ts', 1, { line: 5, code: 'answer(); // 42', isRunnable: true }, [{ name: 'answer', isType: false, isDefault: false }]); // { path: '/repo/src/answer.example-1.ts', text: "import { answer } from './answer.ts'; answer(); // 42", line: 5 }
```
*/
export function exampleModule(
	file: string,
	number: number,
	example: Example,
	exports: readonly Export[],
): ExampleModule {
	const { dir: directory, name } = path.parse(file);
	return {
		path: path.join(directory, `${name}.example-${String(number)}.ts`),
		text: `${importOf(file, exports)} ${example.code}`,
		line: example.line,
	};
}

// A statement whose result comment is checked, and what replaces it in the module that runs it.
interface Result {
	readonly start: number;
	readonly end: number;
	readonly code: string;
}

// What's wrong with an example, and the results it checks.
interface Reading {
	readonly problems: string[];
	readonly results: Result[];
}

// Every comment in some code, in order, wherever it is.
function commentsIn(source: ts.SourceFile): ts.CommentRange[] {
	const found = new Map<number, ts.CommentRange>();
	const visit = (node: ts.Node): void => {
		const ranges = [
			...(ts.getLeadingCommentRanges(source.text, node.pos) ?? []),
			...(ts.getTrailingCommentRanges(source.text, node.end) ?? []),
		];
		for (const range of ranges) {
			found.set(range.pos, range);
		}
		for (const child of node.getChildren(source)) {
			visit(child);
		}
	};
	visit(source);
	return found
		.values()
		.toArray()
		.toSorted((a, b) => a.pos - b.pos);
}

function hasRest(node: ts.Node, source: ts.SourceFile): boolean {
	return (
		(ts.isIdentifier(node) && node.text === rest) ||
		node.getChildren(source).some((child) => hasRest(child, source))
	);
}

// The code for what a result comment's value matches: the value as written, but with an array or
// object that ends in `…` matching any that starts with, or has, what's before it. Nothing when a
// `…` is anywhere else.
function matcherCode(node: ts.Node, source: ts.SourceFile): string | undefined {
	if (!ts.isArrayLiteralExpression(node) && !ts.isObjectLiteralExpression(node)) {
		return hasRest(node, source) ? undefined : node.getText(source);
	}
	const isArray = ts.isArrayLiteralExpression(node);
	const items: readonly ts.Node[] = isArray ? node.elements : node.properties;
	const isPartial = items.at(-1)?.getText(source) === rest;
	const parts = (isPartial ? items.slice(0, -1) : items).map((item) => {
		if (!ts.isPropertyAssignment(item)) {
			return matcherCode(item, source);
		}
		const value = matcherCode(item.initializer, source);
		return value === undefined || hasRest(item.name, source)
			? undefined
			: `${item.name.getText(source)}: ${value}`;
	});
	if (parts.includes(undefined)) {
		return undefined;
	}
	const literal = isArray ? `[${parts.join(', ')}]` : `{ ${parts.join(', ')} }`;
	if (!isPartial) {
		return literal;
	}
	return `${expectResult}.${isArray ? 'toStartWith' : 'objectContaining'}(${literal})`;
}

// Reads a result comment's value, with each `…` that isn't in a string as a name.
function valueOf(comment: string): { readonly code: string } | { readonly problem: string } {
	const scanner = ts.createScanner(
		ts.ScriptTarget.Latest,
		false,
		ts.LanguageVariant.Standard,
		comment,
	);
	let text = '';
	while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
		const token = scanner.getTokenText();
		text += token === '…' ? rest : token;
	}
	const statement = `(${text});`;
	const syntaxError = ts.transpileModule(statement, { reportDiagnostics: true }).diagnostics?.[0];
	if (syntaxError !== undefined) {
		const message = ts.flattenDiagnosticMessageText(syntaxError.messageText, ' ');
		return {
			problem: `A result comment is a JavaScript value, and this isn't one: ${message}`,
		};
	}
	const source = ts.createSourceFile('value.ts', statement, ts.ScriptTarget.Latest, true);
	const [parsed] = source.statements;
	// It parsed, so it's the value, in its brackets.
	assert.ok(
		parsed !== undefined &&
			ts.isExpressionStatement(parsed) &&
			ts.isParenthesizedExpression(parsed.expression),
	);
	const code = matcherCode(parsed.expression.expression, source);
	return code === undefined
		? {
				problem:
					'A `…` stands for the rest of an array or an object, as its last element or property.',
			}
		: { code };
}

// The names a statement declares, when it's a declaration.
function declaredNames(statement: ts.Statement): string[] | undefined {
	return ts.isVariableStatement(statement)
		? statement.declarationList.declarations.flatMap(({ name }) => bindingNames(name))
		: undefined;
}

function readExample(example: Example): Reading {
	const source = ts.createSourceFile('example.ts', example.code, ts.ScriptTarget.Latest, true);
	const lineOf = (position: number): string =>
		String(example.line + source.getLineAndCharacterOfPosition(position).line);
	const problems: string[] = [];
	const results: Result[] = [];
	for (const statement of source.statements) {
		const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : [];
		if (modifiers?.some(({ kind }) => kind === ts.SyntaxKind.DeclareKeyword)) {
			problems.push(
				`line ${lineOf(statement.getStart(source))}: An example declares nothing: build or import what it uses.`,
			);
		}
	}
	// Each top-level statement's `//` comment on its last line, which is its result.
	const resultComments = new Map(
		source.statements.flatMap((statement) => {
			const [comment] = ts.getTrailingCommentRanges(source.text, statement.end) ?? [];
			return comment?.kind === ts.SyntaxKind.SingleLineCommentTrivia
				? [[comment.pos, { statement, comment }] as const]
				: [];
		}),
	);
	for (const range of commentsIn(source)) {
		const line = lineOf(range.pos);
		if (!example.isRunnable) {
			problems.push(
				`line ${line}: A no-run example has no result comments, since nothing would check them.`,
			);
			continue;
		}
		const found = resultComments.get(range.pos);
		if (found === undefined) {
			problems.push(
				`line ${line}: A comment in an example is a result, at the end of a top-level statement's line.`,
			);
			continue;
		}
		const { statement, comment } = found;
		const names = declaredNames(statement);
		if (!ts.isExpressionStatement(statement) && names?.length !== 1) {
			problems.push(
				`line ${line}: A result comment follows an expression, or a declaration of one name.`,
			);
			continue;
		}
		const value = valueOf(source.text.slice(comment.pos + 2, comment.end));
		if ('problem' in value) {
			problems.push(`line ${line}: ${value.problem}`);
			continue;
		}
		const check = (actual: string): string =>
			`${expectResult}(${actual}, 'line ${line}').toStrictEqual(${value.code});`;
		const start = statement.getStart(source);
		results.push({
			start,
			end: statement.end,
			code: ts.isExpressionStatement(statement)
				? check(statement.expression.getText(source))
				: `${source.text.slice(start, statement.end)} ${check(String(names?.[0]))}`,
		});
	}
	return { problems, results };
}

/**
Finds what's wrong with an example that a type check wouldn't catch:
- a `declare`, whose name has no value, so the example couldn't be copied as it is;
- a comment that isn't a result, at the end of a top-level statement's line;
- a result comment on anything but an expression, or a declaration of one name;
- a result comment that isn't a JavaScript value, or has a `…` anywhere but at the end of an array
  or an object;
- a result comment in a no-run example, since nothing would check it.
@param example - Its code, the line that starts on, and whether it runs.
@returns What's wrong, with the line of each, in its file.
@example
```ts
exampleProblems({ line: 5, code: "declare const poll: string;\npoll; // 'Lunch'", isRunnable: false }); // ['line 5: An example declares nothing: build or import what it uses.', 'line 6: A no-run example has no result comments, since nothing would check them.']
```
*/
export function exampleProblems(example: Example): string[] {
	return readExample(example).problems;
}

/**
Builds the module that runs an example: the module it becomes, with each statement that has a result
comment checking its result with Vitest's `expect`. Lines match the example's, so a stack trace
points into it. Run it through {@link examplesPlugin}, after `expect.extend(resultMatchers)`.
@param file - Where the example is written.
@param number - Which of the file's examples it is, from 1.
@param example - Its code, the line that starts on, and whether it runs.
@param exports - What the file exports.
@returns The module's code.
@example
```ts
runModule('/repo/src/answer.ts', 1, { line: 5, code: 'const answers = [answer()]; // [42, …]', isRunnable: true }, [{ name: 'answer', isType: false, isDefault: false }]); // "import { expect as expectResult } from 'vitest'; import { answer } from './answer.ts'; const answers = [answer()]; expectResult(answers, 'line 5').toStrictEqual(expectResult.toStartWith([42])); // [42, …]"
```
*/
export function runModule(
	file: string,
	number: number,
	example: Example,
	exports: readonly Export[],
): string {
	let code = example.code;
	for (const { start, end, code: replacement } of readExample(example).results.toReversed()) {
		code = `${code.slice(0, start)}${replacement}${code.slice(end)}`;
	}
	return `import { expect as ${expectResult} } from 'vitest'; ${importOf(file, exports)} ${code}`;
}

/** The matchers beyond Vitest's own that a module that runs an example uses, for `expect.extend`. */
export const resultMatchers = {
	/**
	Matches an array that starts with some values, as a result comment's `[42, …]` does.
	@param received - The value the example's line gave.
	@param prefix - The values it should start with.
	@returns Whether it does, and a message for when it doesn't.
	*/
	toStartWith(this: MatcherState, received: unknown, prefix: readonly unknown[]): MatcherResult {
		const isMatch =
			Array.isArray(received) &&
			this.equals(received.slice(0, prefix.length), prefix, [], true);
		return {
			pass: isMatch,
			message: () =>
				`expected ${this.utils.printReceived(received)} to start with ${this.utils.printExpected(prefix)}`,
		};
	},
};

/**
Type-checks some example modules with one tsconfig, as files beside their modules that exist only
in memory.
@param tsconfig - The tsconfig, whose options apply to every module.
@param modules - Each example as a module, with the line its code starts on.
@returns Each module's errors, in its order, with the line of each, in the example's file.
@throws An {@link Error} when the tsconfig can't be read.
@example
```ts
import path from 'node:path';
typeErrors('tsconfig.json', [{ path: path.resolve('scripts/lib/versions.example-1.ts'), text: "import { exactVersion } from './versions.ts'; exactVersion(1);", line: 24 }]); // [["line 24: TS2345 Argument of type 'number' is not assignable to parameter of type 'string'."]]
```
*/
export function typeErrors(tsconfig: string, modules: readonly ExampleModule[]): string[][] {
	const read = ts.readConfigFile(tsconfig, (file) => ts.sys.readFile(file));
	if (read.error !== undefined) {
		throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'));
	}
	const json: unknown = read.config;
	// The import of every export leaves most of them unused.
	const { options } = ts.parseJsonConfigFileContent(
		json,
		ts.sys,
		path.dirname(tsconfig),
		{ noUnusedLocals: false, noUnusedParameters: false },
		tsconfig,
	);
	const virtual = new Map(modules.map((module) => [module.path, module.text]));
	const host = ts.createCompilerHost(options);
	const program = ts.createProgram({
		rootNames: virtual.keys().toArray(),
		options,
		host: {
			...host,
			fileExists: (file) => virtual.has(file) || host.fileExists(file),
			getSourceFile: (file, language, ...rest) => {
				const text = virtual.get(file);
				return text === undefined
					? host.getSourceFile(file, language, ...rest)
					: ts.createSourceFile(file, text, language);
			},
		},
	});
	return modules.map((module) => {
		const source = program.getSourceFile(module.path);
		// As tsc does: the semantic diagnostics repeat the syntax errors, so they wait for none.
		const syntactic = program.getSyntacticDiagnostics(source);
		const diagnostics =
			syntactic.length > 0 ? syntactic : program.getSemanticDiagnostics(source);
		return diagnostics.map(({ file, start, code, messageText }) => {
			// A diagnostic for one file always has a place in it.
			assert.ok(file !== undefined && start !== undefined);
			const { line } = file.getLineAndCharacterOfPosition(start);
			const message = ts.flattenDiagnosticMessageText(messageText, ' ');
			return `line ${String(module.line + line)}: TS${String(code)} ${message}`;
		});
	});
}

// A package's sources are type-checked without Node's types when it has a tsconfig.src.json, as
// the engine's are, so their examples are too.
function tsconfigFor(root: string, versionedBy: string, directory: string): string {
	const sources = path.join(root, versionedBy, 'tsconfig.src.json');
	return directory.endsWith('/src') && existsSync(sources)
		? sources
		: path.join(root, versionedBy, 'tsconfig.json');
}

/**
Finds every example in the files whose doc comments are checked, leaving out specs.
@param root - The repository's root.
@returns Each example, by file and then by line, with its tsconfig and the module it becomes.
@example
```ts
const hasPortExample = documentedExamples('.').some(({ name }) => name.startsWith('packages/api/src/port.ts:')); // true
```
*/
export function documentedExamples(root: string): DocumentedExample[] {
	return documentedDirectories(root).flatMap(({ versionedBy, directories }) => {
		return directories.flatMap((directory) => {
			const tsconfig = tsconfigFor(root, versionedBy, directory);
			return globSync(`${directory}/**/*.${extensions}`, {
				cwd: root,
				exclude: ['**/*.spec.*'],
			})
				.toSorted((a, b) => a.localeCompare(b))
				.flatMap((file) => {
					const absolute = path.resolve(root, file);
					const text = readFileSync(absolute, 'utf8');
					const exports = exportsOf(text);
					return examplesIn(text).map((example, index) => {
						return {
							name: `${file}:${String(example.line)}`,
							file: absolute,
							number: index + 1,
							tsconfig,
							example,
							module: exampleModule(absolute, index + 1, example, exports),
						};
					});
				});
		});
	});
}

// The id of an example's run module: its file's path, with the example's number.
const exampleId = /^(?<file>.+)\?example=(?<number>[1-9]\d*)$/v;

/**
Makes the Vite plugin that serves each example's run module, at its file's path with
`?example=<number>`, so that its imports resolve from its file's folder and Vite strips its types.
@returns The plugin. Its `load` throws an {@link Error} when the file has no example with that
number.
@example
```ts
import { defineConfig } from 'vitest/config';
const config = defineConfig({ plugins: [examplesPlugin()] });
```
*/
export function examplesPlugin(): {
	readonly name: string;
	readonly load: (id: string) => string | undefined;
} {
	return {
		name: 'examples',
		load: (id) => {
			const groups = exampleId.exec(id)?.groups;
			if (groups === undefined) {
				return;
			}
			const file = String(groups.file);
			const number = Number(groups.number);
			const text = readFileSync(file, 'utf8');
			const example = examplesIn(text).at(number - 1);
			if (example === undefined) {
				throw new Error(`${file} has no example ${String(number)}.`);
			}
			return runModule(file, number, example, exportsOf(text));
		},
	};
}
