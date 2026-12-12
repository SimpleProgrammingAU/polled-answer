// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden tests (CONTRIBUTING.md, "Golden tests"), which `pnpm test:golden` runs and `pnpm check`
// doesn't: each counts a golden dataset, fetching its files the first time. The largest, New South
// Wales's Senate count, takes under a minute and about 3 GB, so each file runs in a process of its
// own with a 4 GB heap, which Node's default would make smaller on a machine with less memory, and a
// test has 30 minutes, for a slower machine.

import { defineConfig } from 'vitest/config';

const minutes = 60 * 1000;

export default defineConfig({
	test: {
		environment: 'node',
		include: ['golden/*.spec.ts'],
		expect: { requireAssertions: true },
		pool: 'forks',
		execArgv: ['--max-old-space-size=4096'],
		testTimeout: 30 * minutes,
		hookTimeout: 30 * minutes,
	},
});
