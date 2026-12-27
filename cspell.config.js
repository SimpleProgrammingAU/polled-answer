// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Spell-checks code, docs and config in Australian English (CONTRIBUTING.md, "Spelling"), for `pnpm check:spelling` and the pre-commit hook.

// The files it checks, by extension.
const checked = '{js,mjs,cjs,ts,mts,cts,svelte,md,mdx,html,json,yml,yaml}';

/** @type {import('cspell').CSpellUserSettings} */
const config = {
	version: '0.2',
	// Only Australian English, so a US spelling in prose is unknown.
	language: 'en-AU',
	import: ['@cspell/dict-en-au/cspell-ext.json'],
	// `**` leaves out folders whose names start with a dot, so each that holds our own files is named.
	files: [`**/*.${checked}`, `.github/**/*.${checked}`, `**/.storybook/**/*.${checked}`],
	useGitignore: true,
	// `openapi.json` is built from strings in the API's code, `api-types.ts` from it, and `catalogue.json` and `scenarios.json` from the files in `docs/methods/`, which are checked there.
	ignorePaths: [
		'pnpm-lock.yaml',
		'packages/api/catalogue.json',
		'packages/api/openapi.json',
		'packages/api/scenarios.json',
		'packages/website/api-types.ts',
	],
	// Words that are right here but that cspell doesn't know, such as names. Each is added on its own, never a report at a time.
	dictionaryDefinitions: [{ name: 'project-words', path: './cspell-words.txt' }],
	dictionaries: ['project-words'],
	// These lists name US spellings, so they aren't checked.
	/* cspell:disable */
	// US spellings that a dictionary on here holds, such as TypeScript's `color`: each is a word en-AU rejects, but whose Australian form en-AU or `cspell-words.txt` accepts, by -ize to -ise, -yze to -yse, -or to -our, -er to -re, -og to -ogue, -ense to -ence, a single l doubled or a double l made single. Any other US spelling is in no dictionary on here, so it's already unknown. A dictionary update can add one, so add it here when it turns up.
	flagWords: [
		'analyze',
		'authorization',
		'authorizations',
		'authorize',
		'authorized',
		'behavior',
		'behaviors',
		'canceled',
		'canonicalization',
		'canonicalized',
		'catalog',
		'catalogs',
		'center',
		'centers',
		'color',
		'colors',
		'customization',
		'decentralized',
		'enroll',
		'fibers',
		'finalize',
		'flavors',
		'individualization',
		'initialization',
		'initialize',
		'initializer',
		'initializing',
		'internationalization',
		'labeled',
		'labeling',
		'localized',
		'marshaling',
		'millimeter',
		'miter',
		'neighbors',
		'normalization',
		'normalize',
		'normalized',
		'optimize',
		'organization',
		'organizational',
		'organizations',
		'organize',
		'parallelization',
		'parameterized',
		'parametrization',
		'parametrized',
		'parenthesized',
		'personalize',
		'personalized',
		'pluralize',
		'recognize',
		'recognizer',
		'recognizers',
		'reinitialize',
		'reinitialized',
		'renormalization',
		'resynchronization',
		'resynchronize',
		'resynchronized',
		'resynchronizes',
		'resynchronizing',
		'serializable',
		'serialization',
		'serialize',
		'serialized',
		'serializer',
		'serializers',
		'serializes',
		'serializing',
		'signaled',
		'signaling',
		'synchronization',
		'synchronize',
		'synchronized',
		'synthesize',
		'synthesized',
		'travelers',
		'utilization',
		'valor',
		'vectorization',
		'vectorized',
		'virtualization',
	],
	// A library's own names keep its US spelling. Ours don't.
	ignoreWords: ['buildSerializer', 'isParenthesizedExpression', 'SerializerSelector'],
	ignoreRegExpList: [
		// Fastify's error codes.
		/\bFST_ERR_\w+/g,
		// `path.normalize` and `String.prototype.normalize`.
		/\.normalize\(/g,
		// axe's `analyze`.
		/\.analyze\(/g,
		// A TypeScript node's `initializer`.
		/\.initializer\b/g,
		// The place on the screen that `scrollIntoView` puts something.
		/\bblock: 'center'/g,
		// Svelte's `$bindable`.
		/\$bindable\(/g,
		// A skill's name.
		/\bdomain-modeling\b/g,
		// ConcreteSTV's name, whose possessive cspell splits at its capitals in code.
		/\bConcreteSTV's/g,
		// A Unicode code point escape, whose hex digits can read as a word, such as `\u{FEFF}`.
		/\\u\{[\dA-Fa-f]+\}/g,
	],
	/* cspell:enable */
	overrides: [
		// The glossary's `_Avoid_:` lines name words not to use, US spellings among them.
		{ filename: 'GLOSSARY.md', ignoreRegExpList: [/^_Avoid_: .*$/gm] },
		// claude.ai's Design System type names its list of colours in US English.
		{
			filename: ['packages/design-system/tokens.json', 'scripts/lib/design-system*.ts'],
			ignoreWords: ['color'], // cspell:disable-line
		},
	],
};

export default config;
