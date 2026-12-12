// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden tests (CONTRIBUTING.md, "Golden tests"), which `pnpm test:golden` runs and `pnpm check`
// doesn't: each counts a golden dataset, fetching its files the first time. A count of the largest
// Senate state takes minutes, so a test has 30 minutes, and each file runs in a process of its own
// with room for its ballots.

import { defineConfig } from 'vitest/config';

const minutes = 60 * 1000;

export default defineConfig({
	test: {
		environment: 'node',
		include: ['golden/*.spec.ts'],
		expect: { requireAssertions: true },
		pool: 'forks',
		execArgv: ['--max-old-space-size=12288'],
		testTimeout: 30 * minutes,
		hookTimeout: 30 * minutes,
	},
});
