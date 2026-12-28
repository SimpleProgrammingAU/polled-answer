// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Lints code, and the Svelte files of the website and its design system, with typescript-eslint's strict and stylistic type-checked rules, unicorn's rules and the local rules; Svelte files with eslint-plugin-svelte's recommended rules too; doc comments with eslint-plugin-jsdoc and eslint-plugin-tsdoc (CONTRIBUTING.md, "Doc comments"); Markdown with @eslint/markdown's recommended rules and a few more; links and citations between them with two local rules (CONTRIBUTING.md, "Links and citations"); and the glossary's terms in both with another (CONTRIBUTING.md, "Glossary terms"); and the JSON that others read, such as the machine-readable files in docs/methods/, with @eslint/json's recommended rules. It rejects an API spec that imports buildApp rather than injecting through testApp() (eslint/api-specs.ts). Prettier does the formatting.

import path from 'node:path';

import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsdoc from 'eslint-plugin-jsdoc';
import tsdoc from 'eslint-plugin-tsdoc';
import unicorn from 'eslint-plugin-unicorn';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

import { apiSpecs } from './eslint/api-specs.ts';
import { avoidedTerms } from './eslint/avoided-terms.ts';
import { citations } from './eslint/citations.ts';
import { determinism } from './eslint/determinism.ts';
import { enumTag } from './eslint/enum-tag.ts';
import { examples } from './eslint/examples.ts';
import { inlineExports } from './eslint/inline-exports.ts';
import { json } from './eslint/json-plugin.ts';
import { licenseHeader } from './eslint/license-header.ts';
import { markdownLinks } from './eslint/markdown-links.ts';
import { markdown } from './eslint/markdown-plugin.ts';
import { apiDeclarations, apiFunctionsAndClasses, apiMembers } from './eslint/package-api.ts';
import { functions, returnsTag, untypedFunctions } from './eslint/returns-tag.ts';
import { componentProps, svelteConfigs } from './eslint/svelte.ts';
import { versionTags } from './eslint/version-tags.ts';
import {
	code,
	codeIn,
	documentedCode,
	exampleCode,
	ignored,
	packageVersion,
	svelteFiles,
	undocumented,
} from './scripts/lib/workspace.ts';

// Where doc comments are required and checked, as globs, with the directory whose package.json
// versions them (scripts/lib/workspace.ts). Config files are outside them, so their default exports
// need none.
const documentedFiles = documentedCode(import.meta.dirname);
const documented = documentedFiles.flatMap(({ files }) => files);

// The words GLOSSARY.md avoids that lint flags (CONTRIBUTING.md, "Glossary terms"): only those
// almost never right here. Most, such as `vote` and `key`, are ordinary words elsewhere.
/* eslint-disable local/avoided-terms -- The list names the words it flags. */
const avoided = [
	'survey',
	'referendum',
	'pollster',
	'respondent',
	'electoral system',
	'tally method',
	'method version',
	'audit trail',
	'ledger',
	'returning officer',
	'proof of vote',
	'magic link',
];
/* eslint-enable local/avoided-terms */

const local = {
	rules: {
		'license-header': licenseHeader(Temporal.Now.plainDateISO().year),
		'version-tags': versionTags,
		'enum-tag': enumTag,
		'returns-tag': returnsTag,
		'inline-exports': inlineExports,
		'markdown-links': markdownLinks(import.meta.dirname),
		citations: citations(import.meta.dirname),
		'avoided-terms': avoidedTerms(import.meta.dirname, avoided),
	},
};

/**
Gates `@since` and `@deprecated` on the version in `directory`'s package.json, read when lint runs.
@param {string} directory - The package's directory.
@param {readonly string[]} files - The files the package's version applies to.
@returns {import('eslint').Linter.Config} The config.
*/
function versionTagsFor(directory, files) {
	const version = packageVersion(path.resolve(import.meta.dirname, directory));
	return {
		files: [...files],
		ignores: [...undocumented],
		rules: { 'local/version-tags': ['error', { version }] },
	};
}

