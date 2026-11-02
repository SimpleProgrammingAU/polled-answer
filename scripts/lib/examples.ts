// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Finds each @example in the documented files, type-checks it against its module's exports, as though it imported them, and builds the module that runs it and checks its result comments (CONTRIBUTING.md, "Examples"). examples.spec.ts runs the checks.

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { documentedFilesIn } from './workspace.ts';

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
	/** The tsconfig that type-checks it: its package's, or the root's for the tooling. */
	readonly tsconfig: string;
	/** Its code. */
	readonly example: Example;
	/** The module it becomes. */
	readonly module: ExampleModule;
}

// An @example tag, which starts its line.
const exampleTag = /^[\t ]*@example\b/gmv;
// A tag and its fence, from the start of the tag's line. Lint holds each example to one ```ts or
// ```ts no-run fence whose lines start their lines, and lets blank lines and spaces surround it.
const fencedExample =
	/^[\t ]*@example[\t ]*\n(?:[\t ]*\n)*```ts(?<noRun> no-run)?\n(?<code>[\s\S]*?)\n```[\t ]*(?=\n|$)/v;

// What a result comment's `…` becomes while it's parsed: a name no result uses.
const rest = '__rest__';
// What a module that runs an example calls Vitest's `expect`, a name no example uses.
const expectResult = 'expectResult';
// What it calls the value a statement with a result comment gives.
const actualValue = '__actual__';
// What it calls restOfArray and restOfObject, which it imports from this module.
const restOfArrayName = '__restOfArray__';
const restOfObjectName = '__restOfObject__';

