// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks each @example in the documented files (CONTRIBUTING.md, "Examples"), from its fence to its verdict: it reads each one as lint does, with the same fence grammar (eslint/examples.ts), type-checks it against its module's exports, as though it imported them, and runs it, checking its result comments. examples.spec.ts runs each verdict.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { parseComment } from 'eslint-plugin-jsdoc/iterateJsdoc.js';
import ts from 'typescript';

import { documentedFilesIn, exampleFileName } from './workspace.ts';

/**
An `@example` tag's text, as lint reads it, when it's one fence: a `ts` fence, or a `ts no-run` one
for an example that's only type-checked, with blank lines and spaces around it. Its first group is
the example's code, no line of which starts a fence. Lint's examples processor takes the code with
it (eslint/examples.ts), and lint's examples/fence rule and the check read each tag with it, through
{@link exampleTagsIn}.
@example
```ts
const [, code] = exampleFence.exec('\n```ts\nanswer(); // 42\n```') ?? []; // 'answer(); // 42'
```
*/
export const exampleFence =
	/^\s*```ts(?: no-run)?\r?\n((?:(?!```)[^\r\n]*\r?\n)*(?!```)[^\r\n]*)\r?\n```\s*$/v;

/** What lint and the check say of an `@example` whose text {@link exampleFence} doesn't match. */
export const fenceProblem = 'Write each @example as one ```ts or ```ts no-run fence.';

/** A name a module exports. */
export interface Export {
	/** The name. */
	readonly name: string;
	/** Whether it names only a type, so it's imported with `type`. */
	readonly isType: boolean;
	/** Whether it's the default export, so it's imported as `default`. */
	readonly isDefault: boolean;
}

/** What the check found for one `@example`. */
export interface Verdict {
	/**
	Where it is, as `<file>:<line>`, from the repository's root: the line its code starts on, or its
	tag's line when its text isn't one fence.
	*/
	readonly name: string;
	/**
	What's wrong with it, each with its line in its file: its fence, then what a type check wouldn't
	catch, then its type errors. None when it passes.
	*/
	readonly problems: readonly string[];
	/**
	Runs it, checking each result comment with Vitest's `expect`, through {@link examplesPlugin}.
	Nothing for a no-run example. It rejects without running when there are problems, since a result
	comment might then go unchecked.
	*/
	readonly run: (() => Promise<void>) | undefined;
}

// An @example's code, as its file has it.
interface Example {
	// The line its code starts on, in its file.
	readonly line: number;
	// Its code, without the fence.
	readonly code: string;
	// Whether it runs. It's only type-checked when its fence says `no-run` after the `ts`.
	readonly isRunnable: boolean;
}

// An @example tag whose text isn't one fence, with the line it's on.
interface Unfenced {
	readonly tagLine: number;
}

// The module an example becomes: its module's exports imported, then its code.
interface ExampleModule {
	// Where it is: `<file>/<n>_jsdoc-example.ts`, under its file, as lint names its code.
	readonly path: string;
	// Its code. Its first line holds the import and the example's first line, so lines match.
	readonly text: string;
	// The line the example's code starts on, in its file.
	readonly line: number;
}

// What a result comment's `…` becomes while it's parsed: a name no result uses.
const rest = '__rest__';
// What a module that runs an example calls Vitest's `expect`, a name no example uses.
const expectResult = 'expectResult';
// What it calls the value a statement with a result comment gives.
const actualValue = '__actual__';
// What it calls restOfArray and restOfObject, which it imports from this module.
const restOfArrayName = '__restOfArray__';
const restOfObjectName = '__restOfObject__';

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
	return exportsFrom(sourceOf('module.ts', text));
}

