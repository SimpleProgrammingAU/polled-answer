// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Linter } from 'eslint';
import { getJsdocProcessorPlugin } from 'eslint-plugin-jsdoc';
import ts from 'typescript-eslint';

import { exampleFence, fenceProblem } from '../scripts/lib/examples.ts';
import { exampleCode, exampleFileName, undocumented } from '../scripts/lib/workspace.ts';

/**
jsdoc/no-restricted-syntax's context that rejects an `@example` whose text isn't one fence, by the
grammar the examples check reads it with (scripts/lib/examples.ts). esquery takes the regex inside
the selector, as its source.
*/
export const exampleFenceRestriction = {
	/** Every doc comment. */
	context: 'any',
	/** The selector for a doc comment with such an `@example`. */
	comment: `JsdocBlock:has(JsdocTag[tag="example"]:not([description=/${exampleFence.source}/u]))`,
	/** What lint says of it, as the check does. */
	message: fenceProblem,
};

/**
Lints each `@example` in some files (CONTRIBUTING.md, "Examples"). The processor lints its code as
TypeScript, no-run ones included, as a file of its own, `<file>/<n>_jsdoc-example.ts`, which the
examples check type-checks and runs under the same name. That code is a snippet, read without type
information, whose module's exports are in scope.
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
				examples: getJsdocProcessorPlugin({
					parser: ts.parser,
					matchingFileName: exampleFileName,
					exampleCodeRegex: exampleFence,
				}),
			},
			processor: 'examples/examples',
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