export default defineConfig(
	// What .gitignore ignores, and lint's fixtures (scripts/lib/workspace.ts).
	globalIgnores(ignored(import.meta.dirname)),
	{
		files: [code, svelteFiles],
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
				// The same for every file, since typescript-eslint loads a project again when it changes.
				extraFileExtensions: ['.svelte'],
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
					// Names other APIs choose: Fastify's `request.params`, Node's `process.env`, and
					// Svelte's `$props`.
					allowList: {
						params: true,
						env: true,
						Props: true,
					},
				},
			],
			'unicorn/single-line-block-comment-style': 'off',
		},
	},
	{
		// JSON has null, such as a list's `nextCursor` on its last page, or a Schulze strength that's
		// nothing in a trace. So do the browser's own functions, which the website calls.
		files: ['api', 'schemas', 'design-system', 'website'].map((name) =>
			codeIn(`packages/${name}`),
		),
		rules: {
			'unicorn/no-null': 'off',
		},
	},
	{
		// Every source file carries its licence (see LICENSE). An example's code doesn't.
		files: [code, svelteFiles],
		ignores: [exampleCode],
		plugins: { local },
		rules: {
			'local/license-header': 'error',
		},
	},
	{
		// The website and its design system have a licence of their own (docs/adr/0019-the-website-is-source-available-under-a-licence-of-its-own.md). Every Svelte file is one of theirs.
		files: [codeIn('packages/design-system'), codeIn('packages/website'), svelteFiles],
		ignores: [exampleCode],
		plugins: { local },
		rules: {
			'local/license-header': ['error', 'LicenseRef-Polled-Answer-Website'],
		},
	},
	{
		// Comments, strings and a Svelte file's text cite ADRs and doc sections that exist. An example's
		// code is checked in its doc comment.
		files: [code, svelteFiles],
		ignores: [exampleCode],
		plugins: { local },
		rules: {
			'local/citations': 'error',
		},
	},
	{
		// Comments, strings and a Svelte file's text use the glossary's terms, not the words it avoids.
		// An example's code is in a fence, which isn't checked.
		files: [code, svelteFiles],
		ignores: [exampleCode],
		plugins: { local },
		rules: {
			'local/avoided-terms': 'error',
		},
	},
	determinism,
	{
		// The engine, the website and the components must run in browsers that lack ES2025's iterator
		// helpers, which their tsconfig.src.json leaves out of their types, so they spread an iterator
		// into an array instead.
		files: [
			codeIn('packages/engine/src'),
			codeIn('packages/website/src'),
			codeIn('packages/design-system/src'),
			svelteFiles,
		],
		rules: {
			'unicorn/prefer-iterator-to-array': 'off',
			'unicorn/prefer-iterator-helpers': 'off',
		},
	},
	apiSpecs,
	...svelteConfigs,
	{
		// Doc comments: a package's API has them (eslint/package-api.ts), and every doc comment is
		// complete and valid TSDoc. TypeDoc checks links (typedoc.config.js).
		files: [...documented, svelteFiles],
		ignores: [...undocumented],
		extends: [jsdoc.configs['flat/recommended-tsdoc-error']],
		plugins: { local, tsdoc },
		settings: {
			jsdoc: {
				mode: 'typescript',
				// TSDoc spells @template as @typeParam, and has no @alias. TypeDoc allows @license,
				// @author and @import, but with jsdoc/check-values off nothing would check them.
				tagNamePreference: {
					alias: false,
					template: 'typeParam',
					license: false,
					author: false,
					import: false,
				},
			},
		},
		rules: {
			'tsdoc/syntax': 'error',
			'local/enum-tag': 'error',
			'local/inline-exports': 'error',
			'local/returns-tag': 'error',
			'jsdoc/require-jsdoc': [
				'error',
				{
					// Exact contexts rather than `publicOnly`, which would exempt `protected` members too.
					// Lint looks for an export where it's declared, so local/inline-exports requires
					// exports to be written there.
					require: { FunctionDeclaration: false },
					contexts: [...apiDeclarations, ...apiMembers],
					// Its fix inserts an empty block with `*` prefixes.
					enableFixer: false,
					exemptEmptyConstructors: false,
				},
			],
			'jsdoc/require-description': ['error', { contexts: ['any'] }],
			'jsdoc/informative-docs': ['error', { excludedTags: ['example'] }],
			// A destructured parameter takes one @param, under any name: tsdoc/syntax rejects the dotted
			// names jsdoc would want for its properties.
			'jsdoc/require-param': [
				'error',
				{
					contexts: [...functions],
					enableFixer: false,
					checkDestructured: false,
				},
			],
			'jsdoc/check-param-names': ['error', { checkDestructured: false }],
			// local/returns-tag decides @returns by a function's return type, and an accessor's or a
			// constructor's by its kind. It leaves a function without a return type to jsdoc, which goes
			// by its `return` statements.
			'jsdoc/require-returns': [
				'error',
				{ contexts: [...untypedFunctions], checkGetters: false },
			],
			// It has no contexts to narrow it to those, so it checks every function's body, and rejects
			// @returns where none returns a value. So a function typed as a value that never returns one,
			// such as `(): number { throw … }`, fails one rule or the other: its type should be `never`.
			'jsdoc/require-returns-check': ['error', { exemptAsync: false }],
			'jsdoc/require-throws': 'error',
			'jsdoc/require-throws-description': 'error',
			'jsdoc/require-template': 'error',
			'jsdoc/require-template-description': 'error',
			'jsdoc/check-template-names': 'error',
			'jsdoc/require-example': [
				'error',
				{ enableFixer: false, contexts: [...apiFunctionsAndClasses] },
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
			// It rejects `@since Unreleased`, which isn't semver. local/version-tags checks `@since`
			// instead, and the other tags it checks that TypeDoc allows, `@license`, `@author` and
			// `@import`, are rejected (`tagNamePreference`).
			'jsdoc/check-values': 'off',
			// Without its fixer, which wraps a scoped package's name only up to the `/`, and indents the
			// description's lines.
			'jsdoc/escape-inline-tags': ['error', { enableFixer: false }],
			'jsdoc/no-restricted-syntax': [
				'error',
				{
					contexts: [
						{
							// TypeScript reads braces straight after @throws as a type, so TypeDoc can't
							// resolve a link there to a built-in error.
							context: 'any',
							comment: String.raw`JsdocBlock:has(JsdocTag[tag="throws"]:not([description=/^An? \{@link [^}]+\}(?:\s|[,.;:]|$)/]))`,
							message:
								'Name the error after an article: `@throws A {@link RangeError} when …`.',
						},
					],
				},
			],
		},
	},
	{
		// A component's API is its props, which Storybook shows with their doc comments. The design
		// system's changelog says when each arrived, so they have no `@since`.
		files: [svelteFiles],
		rules: {
			'jsdoc/require-jsdoc': [
				'error',
				{
					require: { FunctionDeclaration: false },
					contexts: [...componentProps],
					enableFixer: false,
				},
			],
		},
	},
	...documentedFiles.map(({ versionedBy, files }) => versionTagsFor(versionedBy, files)),
	// Each @example's fence, and its code, as a file of its own (eslint/examples.ts). It comes after
	// the shared rules, which it changes for an example's code.
	...examples(documented),
	{
		files: ['**/*.md'],
		// The plugin is a copy of @eslint/markdown whose GFM parse fails on Markdown holding a node the
		// parser doesn't place, since five of its rules throw on such a node (eslint/markdown-plugin.ts).
		extends: [markdown.configs.recommended],
		// The docs use GFM tables.
		language: 'markdown/gfm',
		// Each ADR opens with YAML front matter, which would otherwise parse as a thematic break and a
		// heading.
		languageOptions: { frontmatter: 'yaml' },
		plugins: { local },
		rules: {
			'markdown/no-bare-urls': 'error',
			// Only among siblings, so a heading such as "Context" may repeat under different parents.
			'markdown/no-duplicate-headings': ['error', { checkSiblingsOnly: true }],
			// So the docs render the same on GitHub and npm.
			'markdown/no-html': 'error',
			// It honours a heading's own id, as in `## Title {#id}`, which GitHub doesn't, so
			// local/markdown-links checks a link within the file as it checks one to another file. The
			// HTML anchors it also reads can't appear, since markdown/no-html rejects them.
			'markdown/no-missing-link-fragments': 'off',
			'markdown/table-column-count': ['error', { checkMissingCells: true }],
			// Links, and citations, lead to files and headings that exist, by the ids GitHub gives.
			'local/markdown-links': 'error',
			'local/citations': 'error',
			// Text uses the glossary's terms, not the words it avoids.
			'local/avoided-terms': 'error',
		},
	},
	{
		// The JSON that others read: the machine-readable files in docs/methods/, whose spec versions
		// never change once merged (ADR 0012), the schemas, which never change once published (ADR
		// 0015), and what the API serves or is described by. JSON.parse keeps the last of two keys with
		// one name, and another language's parser may keep the first, so no-duplicate-keys makes sure
		// every reader reads the same file. The plugin is a copy of @eslint/json that also refuses a
		// byte-order mark, which some parsers fail on (eslint/json-plugin.ts).
		files: [
			'docs/methods/**/*.json',
			'packages/schemas/*/*.json',
			'packages/api/catalogue.json',
			'packages/api/openapi.json',
			'packages/api/scenarios.json',
		],
		extends: [json.configs.recommended],
		language: 'json/json',
	},
);
