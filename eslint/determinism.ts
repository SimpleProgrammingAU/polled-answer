// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Linter } from 'eslint';

import { codeIn } from '../scripts/lib/workspace.ts';

const clock =
	'The engine, the verifier and their schemas read no clock: the same ballots and rules must give the same result at any time (docs/roadmap.md, "3. Guiding principles").';
const randomness =
	'The engine, the verifier and their schemas use no randomness except a seed committed before the poll opens (docs/roadmap.md, "3. Guiding principles").';
const locale =
	'The engine, the verifier and their schemas never depend on the machine\'s locale: comparisons must give the same order everywhere (docs/roadmap.md, "3. Guiding principles").';

/** The rules `determinism` sets, for linting with only them (`ESLint`'s `ruleFilter`). */
export const determinismRules: ReadonlySet<string> = new Set([
	'no-restricted-globals',
	'no-restricted-imports',
	'no-restricted-properties',
	'no-restricted-syntax',
]);

/**
Bans the ways code in the engine, the verifier and the schemas package could reach the clock, randomness or the locale.
The engine's golden tests are outside it: they use `node:crypto` to check each file they fetch
against its SHA-256 and to draw the worked examples' lot order, before they call `count`
(CONTRIBUTING.md, "Golden tests"). So are the script and the page that measure how fast it counts,
which time each count with the clock, though not the random polls they count, in
`performance/lib` (CONTRIBUTING.md, "Performance targets"). The script takes its golden poll, lot
order included, from the golden tests' tooling. And so are the cross-checks, which draw
each run's seed at random and run the independent implementations' containers, though not their
tooling, in `cross-checks/lib` (CONTRIBUTING.md, "Cross-checks").
Floating point can't be linted for: the engine's README says how vote quantities are typed instead
(ADR 0003). It must come after the shared rules, because flat config replaces a rule's options
rather than merging them.
*/
export const determinism: Linter.Config = {
	name: 'polled-answer/determinism',
	files: [codeIn('packages/engine'), codeIn('packages/schemas'), codeIn('packages/verifier')],
	ignores: [
		codeIn('packages/engine/golden'),
		'packages/engine/performance/senate.ts',
		codeIn('packages/engine/performance/browser'),
		'packages/engine/cross-checks/*.spec.ts',
	],
	rules: {
		'no-restricted-globals': [
			'error',
			{ name: 'Date', message: clock },
			{ name: 'performance', message: clock },
			{ name: 'crypto', message: randomness },
			{ name: 'Intl', message: locale },
		],
		'no-restricted-properties': [
			'error',
			{ object: 'Temporal', property: 'Now', message: clock },
			{ object: 'globalThis', property: 'Date', message: clock },
			{ object: 'globalThis', property: 'performance', message: clock },
			{ object: 'Math', property: 'random', message: randomness },
			{ object: 'globalThis', property: 'crypto', message: randomness },
			{ object: 'globalThis', property: 'Intl', message: locale },
			{ property: 'localeCompare', message: locale },
			{ property: 'toLocaleString', message: locale },
			{ property: 'toLocaleUpperCase', message: locale },
			{ property: 'toLocaleLowerCase', message: locale },
		],
		'no-restricted-syntax': [
			'error',
			{
				selector:
					'CallExpression[arguments.length=0][callee.property.name=/^(?:sort|toSorted)$/]',
				message:
					'Pass a comparator: the default sort compares UTF-16 strings, which orders numbers wrongly and hides what the order depends on.',
			},
		],
		'no-restricted-imports': [
			'error',
			{
				paths: [
					{ name: 'node:crypto', message: randomness },
					{ name: 'crypto', message: randomness },
					{ name: 'node:perf_hooks', message: clock },
					{ name: 'perf_hooks', message: clock },
				],
			},
		],
	},
};
