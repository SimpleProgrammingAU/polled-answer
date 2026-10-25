// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Lints code with typescript-eslint's strict and stylistic type-checked rules, unicorn's rules and the local rules; doc comments with eslint-plugin-jsdoc and eslint-plugin-tsdoc (CONTRIBUTING.md, "Doc comments"); and Markdown with @eslint/markdown's recommended rules and a few more. Prettier does the formatting.

import { readdirSync } from 'node:fs';
import path from 'node:path';

import js from '@eslint/js';
import markdown from '@eslint/markdown';
import prettier from 'eslint-config-prettier';
import jsdoc, { getJsdocProcessorPlugin } from 'eslint-plugin-jsdoc';
import tsdoc from 'eslint-plugin-tsdoc';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, globalIgnores, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

import { determinism } from './eslint/determinism.ts';
import { enumTag } from './eslint/enum-tag.ts';
import { licenseHeader } from './eslint/license-header.ts';
import { packageVersion, versionTags } from './eslint/version-tags.ts';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

// Every JavaScript and TypeScript extension that ESLint and typescript-eslint lint by default.
const extensions = '{js,mjs,cjs,ts,mts,cts}';
const code = `**/*.${extensions}`;

// Where doc comments are required and checked. Config files are outside it, so their default exports
// need none.
const documented = ['packages/*/src/**', 'packages/*/scripts/**', 'eslint', 'scripts/**'].map(
	(directory) => `${directory}/*.${extensions}`,
);

// Each @example's code, which the examples processor lints as a file of its own, named
// `<file>/<n>_jsdoc-example.ts`.
const example = '**/*_jsdoc-example.ts';
const undocumented = [`**/*.spec.${extensions}`, example];

const local = {
	rules: {
		'license-header': licenseHeader(Temporal.Now.plainDateISO().year),
		'version-tags': versionTags,
		'enum-tag': enumTag,
	},
};

const packages = path.resolve(import.meta.dirname, 'packages');

/**
Gates `@since` and `@deprecated` on the version in `directory`'s package.json, read when lint runs.
@param {string} directory - The package's directory.
@param {string[]} files - The files the package's version applies to.
@returns {import('eslint').Linter.Config} The config.
*/
function versionTagsFor(directory, files) {
	const version = packageVersion(path.resolve(import.meta.dirname, directory));
	return {
		files,
		ignores: undocumented,
		rules: { 'local/version-tags': ['error', { version }] },
	};
}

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
		// Every source file carries its licence (see LICENSE). An example's code doesn't.
		files: [code],
		ignores: [example],
		plugins: { local },
		rules: {
			'local/license-header': 'error',
		},
	},
	determinism,
	{
		// Lints each @example's code as TypeScript, as a file of its own.
		files: documented,
		ignores: undocumented,
		plugins: {
			examples: getJsdocProcessorPlugin({
				parser: ts.parser,
				matchingFileName: 'jsdoc-example.ts',
				exampleCodeRegex: /^\s*```ts\n([\s\S]*?)\n```\s*$/v,
			}),
		},
		processor: 'examples/examples',
	},
	{
		// Doc comments: every export, and every public member of one, has one; every doc comment is
		// complete and valid TSDoc. TypeDoc checks links (typedoc.config.js).
		files: documented,
		ignores: undocumented,
		extends: [jsdoc.configs['flat/recommended-tsdoc-error']],
		plugins: { local, tsdoc },
		settings: {
			jsdoc: {
				mode: 'typescript',
				// TSDoc spells @template as @typeParam, and has no @alias.
				tagNamePreference: { alias: false, template: 'typeParam' },
			},
		},
		rules: {
			'tsdoc/syntax': 'error',
			'local/enum-tag': 'error',
			'jsdoc/require-jsdoc': [
				'error',
				{
					publicOnly: true,
					// Its fix inserts an empty block with `*` prefixes.
					enableFixer: false,
					exemptEmptyConstructors: false,
					require: {
						FunctionDeclaration: true,
						ClassDeclaration: true,
						MethodDefinition: true,
					},
					contexts: [
						'ExportNamedDeclaration > VariableDeclaration',
						'TSInterfaceDeclaration',
						'TSTypeAliasDeclaration',
						'TSPropertySignature',
						'TSMethodSignature',
						'PropertyDefinition',
					],
				},
			],
			'jsdoc/require-description': ['error', { contexts: ['any'] }],
			'jsdoc/informative-docs': ['error', { excludedTags: ['example'] }],
			'jsdoc/require-param': ['error', { enableFixer: false }],
			'jsdoc/require-returns-check': ['error', { exemptAsync: false }],
			'jsdoc/require-throws': 'error',
			'jsdoc/require-throws-description': 'error',
			'jsdoc/require-template': 'error',
			'jsdoc/require-template-description': 'error',
			'jsdoc/check-template-names': 'error',
			'jsdoc/require-example': [
				'error',
				{
					enableFixer: false,
					contexts: [
						'ExportNamedDeclaration > FunctionDeclaration',
						'ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > :matches(ArrowFunctionExpression, FunctionExpression)',
						'ExportNamedDeclaration > ClassDeclaration',
					],
				},
			],
			'jsdoc/no-bad-blocks': 'error',
			// The house style: no `*` prefixes, and a hyphen before each description.
			'jsdoc/require-asterisk-prefix': ['error', 'never'],
			'jsdoc/require-hyphen-before-param-description': [
				'error',
				'always',
				{ tags: { typeParam: 'always' } },
			],
			// `typed: true` would reject @enum, which TypeDoc reads.
			'jsdoc/check-tag-names': ['error', { typed: false }],
			// It wants a space before the closing `*/`, which unicorn removes.
			'jsdoc/check-alignment': 'off',
			'jsdoc/escape-inline-tags': ['error', { enableFixer: true, fixType: 'backticks' }],
			'jsdoc/no-restricted-syntax': [
				'error',
				{
					contexts: [
						{
							context: 'any',
							comment:
								'JsdocBlock:has(JsdocTag[tag="example"]:not([description=/^```ts\\n[\\s\\S]*\\n```$/]))',
							message: 'Write each @example as one ```ts fence.',
						},
					],
				},
			],
		},
	},
	versionTagsFor(
		'.',
		['eslint', 'scripts/**'].map((directory) => `${directory}/*.${extensions}`),
	),
	...readdirSync(packages).map((name) =>
		versionTagsFor(`packages/${name}`, [`packages/${name}/{src,scripts}/**/*.${extensions}`]),
	),
	{
		// An example's code: a snippet, read without type information.
		files: [example],
		extends: [ts.configs.disableTypeChecked],
		rules: {
			'@typescript-eslint/no-unused-vars': 'off',
			'no-console': 'off',
			'unicorn/filename-case': 'off',
		},
	},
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
