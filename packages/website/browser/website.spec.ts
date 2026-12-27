// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the website's pages as they're built, which is as visitors get them.

import { globSync } from 'node:fs';

import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';

import { accessibilityProblems } from './accessibility.ts';
import { browserFor, buildWebsite, website, type Opened } from './browser.ts';

const openPage = browserFor(website, buildWebsite);

// SvelteKit adds this element once the page's code runs, and then the page answers a visitor.
async function untilRunning(page: Page): Promise<void> {
	await page.locator('#svelte-announcer').waitFor({ state: 'attached' });
}

async function open(url: string): Promise<Opened> {
	const opened = await openPage(url);
	await untilRunning(opened.page);
	return opened;
}

const pages = globSync('**/*.html', { cwd: website }).map(
	(file) => `/${file.replaceAll('\\', '/')}`,
);

// The page's own colours, which follow the theme it's in.
async function ground(page: Page): Promise<string> {
	return page.evaluate(() => getComputedStyle(document.body).getPropertyValue('background'));
}

async function themeOf(page: Page): Promise<string | null> {
	return page.locator('html').getAttribute('data-theme');
}

describe('a page', () => {
	it('has been built', () => {
		expect(pages).toContain('/index.html');
	});

	it.each(pages)('is accessible, and keeps to its security policy: %s', async (url) => {
		const { page, problems } = await open(url);
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
		// The browser logs an error for whatever the policy refuses.
		expect(problems).toEqual([]);
	});

	it.each(pages)('has a security policy that allows only its own files: %s', async (url) => {
		const { page, problems } = await open(url);
		await page.evaluate(() => {
			const image = document.createElement('img');
			image.src = 'https://example.invalid/pixel.png';
			document.body.append(image);
		});
		await expect.poll(() => problems.join('\n')).toContain('Content Security Policy');
	});
});

describe('the switch between light and dark', () => {
	it("starts on Device, and follows the device's colours", async () => {
		const { page } = await open('/');
		expect(await page.getByRole('radio', { name: 'Device' }).isChecked()).toBe(true);
		await page.emulateMedia({ colorScheme: 'light' });
		const light = await ground(page);
		await page.emulateMedia({ colorScheme: 'dark' });
		expect(await ground(page)).not.toBe(light);
	});

	it("keeps the visitor's choice, whatever the device's colours are", async () => {
		const { page } = await open('/');
		await page.emulateMedia({ colorScheme: 'dark' });
		const dark = await ground(page);
		await page.emulateMedia({ colorScheme: 'light' });
		await page.getByText('Dark', { exact: true }).click();
		expect(await ground(page)).toBe(dark);

		await page.reload();
		await untilRunning(page);
		expect(await ground(page)).toBe(dark);
		expect(await page.getByRole('radio', { name: 'Dark' }).isChecked()).toBe(true);
	});

	it("puts a page in the visitor's colours before any of its own code runs", async () => {
		const { page } = await open('/');
		await page.getByText('Dark', { exact: true }).click();
		await page.route('**/_app/**/*.js', (route) => route.abort());
		await page.reload();
		expect(await themeOf(page)).toBe('dark');
	});

	it('goes back to Device, and then keeps nothing in the browser', async () => {
		const { page } = await open('/');
		await page.getByText('Light', { exact: true }).click();
		expect(await themeOf(page)).toBe('light');
		await page.getByText('Device', { exact: true }).click();
		expect(await themeOf(page)).toBeNull();
		expect(await page.evaluate(() => localStorage.length)).toBe(0);
	});

	it('works by keyboard, and sets no cookie', async () => {
		const { page } = await open('/');
		await page.getByRole('radio', { name: 'Device' }).focus();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('ArrowRight');
		expect(await themeOf(page)).toBe('dark');
		expect(await page.context().cookies()).toEqual([]);
	});
});
