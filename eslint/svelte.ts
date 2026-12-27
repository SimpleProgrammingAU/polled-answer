// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// How lint reads a Svelte file, and the code beside it that a browser runs: the rules that only they have, which come after the ones that all code shares.

import type { Linter } from 'eslint';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

import { codeIn, svelteFiles } from '../scripts/lib/workspace.ts';

/** Where a component's props are, which each need a doc comment, as contexts for jsdoc/require-jsdoc. */
export const componentProps: readonly string[] = [
	'TSInterfaceDeclaration[id.name="Props"] > TSInterfaceBody > *',
];

/**
Lints every Svelte file (CONTRIBUTING.md, "Svelte files") with eslint-plugin-svelte's recommended
rules, and with three of our own: a component's props are an `interface Props`, so that
{@link componentProps} finds them all; and how it looks is only ever in the design system's
components.css, so it has no `<style>` and no inline style, which the site's content security policy
would refuse anyway.
*/
export const svelteConfigs: Linter.Config[] = defineConfig(
	{
		files: [svelteFiles],
		extends: [svelte.configs.recommended, svelte.configs.prettier],
		languageOptions: { parserOptions: { parser: ts.parser } },
		rules: {
			'svelte/no-inline-styles': 'error',
			// A `$props()` with one prop that can be bound has to be a `let`, which only the Svelte rule knows.
			'prefer-const': 'off',
			'svelte/prefer-const': 'error',
			// A component's state is at the top of its script, and what it does assigns to it.
			'unicorn/no-top-level-assignment-in-function': 'off',
			'no-restricted-syntax': [
				'error',
				{
					selector: 'SvelteStyleElement',
					message:
						'How a component looks belongs in packages/design-system/components.css, not in a <style>.',
				},
				{
					selector:
						'VariableDeclarator[init.callee.name="$props"]:not([id.typeAnnotation.typeAnnotation.typeName.name="Props"])',
					message:
						'Declare the props in an `interface Props`, and give each a doc comment: `const { … }: Props = $props();`.',
				},
			],
		},
	},
	{
		// A component is named as it's written in markup, and so is its folder in the design system.
		// SvelteKit names a page's file, such as `+page.svelte`.
		files: ['packages/design-system/**/*.svelte', 'packages/website/src/parts/*.svelte'],
		rules: {
			'unicorn/filename-case': ['error', { case: 'pascalCase', checkDirectories: false }],
		},
	},
	{
		// What a browser gives the code it runs, such as `document`, which Node.js has none of.
		files: [svelteFiles, codeIn('packages/design-system'), codeIn('packages/website')],
		languageOptions: { globals: globals.browser },
	},
	{
		// The website is at the root of its domain, so an address needs no base path put before it.
		files: ['packages/website/**/*.svelte'],
		rules: { 'svelte/no-navigation-without-resolve': 'off' },
	},
	{
		// SvelteKit reads a page's options by these names.
		files: ['packages/website/src/routes/**/+*.ts'],
		rules: {
			'unicorn/consistent-boolean-name': ['error', { ignore: ['^(?:prerender|ssr|csr)$'] }],
		},
	},
);
