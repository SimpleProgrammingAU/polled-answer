// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Lints code with typescript-eslint's strict and stylistic type-checked rules, unicorn's rules and the local rules; doc comments with eslint-plugin-jsdoc and eslint-plugin-tsdoc (CONTRIBUTING.md, "Doc comments"); Markdown with @eslint/markdown's recommended rules and a few more; links and citations between them with two local rules (CONTRIBUTING.md, "Links and citations"); and the glossary's terms in both with another (CONTRIBUTING.md, "Glossary terms"). Prettier does the formatting.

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

import { avoidedTerms } from './eslint/avoided-terms.ts';
import { citations } from './eslint/citations.ts';
import { determinism } from './eslint/determinism.ts';
import { enumTag } from './eslint/enum-tag.ts';
import { inlineExports } from './eslint/inline-exports.ts';
import { licenseHeader } from './eslint/license-header.ts';
import { markdownLinks } from './eslint/markdown-links.ts';
import { versionTags } from './eslint/version-tags.ts';
import { packageVersion, workspacePackages } from './scripts/lib/packages.ts';

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

// Every JavaScript and TypeScript extension that ESLint and typescript-eslint lint by default.
const extensions = '{js,mjs,cjs,ts,mts,cts}';
const code = `**/*.${extensions}`;

// Where doc comments are required and checked, with the directory whose package.json versions them:
// each package's `src` and `scripts`, and the repository's own tooling. Config files are outside
// them, so their default exports need none.
const documentedFiles = [
	{ versionedBy: '.', directories: ['eslint/**', 'scripts/**'] },
	...workspacePackages(import.meta.dirname).map((name) => {
		return {
			versionedBy: `packages/${name}`,
			directories: [`packages/${name}/src/**`, `packages/${name}/scripts/**`],
		};
	}),
].map(({ versionedBy, directories }) => {
	const files = directories.map((directory) => `${directory}/*.${extensions}`);
	return { versionedBy, files };
});
const documented = documentedFiles.flatMap(({ files }) => files);

// Each @example's code, which the examples processor lints as a file of its own, named
// `<file>/<n>_jsdoc-example.ts`.
const example = '**/*_jsdoc-example.ts';
const undocumented = [`**/*.spec.${extensions}`, example];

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
		'inline-exports': inlineExports,
		'markdown-links': markdownLinks(import.meta.dirname),
		citations: citations(import.meta.dirname),
		'avoided-terms': avoidedTerms(import.meta.dirname, avoided),
	},
};

// What an export statement declares, and the members of those that are API: all but `private` and
// `#name` ones. Lint looks for an export where it's declared, so local/inline-exports requires
// exports to be written there.
const exportedDeclarations = [
	'ExportNamedDeclaration > :matches(FunctionDeclaration, TSDeclareFunction, ClassDeclaration, TSInterfaceDeclaration, TSTypeAliasDeclaration)',
	// A variable's doc comment sits above the `export`, where jsdoc only looks from the statement.
	'ExportNamedDeclaration[declaration.type="VariableDeclaration"]',
	'ExportDefaultDeclaration',
];
const exportedMembers = [
	':matches(ExportNamedDeclaration, ExportDefaultDeclaration) > ClassDeclaration > ClassBody > :matches(PropertyDefinition, MethodDefinition, AccessorProperty, TSAbstractPropertyDefinition, TSAbstractMethodDefinition):not([accessibility="private"], [key.type="PrivateIdentifier"])',
	'ExportNamedDeclaration > TSInterfaceDeclaration > TSInterfaceBody > :matches(TSPropertySignature, TSMethodSignature)',
];

// Every function with a body.
const functions = ['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression'];
// A function with no body: an interface's or object type's method, an abstract method, an overload's
// signature or a `declare`d function. A method is matched on itself, not its function, because jsdoc
// reads an undocumented abstract method's function as documented by its class's doc comment.
const bodiless =
	':matches(TSMethodSignature, TSAbstractMethodDefinition, MethodDefinition[value.type="TSEmptyBodyFunctionExpression"], TSDeclareFunction)';
// The return types that mean a function returns nothing.
const nothing = '/^TS(?:Undefined|Void|Never)Keyword$/';

/**
Matches a function whose return type is `void`, `undefined` or `never`, or a `Promise` of one.
@param {string} type - The path from the matched node to its return type's annotation.
@returns {string} The selector.
*/
function returnsNothing(type) {
	return `:matches([${type}.type=${nothing}], [${type}.typeName.name="Promise"][${type}.typeArguments.params.0.type=${nothing}])`;
}

