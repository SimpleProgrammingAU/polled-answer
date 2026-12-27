// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Compiles the Svelte components, for the tests and for Storybook.

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [svelte()],
	test: {
		environment: 'node',
		include: ['src/**/*.spec.ts', 'components/**/*.spec.ts'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			// What a component does in a browser is tested in one (packages/website/browser/).
			include: ['src/**/*.ts'],
			exclude: ['src/**/*.spec.ts'],
			thresholds: { 100: true },
		},
	},
});
