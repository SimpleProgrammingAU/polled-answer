// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import type { ESLint } from 'eslint';

import config from '../eslint.config.js';

const root = path.resolve(import.meta.dirname, '..');

/**
Options for linting with the repository's own config and only some of its rules, as lint's specs
do. The config is imported here rather than left for ESLint to load, so the modules it imports are
the ones coverage sees. Type information is off, so code can be linted at paths no tsconfig
includes, and the rules kept must be ones that don't need it.
@param ruleFilter - Which rules to run, as `ESLint`'s `ruleFilter` option takes them.
@returns The options, for `new ESLint`, from the repository's root.
@example
```ts
import { ESLint } from 'eslint';
const eslint = new ESLint(lintingOnly(({ ruleId }) => ruleId === 'no-var'));
const [result] = await eslint.lintText('var count = 1;\n', { filePath: 'scripts/fixture.ts' });
const ruleIds = result?.messages.map((message) => message.ruleId); // ['no-var']
```
*/
export function lintingOnly(ruleFilter: NonNullable<ESLint.Options['ruleFilter']>): ESLint.Options {
	return {
		cwd: root,
		overrideConfigFile: true,
		overrideConfig: [
			...config,
			{ languageOptions: { parserOptions: { projectService: false } } },
		],
		ruleFilter,
	};
}
