// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Lints every file with only the link and citation rules (CONTRIBUTING.md, "Links and citations"),
// without type information, so it takes seconds (`pnpm check:links`). The pre-commit hook runs it
// when Markdown changes, because renaming or deleting a doc or a heading breaks links and citations
// in files that weren't staged. `pnpm lint` runs the same rules with the rest.

import path from 'node:path';

import { ESLint } from 'eslint';

import { code } from './lib/workspace.ts';

const rules: ReadonlySet<string> = new Set(['local/markdown-links', 'local/citations']);

const eslint = new ESLint({
	cwd: path.resolve(import.meta.dirname, '..'),
	overrideConfig: {
		files: [code],
		languageOptions: { parserOptions: { projectService: false } },
	},
	ruleFilter: ({ ruleId }) => rules.has(ruleId),
});
const results = await eslint.lintFiles(['.']);
const formatter = await eslint.loadFormatter('stylish');
process.stdout.write(await formatter.format(results));
if (ESLint.getErrorResults(results).length > 0) {
	process.exitCode = 1;
}
