// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Tests the repository's own tooling. Each package runs its own tests.

import { configDefaults, defineConfig } from 'vitest/config';

import { examplesPlugin } from './scripts/lib/examples.ts';

export default defineConfig({
	test: {
		root: import.meta.dirname,
		projects: [
			{
				// The plugin serves the modules that run the examples scripts/lib/examples.spec.ts checks.
				plugins: [examplesPlugin()],
				test: {
					name: 'tooling',
					root: import.meta.dirname,
					environment: 'node',
					include: ['*.spec.ts', 'eslint/**/*.spec.ts', 'scripts/**/*.spec.ts'],
					exclude: [...configDefaults.exclude, 'examples.spec.ts'],
					// Some specs run Git dozens of times, and Windows is slow to start a program: on CI's
					// runner, one took longer than the default 5 seconds.
					testTimeout: 30_000,
					expect: { requireAssertions: true },
				},
			},
			{
				// Each @example in the documented files, apart from the tooling's specs so that the code
				// the examples run doesn't count toward their coverage. The plugin serves each example as
				// a module that runs it.
				plugins: [examplesPlugin()],
				test: {
					name: 'examples',
					root: import.meta.dirname,
					environment: 'node',
					include: ['examples.spec.ts'],
					expect: { requireAssertions: true },
				},
			},
		],
		// Coverage applies to a whole run, not to one project, so it's set here.
		coverage: {
			provider: 'v8',
			include: ['eslint/**/*.ts', 'scripts/lib/**/*.ts'],
			exclude: ['**/*.spec.ts', 'eslint/fixtures/**'],
			thresholds: { 100: true },
		},
	},
});