/**
Finds the examples in a module: each `@example` tag at the start of a line, and its fence.
@param text - The module's code.
@returns Each example's code, in order.
@throws An {@link Error} naming the line of an `@example` that isn't one fence, so that no example
goes unchecked.
@example
```ts
examplesIn('@example\n```ts\nanswer(); // 42\n```'); // [{ line: 3, code: 'answer(); // 42', isRunnable: true }]
```
*/
export function examplesIn(text: string): Example[] {
	return text
		.matchAll(exampleTag)
		.map(({ index }) => {
			const match = fencedExample.exec(text.slice(index));
			if (match === null) {
				const line = text.slice(0, index).split('\n').length;
				throw new Error(
					`line ${String(line)}: Write each @example as one \`\`\`ts or \`\`\`ts no-run fence.`,
				);
			}
			const start = index + match[0].indexOf('\n', match[0].indexOf('```ts')) + 1;
			return {
				line: text.slice(0, start).split('\n').length,
				code: String(match.groups?.code),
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
		// A re-exported default, or a name in quotes, has no name to import it by.
		return names
			.filter(({ name }) => ts.isIdentifier(name) && name.text !== 'default')
			.map((element) => {
				return {
					name: element.name.text,
					isType:
						statement.isTypeOnly ||
						(ts.isExportSpecifier(element) && element.isTypeOnly),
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
@returns The module, beside its own, and named after it with its extension, so that no two clash.
@example
```ts
exampleModule('/repo/src/answer.ts', 1, { line: 5, code: 'answer(); // 42', isRunnable: true }, [{ name: 'answer', isType: false, isDefault: false }]); // { path: '/repo/src/answer.ts.example-1.ts', text: "import { answer } from './answer.ts'; answer(); // 42", line: 5 }
```
*/
export function exampleModule(
	file: string,
	number: number,
	example: Example,
	exports: readonly Export[],
): ExampleModule {
	return {
		path: `${file}.example-${String(number)}.ts`,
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

// A part of a result comment's value as it's written, with its `…`s, which can only be in literals.
function writtenCode(node: ts.Node, source: ts.SourceFile): string | undefined {
	return hasRest(node, source) ? undefined : node.getText(source).replaceAll(rest, '…');
}

// The code that reads a property, by its name in an object literal, from a value's code.
function propertyOf(value: string, name: ts.PropertyName, source: ts.SourceFile): string {
	if (ts.isIdentifier(name)) {
		return `${value}[${JSON.stringify(name.text)}]`;
	}
	return ts.isComputedPropertyName(name)
		? `${value}[${name.expression.getText(source)}]`
		: `${value}[${name.getText(source)}]`;
}

// The code for the value a result comment expects. An array or an object that ends in `…` takes the
// rest of its elements or properties from the actual value, which `actual` reads, so that the two
// compare exactly. Nothing when a `…` is anywhere else, or comes after a spread, past which the
// actual value's elements can't be lined up.
function expectedCode(
	node: ts.Node,
	source: ts.SourceFile,
	actual: string | undefined,
): string | undefined {
	if (ts.isArrayLiteralExpression(node)) {
		const isPartial = node.elements.at(-1)?.getText(source) === rest;
		const elements = isPartial ? node.elements.slice(0, -1) : node.elements;
		const spread = elements.findIndex((element) => ts.isSpreadElement(element));
		const parts = elements.map((element, index) => {
			const isLinedUp = actual !== undefined && (spread === -1 || index < spread);
			return expectedCode(
				element,
				source,
				isLinedUp ? `${actual}[${String(index)}]` : undefined,
			);
		});
		if (parts.includes(undefined) || (isPartial && (actual === undefined || spread !== -1))) {
			return undefined;
		}
		const literal = `[${parts.join(', ')}]`;
		return isPartial ? `${restOfArrayName}(${String(actual)}, ${literal})` : literal;
	}
	if (ts.isObjectLiteralExpression(node)) {
		const isPartial = node.properties.at(-1)?.getText(source) === rest;
		const properties = isPartial ? node.properties.slice(0, -1) : node.properties;
		const parts = properties.map((property) => {
			if (!ts.isPropertyAssignment(property)) {
				return writtenCode(property, source);
			}
			const name = writtenCode(property.name, source);
			const value = expectedCode(
				property.initializer,
				source,
				actual === undefined ? undefined : propertyOf(actual, property.name, source),
			);
			return name === undefined || value === undefined ? undefined : `${name}: ${value}`;
		});
		if (parts.includes(undefined) || (isPartial && actual === undefined)) {
			return undefined;
		}
		const literal = `{ ${parts.join(', ')} }`;
		return isPartial ? `${restOfObjectName}(${String(actual)}, ${literal})` : literal;
	}
	return writtenCode(node, source);
}

// Reads a result comment's value, as the code that gives it, given the code that reads the actual
// value.
function valueOf(
	comment: string,
	actual: string,
): { readonly code: string } | { readonly problem: string } {
	const statement = `(${comment.replaceAll('…', () => rest)});`;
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
	const value = parsed.expression.expression;
	if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.CommaToken) {
		return {
			problem: 'A result comment is one value: put a list in an array, as in `[1, 2]`.',
		};
	}
	const code = expectedCode(value, source, actual);
	return code === undefined
		? {
				problem:
					'A `…` stands for the rest of an array or an object, as its last element or property, and not after a spread.',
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
		const actual = ts.isExpressionStatement(statement) ? actualValue : String(names?.[0]);
		const value = valueOf(source.text.slice(comment.pos + 2, comment.end), actual);
		if ('problem' in value) {
			problems.push(`line ${line}: ${value.problem}`);
			continue;
		}
		const check = `${expectResult}(${actual}, 'line ${line}').toStrictEqual(${value.code});`;
		const start = statement.getStart(source);
		results.push({
			start,
			end: statement.end,
			code: ts.isExpressionStatement(statement)
				? `{ const ${actualValue} = (${statement.expression.getText(source)}); ${check} }`
				: `${source.text.slice(start, statement.end)} ${check}`,
		});
	}
	return { problems, results };
}

/**
Finds what's wrong with an example that a type check wouldn't catch:
- a `declare`, whose name has no value, so the example couldn't be copied as it is;
- a comment that isn't a result, at the end of a top-level statement's line;
- a result comment on anything but an expression, or a declaration of one name;
- a result comment that isn't one JavaScript value, or has a `…` anywhere but at the end of an
  array or an object;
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
comment checking its value with Vitest's `expect`. Lines match the example's, so a stack trace
points into it. Run it through {@link examplesPlugin}.
@param file - Where the example is written.
@param number - Which of the file's examples it is, from 1.
@param example - Its code, the line that starts on, and whether it runs.
@param exports - What the file exports.
@returns The module's code.
@example
```ts
const code = runModule('/repo/src/answer.ts', 1, { line: 5, code: 'answer(); // 42', isRunnable: true }, [{ name: 'answer', isType: false, isDefault: false }]);
code.endsWith("{ const __actual__ = (answer()); expectResult(__actual__, 'line 5').toStrictEqual(42); } // 42"); // true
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
	const rests = `import { restOfArray as ${restOfArrayName}, restOfObject as ${restOfObjectName} } from ${JSON.stringify(import.meta.filename)};`;
	return `import { expect as ${expectResult} } from 'vitest'; ${rests} ${importOf(file, exports)} ${code}`;
}

/**
Fills in a result comment's array that ends in `…` from the actual value, so that the two compare
exactly: the values written, then the actual array's elements past them.
@param actual - The value the example's line gives.
@param values - The elements written before the `…`.
@returns The array to compare the actual value with.
@example
```ts
restOfArray([1, 2, 3], [1]); // [1, 2, 3]
```
*/
export function restOfArray(actual: unknown, values: readonly unknown[]): unknown[] {
	if (!Array.isArray(actual)) {
		return [...values];
	}
	const elements: readonly unknown[] = actual;
	return [...values, ...elements.slice(values.length)];
}

/**
Fills in a result comment's object that ends in `…` from the actual value, so that the two compare
exactly: an object of the actual value's class with its properties, then the properties written.
@param actual - The value the example's line gives.
@param properties - The properties written before the `…`.
@returns The object to compare the actual value with.
@example
```ts
restOfObject({ id: 1, title: 'Lunch' }, { id: 1 }); // { id: 1, title: 'Lunch' }
```
*/
export function restOfObject(actual: unknown, properties: object): object {
	if (typeof actual !== 'object' || actual === null) {
		return { ...properties };
	}
	const prototype = Object.getPrototypeOf(actual) as object | null;
	return Object.assign(Object.create(prototype) as object, actual, properties);
}

// The errors for a tsconfig whose `files` or `include` find nothing.
const noInputs = new Set([18_002, 18_003]);

/**
Type-checks some example modules with one tsconfig, as files beside their modules that exist only
in memory.
@param tsconfig - The tsconfig, whose options apply to every module.
@param modules - Each example as a module, with the line its code starts on.
@returns Each module's errors, in its order, with the line of each, in the example's file.
@throws An {@link Error} when the tsconfig can't be read, or its options are wrong, such as an
`extends` that's missing, rather than checking with the options it could read.
@example
```ts
import path from 'node:path';
typeErrors('tsconfig.json', [{ path: path.resolve('scripts/lib/versions.ts.example-1.ts'), text: "import { exactVersion } from './versions.ts'; exactVersion(1);", line: 24 }]); // [["line 24: TS2345 Argument of type 'number' is not assignable to parameter of type 'string'."]]
```
*/
export function typeErrors(tsconfig: string, modules: readonly ExampleModule[]): string[][] {
	const read = ts.readConfigFile(tsconfig, (file) => ts.sys.readFile(file));
	if (read.error !== undefined) {
		throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'));
	}
	const json: unknown = read.config;
	// The import of every export leaves most of them unused.
	const { options, errors } = ts.parseJsonConfigFileContent(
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
	// Its own files don't matter, since the examples are the program's files.
	const [wrong] = [
		...errors.filter(({ code }) => !noInputs.has(code)),
		...program.getOptionsDiagnostics(),
		...program.getGlobalDiagnostics(),
	];
	if (wrong !== undefined) {
		throw new Error(`${tsconfig}: ${ts.flattenDiagnosticMessageText(wrong.messageText, ' ')}`);
	}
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

// Reads a file's examples, naming the file when one can't be read.
function examplesOfFile(file: string, text: string): Example[] {
	try {
		return examplesIn(text);
	} catch (error) {
		throw new Error(`${file}: ${(error as Error).message}`, { cause: error });
	}
}

/**
Finds every example in the files whose doc comments are checked: those lint checks, without specs.
@param root - The repository's root.
@returns Each example, by file and then by line, with its tsconfig and the module it becomes.
@throws An {@link Error} when an `@example` isn't one fence, naming its file and line.
@example
```ts
const hasPortExample = documentedExamples('.').some(({ name }) => name.startsWith('packages/api/src/port.ts:')); // true
```
*/
export function documentedExamples(root: string): DocumentedExample[] {
	return documentedFilesIn(root).flatMap(({ file, directory, versionedBy }) => {
		const absolute = path.resolve(root, file);
		const text = readFileSync(absolute, 'utf8');
		const exports = exportsOf(text);
		const tsconfig = tsconfigFor(root, versionedBy, directory);
		return examplesOfFile(file, text).map((example, index) => {
			return {
				name: `${file}:${String(example.line)}`,
				tsconfig,
				example,
				module: exampleModule(absolute, index + 1, example, exports),
			};
		});
	});
}

// The path of an example's module: its file's path, then which of the file's examples it is.
const examplePath = /^(?<file>.+)\.example-(?<number>[1-9]\d*)\.ts$/v;

/**
Makes the Vite plugin that serves the module that runs each example, at its path from
{@link exampleModule}: beside its file, so that its imports resolve from the file's folder, and
ending in `.ts`, so that Vite strips its types whatever the file's extension.
@returns The plugin. It goes before Vite's own resolver, which would look for the module on disk.
Its `load` throws an {@link Error} when the file has no example with that number.
@example
```ts
import { defineConfig } from 'vitest/config';
const config = defineConfig({ plugins: [examplesPlugin()] });
```
*/
export function examplesPlugin(): {
	readonly name: string;
	readonly enforce: 'pre';
	readonly resolveId: (id: string) => string | undefined;
	readonly load: (id: string) => string | undefined;
} {
	return {
		name: 'examples',
		enforce: 'pre',
		resolveId: (id) => (examplePath.test(id) ? id : undefined),
		load: (id) => {
			const groups = examplePath.exec(id)?.groups;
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
