// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Tests the repository's own tooling. Each package runs its own tests.

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		root: import.meta.dirname,
		environment: 'node',
		include: ['*.spec.ts', 'eslint/**/*.spec.ts', 'scripts/**/*.spec.ts'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: ['eslint/**/*.ts', 'scripts/lib/**/*.ts'],
			exclude: ['**/*.spec.ts', 'eslint/fixtures/**'],
			thresholds: { 100: true },
		},
	},
});
