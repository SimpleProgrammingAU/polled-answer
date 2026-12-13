// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks (CONTRIBUTING.md, "Cross-checks"), which `pnpm test:cross-checks` runs and `pnpm
// check` doesn't: each counts polls with the engine and with an independent implementation, in a
// container that Docker or Podman builds the first time. A Senate golden poll takes as much memory
// as its golden test, so each file runs in a process of its own with a 4 GB heap, and a test has 30
// minutes, for a first build on a slower machine.

import { defineConfig } from 'vitest/config';

const minutes = 60 * 1000;

export default defineConfig({
	test: {
		environment: 'node',
		include: ['cross-checks/*.spec.ts'],
		expect: { requireAssertions: true },
		pool: 'forks',
		execArgv: ['--max-old-space-size=4096'],
		testTimeout: 30 * minutes,
		hookTimeout: 30 * minutes,
	},
});
