// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Linter } from 'eslint';

import { codeIn, specs } from '../scripts/lib/workspace.ts';

/** The rules `apiSpecs` sets, for linting with only them (`ESLint`'s `ruleFilter`). */
export const apiSpecRules: ReadonlySet<string> = new Set([
	'no-restricted-imports',
	'no-restricted-syntax',
]);

/**
Holds the API's specs to `testApp()`, which checks every response against openapi.json: a spec
imports nothing dynamically, so lint sees each import, and never imports `buildApp`. `app.spec.ts`
may, since it checks the document itself, and `/health`, which is outside the contract. Bare
`Fastify()` apps are left alone: a module's spec builds one to test the module apart from
`buildApp`, and a list of those specs would grow with each. It must come after the shared rules,
because flat config replaces a rule's options rather than merging them.
*/
export const apiSpecs: Linter.Config = {
	name: 'polled-answer/api-specs',
	// Both globs must match.
	files: [[codeIn('packages/api'), specs]],
	ignores: ['packages/api/src/app.spec.ts'],
	rules: {
		'no-restricted-imports': [
			'error',
			{
				patterns: [
					{
						// From any directory, under either extension that resolves to app.ts.
						regex: String.raw`(?:^|/)app\.[jt]s$`,
						importNames: ['buildApp'],
						message:
							'A route\'s spec injects through testApp(), from test-app.ts, which checks every response against openapi.json (docs/api-conventions.md, "Schemas and the OpenAPI document").',
					},
				],
			},
		],
		'no-restricted-syntax': [
			'error',
			{
				selector: 'ImportExpression',
				message: 'Import statically, so lint can see what a spec imports.',
			},
		],
	},
};
