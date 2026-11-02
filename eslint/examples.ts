// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import type { Linter, Rule } from 'eslint';
import { getJsdocProcessorPlugin } from 'eslint-plugin-jsdoc';
import ts from 'typescript-eslint';

import { exampleFence, exampleTagsIn, fenceProblem } from '../scripts/lib/examples.ts';
import { exampleCode, exampleFileName, undocumented } from '../scripts/lib/workspace.ts';

/**
Rejects an `@example` whose text isn't one fence, reading each doc comment's tags with the reader the
examples check uses (scripts/lib/examples.ts), so the two accept the same fences.
*/
export const exampleFenceRule: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: { description: 'Require each `@example` to be one `ts` or `ts no-run` fence' },
		schema: [],
		messages: { fence: fenceProblem },
	},
	create: (context) => {
		const { sourceCode } = context;
		return {
			Program() {
				const comments = sourceCode
					.getAllComments()
					.filter(({ type, value }) => type === 'Block' && /^\*\s/v.test(value));
				for (const { value, loc } of comments) {
					assert.ok(loc !== undefined && loc !== null);
					for (const tag of exampleTagsIn(`/*${value}*/`)) {
						if (tag.example !== undefined) {
							continue;
						}
						const line = loc.start.line + tag.line;
						context.report({
							loc: { start: { line, column: 0 }, end: { line: line + 1, column: 0 } },
							messageId: 'fence',
						});
					}
				}
			},
		};
	},
};

/**
Lints each `@example` in some files (CONTRIBUTING.md, "Examples"). {@link exampleFenceRule} rejects
one that isn't one fence, and the processor lints its code as TypeScript, no-run ones included, as a
file of its own, `<file>/<n>_jsdoc-example.ts`, which the examples check type-checks and runs under
the same name. That code is a snippet, read without type information, whose module's exports are in
scope.
@param files - Globs for the files whose examples are linted.
@returns The configs: the processor's, then those for an example's code. They must come after the
shared rules, which they change for an example's code.
@example
```ts
const configs = examples(['scripts/**']).length; // 3
```
*/
export function examples(files: readonly string[]): Linter.Config[] {
	return [
		{
			name: 'polled-answer/examples',
			files: [...files],
			ignores: [...undocumented],
			plugins: {
				examples: {
					...getJsdocProcessorPlugin({
						parser: ts.parser,
						matchingFileName: exampleFileName,
						exampleCodeRegex: exampleFence,
					}),
					rules: { fence: exampleFenceRule },
				},
			},
			processor: 'examples/examples',
			rules: { 'examples/fence': 'error' },
		},
		{ ...ts.configs.disableTypeChecked, files: [exampleCode] },
		{
			name: 'polled-answer/example-code',
			files: [exampleCode],
			rules: {
				'@typescript-eslint/no-unused-vars': 'off',
				'no-console': 'off',
				'unicorn/filename-case': 'off',
				// An example's module's exports are in scope, so it imports only from packages.
				'@typescript-eslint/no-restricted-imports': [
					'error',
					{
						patterns: [
							{
								regex: '^[./]',
								message:
									"An example imports only from packages: its module's exports are already in scope.",
							},
						],
					},
				],
			},
		},
	];
}