function exportsFrom(source: ts.SourceFile): Export[] {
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

// An import of every name a module exports, from a module under it.
function importOf(file: string, exports: readonly Export[]): string {
	const names = exports.map(
		({ name, isType, isDefault }) =>
			`${isType ? 'type ' : ''}${isDefault ? `default as ${name}` : name}`,
	);
	return `import { ${names.join(', ')} } from '../${path.basename(file)}';`;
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

// The module that runs an example: the module it becomes, with each statement that has a result
// comment checking its value with Vitest's `expect`. Lines match the example's, so a stack trace
// points into it.
function runModule(file: string, example: Example, exports: readonly Export[]): string {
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

// Type-checks some examples' modules with one tsconfig, as files under their modules that exist only
// in memory. It gives each module's errors, with the line of each, in its example's file. It throws
// when the tsconfig can't be read, or its options are wrong, such as an `extends` that's missing,
// rather than checking with the options it could read.
function typeErrors(
	tsconfig: string,
	modules: readonly ExampleModule[],
): Map<ExampleModule, string[]> {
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
	// By each module's resolved path, since TypeScript asks for a file with `/` even on Windows.
	const virtual = new Map(modules.map((module) => [path.resolve(module.path), module.text]));
	const host = ts.createCompilerHost(options);
	const program = ts.createProgram({
		rootNames: modules.map((module) => module.path),
		options,
		host: {
			...host,
			fileExists: (file) => virtual.has(path.resolve(file)) || host.fileExists(file),
			getSourceFile: (file, language, ...rest) => {
				const text = virtual.get(path.resolve(file));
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
	return new Map(
		modules.map((module) => {
			const source = program.getSourceFile(module.path);
			// As tsc does: the semantic diagnostics repeat the syntax errors, so they wait for none.
			const syntactic = program.getSyntacticDiagnostics(source);
			const diagnostics =
				syntactic.length > 0 ? syntactic : program.getSemanticDiagnostics(source);
			const errors = diagnostics.map(({ file, start, code, messageText }) => {
				// A diagnostic for one file always has a place in it.
				assert.ok(file !== undefined && start !== undefined);
				const { line } = file.getLineAndCharacterOfPosition(start);
				const message = ts.flattenDiagnosticMessageText(messageText, ' ');
				return `line ${String(module.line + line)}: TS${String(code)} ${message}`;
			});
			return [module, errors];
		}),
	);
}

// A module's code, parsed without its doc comments, which comment-parser reads instead.
function sourceOf(file: string, text: string): ts.SourceFile {
	return ts.createSourceFile(
		file,
		text,
		{
			languageVersion: ts.ScriptTarget.Latest,
			jsDocParsingMode: ts.JSDocParsingMode.ParseNone,
		},
		true,
	);
}

type Tag = ReturnType<typeof parseComment>['tags'][number];

// Each line of an @example tag's text, as eslint-plugin-jsdoc's getTagDescription gives it to the
// examples processor: without its indent, the tag, or the space after the tag or a `*`, since an
// @example has no type or name. Each has its line in its comment, from 0.
function tagLines(tag: Tag): { readonly number: number; readonly text: string }[] {
	return tag.source.map(({ number, tokens }) => {
		const after = tokens.tag === '' ? tokens.postDelimiter : tokens.postTag;
		return { number, text: `${after.slice(1)}${tokens.description}${tokens.lineEnd}` };
	});
}

/** An `@example`'s code, as its doc comment has it, between its fence's lines. */
export interface FencedExample {
	/** The line its code starts on, in its comment, from 0. */
	readonly line: number;
	/** Its code. */
	readonly code: string;
	/** Whether it runs. It's only type-checked when its fence says `no-run` after the `ts`. */
	readonly isRunnable: boolean;
}

/** An `@example` tag in a doc comment. */
export interface ExampleTag {
	/** The line it's on, in its comment, from 0. */
	readonly line: number;
	/** Its example, when its text is one fence, or nothing when it isn't. */
	readonly example: FencedExample | undefined;
}

/**
Reads the `@example` tags in a doc comment as lint's examples processor reads them: split into tags
by the comment parser eslint-plugin-jsdoc uses, each one's text as the processor takes it, and
matched with {@link exampleFence}. The check reads each documented file's examples with it, and lint's
examples/fence rule rejects a tag whose text isn't one fence (eslint/examples.ts).
@param comment - The comment, from the `/**` that opens it to the end of the one that closes it.
@returns Each `@example` tag, in order.
@example
```ts
const [tag] = exampleTagsIn('/**\n@example\n```ts\nanswer(); // 42\n```\n*\u{2F}'); // { line: 1, example: { line: 3, code: 'answer(); // 42', isRunnable: true } }
```
*/
export function exampleTagsIn(comment: string): ExampleTag[] {
	return parseComment(comment)
		.tags.filter(({ tag }) => tag === 'example')
		.map((tag) => {
			const texts = tagLines(tag);
			const text = texts.map((line) => line.text).join('\n');
			const match = exampleFence.exec(text);
			const [first] = texts;
			assert.ok(first !== undefined);
			if (match === null) {
				return { line: first.number, example: undefined };
			}
			// The fence opens on the first line with a ```, after any blank ones, and its code's lines
			// follow it, as the comment has them.
			const opening = text.slice(0, text.indexOf('```')).split('\n').length - 1;
			const code = tag.source.slice(
				opening + 1,
				opening + 1 + String(match[1]).split('\n').length,
			);
			const [start] = code;
			assert.ok(start !== undefined);
			return {
				line: first.number,
				example: {
					line: start.number,
					// A line's source keeps the `\r` of a CRLF line ending, which isn't code.
					code: code.map(({ source }) => source.replace(/\r$/v, '')).join('\n'),
					// It opens with `ts` or `ts no-run`, and nothing else.
					isRunnable: texts[opening]?.text.trim() === '```ts',
				},
			};
		});
}

// A module's @example tags, in order, read as lint's examples processor reads them
// (eslint/examples.ts): in each `/**` comment, with its lines counted as comment-parser counts them,
// by `\n`, unlike TypeScript, which counts a line separator too.
function examplesIn(source: ts.SourceFile): (Example | Unfenced)[] {
	return commentsIn(source)
		.filter(({ pos, end }) => /^\/\*\*\s/v.test(source.text.slice(pos, end)))
		.flatMap(({ pos, end }) => {
			const first = source.text.slice(0, pos).split('\n').length;
			return exampleTagsIn(source.text.slice(pos, end)).map(({ line, example }) => {
				return example === undefined
					? { tagLine: first + line }
					: { ...example, line: first + example.line };
			});
		});
}

function isExample(tag: Example | Unfenced): tag is Example {
	return 'code' in tag;
}

// Builds the module an example becomes: an import of every name its module exports, then its code.
// It's where lint lints its code, under its file, so its number among its file's examples, from 1,
// keeps it apart from the others.
function exampleModule(
	file: string,
	number: number,
	example: Example,
	exports: readonly Export[],
): ExampleModule {
	return {
		path: path.join(file, `${String(number)}_${exampleFileName}`),
		text: `${importOf(file, exports)} ${example.code}`,
		line: example.line,
	};
}

// An example in a documented file, before its type check.
interface Found {
	readonly name: string;
	// What's wrong with it that a type check wouldn't catch.
	readonly problems: readonly string[];
	// What type-checks and runs it, when its text is one fence.
	readonly checked:
		| {
				readonly tsconfig: string;
				readonly module: ExampleModule;
				readonly isRunnable: boolean;
		  }
		| undefined;
}

// The examples in a documented file, numbered as lint numbers them: by the fences it accepts.
function foundIn(root: string, file: string, tsconfig: string): Found[] {
	const absolute = path.resolve(root, file);
	const source = sourceOf(absolute, readFileSync(absolute, 'utf8'));
	const exports = exportsFrom(source);
	const found: Found[] = [];
	let number = 0;
	for (const tag of examplesIn(source)) {
		if (isExample(tag)) {
			number += 1;
			found.push({
				name: `${file}:${String(tag.line)}`,
				problems: readExample(tag).problems,
				checked: {
					tsconfig: path.resolve(root, tsconfig),
					module: exampleModule(absolute, number, tag, exports),
					isRunnable: tag.isRunnable,
				},
			});
		} else {
			const line = String(tag.tagLine);
			found.push({
				name: `${file}:${line}`,
				problems: [`line ${line}: ${fenceProblem}`],
				checked: undefined,
			});
		}
	}
	return found;
}

// Runs an example's module, through examplesPlugin, unless the example has problems.
function runOf(
	name: string,
	problems: readonly string[],
	module: ExampleModule,
): () => Promise<void> {
	return async () => {
		if (problems.length > 0) {
			throw new Error(
				`${name} doesn't run until its problems are fixed:\n${problems.join('\n')}`,
			);
		}
		await import(module.path);
	};
}

/**
Checks every example in the files whose doc comments are checked: those lint checks, without specs
(scripts/lib/workspace.ts). It reads each one as lint does, type-checks it with its file's tsconfig
against its module's exports, as though it imported them, and readies it to run.
@param root - The repository's root.
@returns Each example's verdict, by file and then by line.
@throws An {@link Error} when a tsconfig can't be read, or its options are wrong, such as an
`extends` that's missing, rather than checking with the options it could read.
@example
```ts no-run
const verdicts = await checkExamples('.');
const failing = verdicts.filter(({ problems }) => problems.length > 0);
```
*/
export async function checkExamples(root: string): Promise<Verdict[]> {
	const files = await documentedFilesIn(root);
	const found = files.flatMap(({ file, tsconfig }) => foundIn(root, file, tsconfig));
	const checked = found.flatMap((example) =>
		example.checked === undefined ? [] : [example.checked],
	);
	const byTsconfig = Map.groupBy(checked, (example) => example.tsconfig);
	const errorsOf = new Map(
		byTsconfig.entries().flatMap(([tsconfig, examples]) => {
			return typeErrors(
				tsconfig,
				examples.map(({ module }) => module),
			);
		}),
	);
	return found.map(({ name, problems, checked: example }) => {
		if (example === undefined) {
			return { name, problems, run: undefined };
		}
		const errors = errorsOf.get(example.module);
		// Every example whose text is one fence was type-checked.
		assert.ok(errors !== undefined);
		const all = [...problems, ...errors];
		return {
			name,
			problems: all,
			run: example.isRunnable ? runOf(name, all, example.module) : undefined,
		};
	});
}

// The path of an example's module: its file's path, then which of the file's examples it is. The
// check joins it with `\` on Windows, and Vite may hand it back with `/`.
const examplePath = new RegExp(
	String.raw`^(?<file>.+)[\\\/](?<number>[1-9]\d*)_${RegExp.escape(exampleFileName)}$`,
	'v',
);

/**
Makes the Vite plugin that serves the module that runs each example, at the path lint lints its code
at: under its file, so its import of the file's exports is `../<file>`, and ending in `.ts`, so that
Vite strips its types whatever the file's extension.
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
			const source = sourceOf(file, readFileSync(file, 'utf8'));
			const example = examplesIn(source)
				.filter((tag) => isExample(tag))
				.at(number - 1);
			if (example === undefined) {
				throw new Error(`${file} has no example ${String(number)}.`);
			}
			return runModule(file, example, exportsFrom(source));
		},
	};
}
