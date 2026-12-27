// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import markdown from '@eslint/markdown';
import { Linter, type ESLint } from 'eslint';
import * as svelteParser from 'svelte-eslint-parser';

/** The rules a spec turns on, by name. */
type Rules = NonNullable<ESLint.Plugin['rules']>;

/**
The root of the fixture repository, which has docs, ADRs and a glossary of its own. The specs of the
rules that read them lint files there.
*/
export const fixtureRoot = path.join(import.meta.dirname, 'fixtures', 'repository');

/**
Joins lines into a file's text, which ends with a line break, as Markdown's does.
@param lines - The file's lines.
@returns The text.
@example
```ts
const text = source('# Title', '', 'Text.'); // '# Title\n\nText.\n'
```
*/
export function source(...lines: string[]): string {
	return `${lines.join('\n')}\n`;
}

/**
Config that turns some local rules on, for code, for Svelte files and for Markdown. It parses Markdown as
eslint.config.js does: as GFM, with YAML front matter. But it uses `@eslint/markdown` as published,
not the copy eslint.config.js lints with (eslint/markdown-plugin.ts), whose parse fails on a node
the parser doesn't place. So the local rules still meet such nodes here, and how they handle them
stays tested.
@param rules - The rules, by name. Each is on as `local/<name>`, for the languages it lints: those
in its meta, or both when it names none.
@returns The config: a block for `.js` files, then one for `.svelte` files and one for `.md` files.
@example
```ts
const languages = fixtureConfig({}).map((block) => block.language); // [undefined, undefined, 'markdown/gfm']
```
*/
export function fixtureConfig(rules: Rules): Linter.Config[] {
	const local = { rules };
	// ESLint throws on a rule that's on for a language its meta leaves out.
	const on = (language: string): Linter.RulesRecord => {
		const names = Object.entries(rules)
			.filter(([, rule]) => {
				const languages = rule.meta?.languages;
				return languages === undefined || languages.includes(language);
			})
			.map(([name]) => [`local/${name}`, 'error'] as const);
		return Object.fromEntries(names);
	};
	return [
		{ files: ['**/*.js'], plugins: { local }, rules: on('js/js') },
		{
			files: ['**/*.svelte'],
			plugins: { local },
			languageOptions: { parser: svelteParser },
			rules: on('js/js'),
		},
		{
			files: ['**/*.md'],
			plugins: { markdown, local },
			language: 'markdown/gfm',
			languageOptions: { frontmatter: 'yaml' },
			rules: on('markdown/gfm'),
		},
	];
}

/**
Lints code, or a Svelte file or Markdown when the file ends `.svelte` or `.md`, with some local
rules, as though it were a file in a repository. The file needn't exist.
@param text - The file's text.
@param file - Where the file is, from the repository's root.
@param rules - The rules, by name, as {@link fixtureConfig} takes them.
@param root - The repository's root: the fixture repository, unless a spec lints in a copy it
changes.
@returns What the rules report.
@example
```ts
import type { Rule } from 'eslint';
const everywhere: Rule.RuleModule = { create: (context) => ({ Program: (node) => { context.report({ node, message: 'Linted.' }); } }) };
const messages = lintInFixture('const a = 1;\n', 'src/fixture.js', { everywhere }).map((message) => message.message); // ['Linted.']
```
*/
export function lintInFixture(
	text: string,
	file: string,
	rules: Rules,
	root = fixtureRoot,
): Linter.LintMessage[] {
	const linter = new Linter({ cwd: root });
	return linter.verify(text, fixtureConfig(rules), path.join(root, file));
}
