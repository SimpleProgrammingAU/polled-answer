// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What every page in Storybook shares: the design system's styles, the theme picked in the toolbar, and the page that documents a component.

import addonDocs from '@storybook/addon-docs';
import { definePreview } from '@storybook/svelte-vite';

import '../tokens.css';
import '../components.css';
import './storybook.css';

import { showTheme, type Theme } from '../src/theme.ts';
import DocumentationPage from './documentation-page.mdx';
import Page from './Page.svelte';

export default definePreview({
	addons: [addonDocs()],
	tags: ['autodocs'],
	globalTypes: {
		theme: {
			description: 'The colours to show the components in',
			toolbar: {
				title: 'Colours',
				dynamicTitle: true,
				items: [
					{ value: 'device', title: 'Device' },
					{ value: 'light', title: 'Light' },
					{ value: 'dark', title: 'Dark' },
				],
			},
		},
	},
	initialGlobals: { theme: 'device' },
	decorators: [
		(_story, { globals }) => {
			showTheme(globals.theme as Theme, document.documentElement);
			return { Component: Page };
		},
	],
	parameters: {
		docs: { page: DocumentationPage },
		// As wide as the page, since a component is on one.
		layout: 'fullscreen',
	},
});
