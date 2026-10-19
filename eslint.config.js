// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Lints code with typescript-eslint's strict and stylistic type-checked rules, unicorn's rules and the local rules, and Markdown with @eslint/markdown's recommended rules and a few more. Prettier does the formatting.

import path from 'node:path';

import js from '@eslint/js';
import markdown from '@eslint/markdown';
import prettier from 'eslint-config-prettier';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, globalIgnores, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

import { determinism } from './eslint/determinism.ts';
import { licenseHeader } from './eslint/license-header.ts';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

// Every JavaScript and TypeScript extension that ESLint and typescript-eslint lint by default.
const code = '**/*.{js,mjs,cjs,ts,mts,cts}';

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	// Deliberately breaks the determinism rules, for eslint/determinism.spec.ts to lint.
	globalIgnores(['eslint/fixtures/**']),
	{
		files: [code],
		extends: [
			js.configs.recommended,
			ts.configs.strictTypeChecked,
			ts.configs.stylisticTypeChecked,
			unicorn.configs.all,
			prettier,
		],
		languageOptions: {
			globals: globals.node,
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off',

			// General
			eqeqeq: ['error', 'smart'],
			'no-console': ['warn', { allow: ['warn', 'error'] }],
			'no-var': 'error',
			'prefer-const': 'error',
			'object-shorthand': 'error',

			// TypeScript
			'@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
			'@typescript-eslint/consistent-type-imports': [
				'error',
				{ prefer: 'type-imports', fixStyle: 'inline-type-imports' },
			],
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					destructuredArrayIgnorePattern: '^_',
				},
			],

			// Unicorn: starting from `all`; disable rules here as they prove unwanted.
			'unicorn/filename-case': ['error', { case: 'kebabCase' }],
			'unicorn/no-barrel-files': 'off',
			'unicorn/name-replacements': [
				'error',
				{
					// Names other APIs choose: Fastify's `request.params`, and Node's `process.env`.
					allowList: {
						params: true,
						env: true,
					},
				},
			],
			'unicorn/single-line-block-comment-style': 'off',
		},
	},
	{
		// JSON has null, such as a list's `nextCursor` on its last page.
		files: ['packages/api/**/*.ts'],
		rules: {
			'unicorn/no-null': 'off',
		},
	},
	{
		// Every source file carries its licence (see LICENSE).
		files: [code],
		plugins: {
			local: { rules: { 'license-header': licenseHeader(Temporal.Now.plainDateISO().year) } },
		},
		rules: {
			'local/license-header': 'error',
		},
	},
	determinism,
	{
		files: ['**/*.md'],
		extends: [markdown.configs.recommended],
		// The docs use GFM tables.
		language: 'markdown/gfm',
		// Each ADR opens with YAML front matter, which would otherwise parse as a thematic break and a
		// heading.
		languageOptions: { frontmatter: 'yaml' },
		rules: {
			'markdown/no-bare-urls': 'error',
			// Only among siblings, so a heading such as "Context" may repeat under different parents.
			'markdown/no-duplicate-headings': ['error', { checkSiblingsOnly: true }],
			// So the docs render the same on Bitbucket, GitHub and npm.
			'markdown/no-html': 'error',
			// GitHub's heading ids are lowercase, and browsers match fragments exactly.
			'markdown/no-missing-link-fragments': ['error', { ignoreCase: false }],
			'markdown/table-column-count': ['error', { checkMissingCells: true }],
		},
	},
);
