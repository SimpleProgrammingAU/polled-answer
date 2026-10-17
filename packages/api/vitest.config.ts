// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		include: ['src/**/*.spec.ts'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts'],
			exclude: [
				'src/**/*.spec.ts',
				// The entry point: wiring only, with every decision in modules that are tested. src/main.spec.ts runs it as a process, which coverage can't see.
				'src/main.ts',
			],
			thresholds: { 100: true },
		},
	},
});
