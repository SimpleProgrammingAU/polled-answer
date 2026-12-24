// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The one order in which docs/methods/ is checked and what the API serves is made from it: every check runs, and nothing is made until none of them finds anything.

import type { CatalogueMethod } from '../../packages/api/src/catalogue.ts';
import type { StoredScenario } from '../../packages/api/src/scenario.ts';
import { methodCatalogue } from './catalogue.ts';
import { mergedViolations, type BranchFiles } from './merged.ts';
import { methodsViolations } from './methods.ts';
import { scenariosViolations, storedScenarios } from './scenarios.ts';

/** What the files that the API serves hold, made from docs/methods/. */
export interface MadeFiles {
	/** The method catalogue, for packages/api/catalogue.json. */
	readonly catalogue: readonly CatalogueMethod[];
	/** The scenarios, for packages/api/scenarios.json. */
	readonly scenarios: readonly StoredScenario[];
}

/** What checking docs/methods/ gives: what's made from it, or what stops anything being made. */
export type MethodsCheck =
	| {
			/** Left out, since nothing breaks the rules. */
			readonly violations?: undefined;
			/** What's made. */
			readonly made: MadeFiles;
	  }
	| {
			/** A message for each problem, of which there's at least one. */
			readonly violations: readonly string[];
			/** Left out, since something breaks the rules. */
			readonly made?: undefined;
	  };

/**
Checks docs/methods/ against every rule its files have, and makes what the API serves from it once nothing breaks them. Making it depends on those rules, so nothing is made otherwise.
@param files - The repository's files, and those where the branch left the main branch.
@returns What's made, or a message for each problem.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
@example
```ts
const base = { files: [], read: () => '{}' };
const { violations } = checkMethods({ list: () => [], read: () => '{}', pages: [], root: process.cwd(), base }); // ['docs/methods/references.json: file/references is missing.']
```
*/
export function checkMethods(files: BranchFiles): MethodsCheck {
	const violations = [
		...methodsViolations(files),
		...scenariosViolations(files),
		...mergedViolations(files),
	];
	return violations.length === 0
		? { made: { catalogue: methodCatalogue(files), scenarios: storedScenarios(files) } }
		: { violations };
}
