// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Finds each @example in the documented files and type-checks it against its module's exports, as though it imported them (CONTRIBUTING.md, "Examples"). examples.spec.ts runs the check.

import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { documentedDirectories } from './packages.ts';

/** An `@example`'s code. */
export interface Example {
	/** The line its code starts on, in its file. */
	readonly line: number;
	/** Its code, without the fence. */
	readonly code: string;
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

// An @example and its fence. Lint holds each to one ```ts fence, whose lines start their lines.
const fencedExample = /^[\t ]*@example\n```ts\n(?<code>[\s\S]*?)\n```$/gmv;
// Its opening fence, after which its code starts.
const opening = '```ts\n';

// Every JavaScript and TypeScript extension, as in eslint.config.js.
const extensions = '{js,mjs,cjs,ts,mts,cts}';

/**
Finds the examples in a module: each `@example` tag at the start of a line, followed by its fence.
@param text - The module's code.
@returns Each example's code, in order.
@example
```ts
examplesIn('@example\n```ts\nanswer(); // 42\n```'); // [{ line: 3, code: 'answer(); // 42' }]
```
*/
export function examplesIn(text: string): Example[] {
	return text
		.matchAll(fencedExample)
		.map((match) => {
			const start = match.index + match[0].indexOf(opening) + opening.length;
			return {
				line: text.slice(0, start).split('\n').length,
				code: String(match.groups?.code),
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

/**
Builds the module an example becomes: an import of every name its module exports, then its code.
@param file - Where the example is written.
@param number - Which of the file's examples it is, from 1.
@param example - Its code, and the line that starts on.
@param exports - What the file exports.
@returns The module, beside its own.
@example
```ts
exampleModule('/repo/src/answer.ts', 1, { line: 5, code: 'answer(); // 42' }, [{ name: 'answer', isType: false, isDefault: false }]); // { path: '/repo/src/answer.example-1.ts', text: "import { answer } from './answer.ts'; answer(); // 42", line: 5 }
```
*/
export function exampleModule(
	file: string,
	number: number,
	example: Example,
	exports: readonly Export[],
): ExampleModule {
	const { dir: directory, name, base } = path.parse(file);
	const names = exports.map(
		({ name: exported, isType, isDefault }) =>
			`${isType ? 'type ' : ''}${isDefault ? `default as ${exported}` : exported}`,
	);
	return {
		path: path.join(directory, `${name}.example-${String(number)}.ts`),
		text: `import { ${names.join(', ')} } from './${base}'; ${example.code}`,
		line: example.line,
	};
}

/**
Finds what an example mustn't do, which a type check wouldn't catch: a `declare`, whose name has no
value, so the example couldn't be copied as it is.
@param example - Its code, and the line that starts on.
@returns What's wrong, with the line of each, in its file.
@example
```ts
exampleProblems({ line: 5, code: 'declare const poll: string;' }); // ['line 5: An example declares nothing: build or import what it uses.']
```
*/
export function exampleProblems(example: Example): string[] {
	const source = ts.createSourceFile('example.ts', example.code, ts.ScriptTarget.Latest);
	return source.statements
		.filter((statement) => {
			const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : [];
			return modifiers?.some(({ kind }) => kind === ts.SyntaxKind.DeclareKeyword);
		})
		.map((statement) => {
			const { line } = source.getLineAndCharacterOfPosition(statement.getStart(source));
			return `line ${String(example.line + line)}: An example declares nothing: build or import what it uses.`;
		});
}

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
							tsconfig,
							example,
							module: exampleModule(absolute, index + 1, example, exports),
						};
					});
				});
		});
	});
}