// A function with no body that returns nothing, other than a getter, whose promise is its property's
// value. An interface's method and a `declare`d function carry their own return type, and a class's
// method carries its function's.
const bodilessNothing = `${bodiless}:not([kind="get"]):matches(${returnsNothing('returnType.typeAnnotation')}, ${returnsNothing('value.returnType.typeAnnotation')})`;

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
	{
		// Comments and strings cite ADRs and doc sections that exist. An example's code is checked in
		// its doc comment.
		files: [code],
		ignores: [example],
		plugins: { local },
		rules: {
			'local/citations': 'error',
		},
	},
	{
		// Comments and strings use the glossary's terms, not the words it avoids. An example's code is
		// in a fence, which isn't checked.
		files: [code],
		ignores: [example],
		plugins: { local },
		rules: {
			'local/avoided-terms': 'error',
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
		// Doc comments: every export, and every member of one that isn't private, has one; every doc
		// comment is complete and valid TSDoc. TypeDoc checks links (typedoc.config.js).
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
			'local/inline-exports': 'error',
			'jsdoc/require-jsdoc': [
				'error',
				{
					// Exact contexts rather than `publicOnly`, which would exempt `protected` members too.
					require: { FunctionDeclaration: false },
					contexts: [...exportedDeclarations, ...exportedMembers],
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
					contexts: [...functions, bodiless],
					enableFixer: false,
					checkDestructured: false,
				},
			],
			'jsdoc/check-param-names': ['error', { checkDestructured: false }],
			'jsdoc/require-returns': [
				'error',
				{
					contexts: [
						...functions,
						// A function with no body has nothing to look in but its return type, and jsdoc
						// counts `Promise<void>` as a value. None is among the contexts above: jsdoc goes
						// by the first context that matches, which would then not force a @returns. A
						// setter has no return type, and `strict` rejects a missing one anywhere else.
						{
							context: `${bodiless}:matches([returnType], [value.returnType]):not(${bodilessNothing})`,
							forceRequireReturn: true,
						},
					],
				},
			],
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
						'ExportDefaultDeclaration > :matches(FunctionDeclaration, ClassDeclaration, ArrowFunctionExpression, FunctionExpression)',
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
			// Without its fixer, which wraps a scoped package's name only up to the `/`, and indents the
			// description's lines.
			'jsdoc/escape-inline-tags': ['error', { enableFixer: false }],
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
						{
							// TypeScript reads braces straight after @throws as a type, so TypeDoc can't
							// resolve a link there to a built-in error.
							context: 'any',
							comment: String.raw`JsdocBlock:has(JsdocTag[tag="throws"]:not([description=/^An? \{@link [^}]+\}(?:\s|[,.;:]|$)/]))`,
							message:
								'Name the error after an article: `@throws A {@link RangeError} when …`.',
						},
						{
							// require-returns-check goes by a function's body, so misses most functions
							// without one. With an `any` context here, jsdoc matches an exported
							// function's comment on its export, not on the function.
							context: `:matches(${bodilessNothing}, :matches(ExportNamedDeclaration, ExportDefaultDeclaration)[declaration.type="TSDeclareFunction"]${returnsNothing('declaration.returnType.typeAnnotation')})`,
							comment: 'JsdocBlock:has(JsdocTag[tag="returns"])',
							message: 'Leave out @returns: the function returns nothing.',
						},
					],
				},
			],
		},
	},
	...documentedFiles.map(({ versionedBy, files }) => versionTagsFor(versionedBy, files)),
	{
		// An example's code: a snippet, read without type information.
		files: [example],
		extends: [ts.configs.disableTypeChecked],
		rules: {
			'@typescript-eslint/no-unused-vars': 'off',
			'no-console': 'off',
			'unicorn/filename-case': 'off',
			// An example shows the call alone (CONTRIBUTING.md, "Examples").
			'@typescript-eslint/no-restricted-imports': [
				'error',
				{ patterns: [{ regex: '.', message: 'An example has no imports.' }] },
			],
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
		plugins: { local },
		rules: {
			'markdown/no-bare-urls': 'error',
			// Only among siblings, so a heading such as "Context" may repeat under different parents.
			'markdown/no-duplicate-headings': ['error', { checkSiblingsOnly: true }],
			// So the docs render the same on Bitbucket, GitHub and npm.
			'markdown/no-html': 'error',
			// GitHub's heading ids are lowercase, and browsers match fragments exactly.
			'markdown/no-missing-link-fragments': ['error', { ignoreCase: false }],
			'markdown/table-column-count': ['error', { checkMissingCells: true }],
			// Links to other files, and citations, lead to files and headings that exist.
			'local/markdown-links': 'error',
			'local/citations': 'error',
			// Text uses the glossary's terms, not the words it avoids.
			'local/avoided-terms': 'error',
		},
	},
);
