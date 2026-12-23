// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The container test (CONTRIBUTING.md, "Container test"), which `pnpm test:container` runs and `pnpm check` doesn't, since it needs Docker or Podman. CI runs it in a job of its own. Building the image the first time fetches Node's, so starting the container has 10 minutes.

import { defineConfig } from 'vitest/config';

const minutes = 60 * 1000;

export default defineConfig({
	test: {
		environment: 'node',
		include: ['container/*.spec.ts'],
		expect: { requireAssertions: true },
		testTimeout: 2 * minutes,
		hookTimeout: 10 * minutes,
	},
});
