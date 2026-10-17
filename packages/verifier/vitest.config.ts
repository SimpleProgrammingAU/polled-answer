// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		include: ['src/**/*.spec.ts'],
		expect: { requireAssertions: true },
		// Nothing to test until the package's first module lands. Remove this then.
		passWithNoTests: true,
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts'],
			exclude: ['src/**/*.spec.ts'],
			thresholds: { 100: true },
		},
	},
});
