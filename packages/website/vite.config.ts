// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Builds the website into static files, in dist/ (docs/adr/0020-the-website-is-static-files-and-the-browser-calls-the-api.md), and runs its tests.

import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

import { apiAddress } from './src/api-address.ts';

export default defineConfig({
	plugins: [
		sveltekit({
			adapter: adapter({ pages: 'dist', assets: 'dist' }),
			// 404.html is served at any address that has nothing at it, however deep, so what it loads has to be named from the root.
			paths: { relative: false },
			csp: {
				// SvelteKit adds the hash of each inline script it writes to the page's own policy.
				mode: 'hash',
				directives: {
					'default-src': ['none'],
					'script-src': ['self'],
					'style-src': ['self'],
					// The one inline style allowed is SvelteKit's own, by its hash. It hides the element that tells a screen reader which page has opened. A new version of SvelteKit can change it, and then the browser checks fail and name the new hash.
					'style-src-attr': [
						'unsafe-hashes',
						'sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo=',
					],
					'font-src': ['self'],
					'img-src': ['self'],
					// SvelteKit's types know only a few kinds of address, but it writes whatever it's given.
					'connect-src': ['self', apiAddress(process.env.VITE_API_ADDRESS) as 'https:'],
					'base-uri': ['none'],
					'form-action': ['none'],
				},
			},
		}),
	],
	test: {
		environment: 'node',
		include: ['src/**/*.spec.ts'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			include: ['src/**/*.ts'],
			// SvelteKit runs what's in routes/, and it's tested in a browser (browser/).
			exclude: ['src/**/*.spec.ts', 'src/routes/**'],
			thresholds: { 100: true },
		},
	},
});
