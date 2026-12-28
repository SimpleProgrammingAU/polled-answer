// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the design system's documentation, and the Svelte components' stories in it.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { accessibilityProblems } from './accessibility.ts';
import { browserFor, exampleNames, storybook } from './browser.ts';

const open = browserFor(storybook);

const componentNames = exampleNames.filter((name) => name !== 'Cover');

interface Entry {
	readonly id: string;
	readonly title: string;
	readonly name: string;
	readonly type: 'docs' | 'story';
	readonly importPath: string;
}

function storybookEntries(): Entry[] {
	const file = path.join(storybook.folder, 'index.json');
	if (!existsSync(file)) {
		// `browserFor` says what to build.
		return [];
	}
	const index = JSON.parse(readFileSync(file, 'utf8')) as {
		readonly entries: Readonly<Record<string, Entry>>;
	};
	return Object.values(index.entries);
}

const documents = storybookEntries().filter(({ type }) => type === 'docs');
const stories = storybookEntries().filter(
	({ type, importPath }) => type === 'story' && importPath.endsWith('.stories.svelte'),
);

// The pages of the components that aren't in Svelte, which show an example.html.
const htmlExamples = new Set(
	documents.filter(({ importPath }) => importPath.endsWith('/README.md')).map(({ id }) => id),
);

function nameIn(title: string): string {
	return title.split('/').at(-1) ?? title;
}

describe('the documentation', () => {
	it('has a page for every component, after the brand book', () => {
		const names = documents.map(({ title }) => nameIn(title));
		expect(names[0]).toBe('Brand book');
		expect(new Set(names.slice(1))).toEqual(new Set(componentNames));
		expect(names).toHaveLength(componentNames.length + 1);
	});

	it.each(documents)('opens $title', async ({ id, title }) => {
		const { page, problems } = await open(`/iframe.html?viewMode=docs&id=${id}`);
		const heading = title === 'Brand book' ? "Polled Answer's brand book" : nameIn(title);
		expect(await page.locator('#storybook-docs h1').first().textContent()).toBe(heading);
		if (htmlExamples.has(id)) {
			// The example comes after the heading, and logs an error when it can't be found.
			await page.frameLocator('.example-frame').locator('.pa-page > *').first().waitFor();
		}
		expect(problems).toEqual([]);
	});

	it("shows a Svelte component's description, and its props with their doc comments", async () => {
		const id = documents.find(({ title }) => nameIn(title) === 'SiteHeader')?.id ?? '';
		const { page } = await open(`/iframe.html?viewMode=docs&id=${id}`);
		await page.locator('#storybook-docs table').waitFor();
		const text = await page.locator('#storybook-docs').textContent();
		expect(text).toContain(
			"The top of every page: the logo and the name, and links to the site's main parts.",
		);
		expect(text).toContain('Where the home page is, which the logo and the name lead to.');
	});
});

describe('the stories', () => {
	it.each(stories)('show an accessible $title: $name', async ({ id }) => {
		const { page, problems } = await open(`/iframe.html?viewMode=story&id=${id}`);
		await page.locator('.pa-page > *').first().waitFor();
		expect(
			await accessibilityProblems(page, { isWholePage: false, within: '.pa-page' }),
		).toEqual([]);
		expect(problems).toEqual([]);
	});
});
