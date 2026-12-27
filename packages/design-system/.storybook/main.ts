// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Shows the design system by component (`pnpm docs:design-system`): the brand book, then a page for each folder in components/. A Svelte component's page comes from its stories, its props and their doc comments. Any other's comes from its README.md and its example.html (html-examples.ts).

import type { StorybookConfig } from '@storybook/svelte-vite';

import { htmlExampleIndexer, htmlExamplePlugin } from './html-examples.ts';

const config: StorybookConfig = {
	framework: '@storybook/svelte-vite',
	stories: ['./brand-book.mdx', '../components/*/*.stories.svelte', '../components/*/README.md'],
	storySorts: [
		{
			method: 'alphabetical',
			order: ['Brand book', 'Page', 'Forms', 'Ballots', 'Counting', 'Messages'],
			includeNames: true,
		},
	],
	addons: ['@storybook/addon-docs'],
	// An example is shown as the page it is, so it finds its stylesheets and their fonts beside it.
	staticDirs: ['components', 'fonts', 'tokens.css', 'components.css'].map((name) => {
		return {
			from: `../${name}`,
			to: `/design-system/${name}`,
		};
	}),
	experimental_indexers: (existing = []) => [...existing, htmlExampleIndexer],
	viteFinal: (vite) => ({ ...vite, plugins: [...(vite.plugins ?? []), htmlExamplePlugin()] }),
	// Storybook reports how it's used to its makers unless it's told not to, and shows their news and tips. The package's scripts tell it too, since it can't read this when this file fails to load, and it reports that.
	core: { disableTelemetry: true, disableWhatsNewNotifications: true },
	features: { sidebarOnboardingChecklist: false, menuOnboardingChecklist: false },
};

export default config;
