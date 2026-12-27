// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

/** @type {import('prettier').Config} */
const config = {
	useTabs: true,
	singleQuote: true,
	semi: true,
	trailingComma: 'all',
	printWidth: 100,
	plugins: ['@ianvs/prettier-plugin-sort-imports', 'prettier-plugin-svelte'],
	importOrder: ['<BUILTIN_MODULES>', '', '<THIRD_PARTY_MODULES>', '', '^[.]'],
	importOrderTypeScriptVersion: '6.0.0',
	overrides: [
		{ files: '*.svelte', options: { parser: 'svelte' } },
		{
			// So that each ballot keeps to a line, however many options it ranks.
			files: ['docs/methods/scenarios/*.json', 'packages/api/scenarios.json'],
			options: { printWidth: 240 },
		},
	],
};

export default config;
