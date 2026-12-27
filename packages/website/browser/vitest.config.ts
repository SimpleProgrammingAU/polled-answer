// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the website and its design system in a browser (`pnpm test:browser`; CONTRIBUTING.md, "Browser checks"). They have to be built first.

import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		root: path.join(import.meta.dirname, '..'),
		environment: 'node',
		include: ['browser/**/*.spec.ts'],
		expect: { requireAssertions: true },
		// Vitest would choose one that hides what a passing check prints when an AI agent runs it, and what needs a review is printed.
		reporters: ['default'],
		// Each test loads a page, some of them at four sizes and colours.
		testTimeout: 30_000,
		hookTimeout: 30_000,
	},
});
