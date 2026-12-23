// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The cross-checks (CONTRIBUTING.md, "Cross-checks"), which `pnpm test:cross-checks` runs and `pnpm
// check` doesn't. CI runs the generated polls' alone, as `pnpm test:cross-checks -t generated`. Each
// counts polls with the engine and with an independent implementation, in a container that Docker
// or Podman builds the first time. A Senate golden poll takes as much memory as its golden test, so
// each file runs in a process of its own with a 4 GB heap. A test has 90 minutes, enough for an
// image's build and a container's run at their longest, an hour and 20 minutes (lib/containers.ts),
// which stop a build or a run that takes longer, since Vitest's own timeout can't while a container
// runs.

import { defineConfig } from 'vitest/config';

const minutes = 60 * 1000;

export default defineConfig({
	test: {
		environment: 'node',
		include: ['cross-checks/*.spec.ts'],
		expect: { requireAssertions: true },
		pool: 'forks',
		execArgv: ['--max-old-space-size=4096'],
		testTimeout: 90 * minutes,
		hookTimeout: 90 * minutes,
	},
});
