// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		// The golden tests' own tooling is tested here, offline. The golden tests themselves run in
		// `pnpm test:golden` (vitest.golden.config.ts).
		include: ['src/**/*.spec.ts', 'golden/lib/**/*.spec.ts'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts', 'golden/lib/**/*.ts'],
			exclude: ['**/*.spec.ts'],
			thresholds: { 100: true },
		},
	},
});
