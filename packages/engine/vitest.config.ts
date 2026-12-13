// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		// The golden tests' own tooling is tested here, offline, and so are the performance
		// measurements' random polls. The golden tests themselves run in `pnpm test:golden`
		// (vitest.golden.config.ts), and the measurements in `pnpm performance:senate` and
		// `pnpm performance:browser`.
		include: ['src/**/*.spec.ts', 'golden/lib/**/*.spec.ts', 'performance/lib/**/*.spec.ts'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts', 'golden/lib/**/*.ts', 'performance/lib/**/*.ts'],
			exclude: ['**/*.spec.ts'],
			thresholds: { 100: true },
		},
	},
});
