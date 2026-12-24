// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		// The property tests run here, and so do the tests of what tests share, the golden tests' own
		// tooling, offline, the performance measurements' random polls, the script that times a Senate count, on a small
		// poll, and the cross-checks' tooling.
		// The golden tests themselves run in `pnpm test:golden` (vitest.golden.config.ts), the measurements in
		// `pnpm performance:senate` and `pnpm performance:browser`, and the cross-checks in
		// `pnpm test:cross-checks` (vitest.cross-checks.config.ts).
		include: [
			'src/**/*.spec.ts',
			'testing/**/*.spec.ts',
			'properties/**/*.spec.ts',
			'golden/lib/**/*.spec.ts',
			'performance/lib/**/*.spec.ts',
			'cross-checks/lib/**/*.spec.ts',
		],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: [
				'src/**/*.ts',
				'testing/**/*.ts',
				'properties/lib/**/*.ts',
				'golden/lib/**/*.ts',
				'performance/lib/**/*.ts',
				'cross-checks/lib/**/*.ts',
			],
			exclude: ['**/*.spec.ts'],
			thresholds: { 100: true },
		},
	},
});
