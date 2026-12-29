// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the website's pages as they're built, which is as visitors get them.

import { globSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';

import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';

import { toPosix } from '../../../scripts/lib/workspace.ts';
import { labels } from '../src/words.ts';
import { accessibilityProblems } from './accessibility.ts';
import { browserFor, untilRunning, website, type Opened } from './browser.ts';

const openPage = browserFor(website);

async function open(url: string): Promise<Opened> {
	const opened = await openPage(url);
	await untilRunning(opened.page);
	return opened;
}

// A page's address, as a visitor has it. SvelteKit doesn't know a page by its file's name, and so wouldn't mark the link to it as the current one.
function addressOf(file: string): string {
	return `/${toPosix(file)}`.replace(/(?:(?<=\/)index)?\.html$/v, '');
}

const pages = globSync('**/*.html', { cwd: website.folder }).map((file) => addressOf(file));

// The page's own colours, which follow the theme it's in.
async function ground(page: Page): Promise<string> {
	return page.evaluate(() => getComputedStyle(document.body).getPropertyValue('background'));
}

// When something first happened to a page, or a file finished arriving, in milliseconds since the page was asked for.
async function timeOf(page: Page, name: string): Promise<number | undefined> {
	return page.evaluate((entryName) => {
		const entry = performance.getEntriesByName(entryName).at(0);
		return entry && entry.startTime + entry.duration;
	}, name);
}

async function themeOf(page: Page): Promise<string | null> {
	return page.locator('html').getAttribute('data-theme');
}

describe('a page', () => {
	it('has been built', () => {
		expect(new Set(pages)).toEqual(new Set(['/', '/404', '/ai']));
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

	it.each(pages)('has icons for its tab that a browser can draw: %s', async (url) => {
		const { page, problems } = await open(url);
		const links = page.locator('link[rel="icon"]');
		const icons = await links.evaluateAll(async (elements) => {
			return Promise.all(
				elements.map(async (link) => {
					const image = new Image();
					image.src = (link as HTMLLinkElement).href;
					// It fails when the file isn't there, or isn't a picture.
					await image.decode();
					const { pathname } = new URL(image.src);
					return pathname;
				}),
			);
		});
		expect(icons).toEqual(['/favicon.ico', '/favicon.svg']);
		expect(problems).toEqual([]);
	});
});

describe('an address that has nothing at it', () => {
	it.each(['/nothing', '/a/b/c', '/a/b/c/?d=e'])(
		"shows the page that says so, in the visitor's colours: %s",
		async (url) => {
			const { page, problems } = await open('/');
			await page.getByText('Dark', { exact: true }).click();
			const dark = await ground(page);
			const { href } = new URL(url, page.url());
			const response = await page.goto(href);
			await untilRunning(page);
			expect(response?.status()).toBe(404);
			expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(
				labels.notFound,
			);
			expect(await ground(page)).toBe(dark);
			// The page's own address is the only thing that isn't there.
			expect(problems).toEqual([expect.stringContaining('404')]);

			await page.getByRole('link', { name: labels.compare }).click();
			await page.getByRole('heading', { name: labels.myBallots }).waitFor();
			expect(await page.title()).toBe(labels.site);
		},
	);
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

	it("draws nothing before the page is in the visitor's colours", async () => {
		const { page } = await open('/');
		await page.getByText('Dark', { exact: true }).click();
		// On a slow network, a page that didn't wait for theme.js would be drawn without it, and one that needed SvelteKit's code would never be right.
		await page.route('**/theme.js', async (route) => {
			await setTimeout(1000);
			await route.continue();
		});
		await page.route('**/_app/**/*.js', (route) => route.abort());
		await page.reload();
		await expect.poll(() => timeOf(page, 'first-paint')).toBeDefined();
		const drawn = await timeOf(page, 'first-paint');
		const { href } = new URL('/theme.js', page.url());
		const themeArrived = await timeOf(page, href);
		expect(drawn).toBeGreaterThan(Number(themeArrived));
		expect(await themeOf(page)).toBe('dark');
	});

	it.each(['Device', 'Light'])(
		"keeps what the visitor picks before the page's code has arrived, over %s",
		async (earlier) => {
			const { page } = await open('/');
			await page.getByText(earlier, { exact: true }).click();
			await page.route('**/_app/**/*.js', async (route) => {
				await setTimeout(1000);
				await route.continue();
			});
			await page.reload({ waitUntil: 'commit' });
			await page.getByText('Dark', { exact: true }).click();
			await untilRunning(page);
			expect(await themeOf(page)).toBe('dark');
			expect(await page.getByRole('radio', { name: 'Dark' }).isChecked()).toBe(true);
			expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('dark');
		},
	);

	it("keeps the visitor's last choice when they go back to a page that they made another on", async () => {
		const { page } = await open('/');
		const home = page.url();
		await page.getByText('Dark', { exact: true }).click();
		await page.goto('about:blank');
		const later = await page.context().newPage();
		await later.goto(home);
		await untilRunning(later);
		await later.getByText('Light', { exact: true }).click();

		await page.goBack();
		await untilRunning(page);
		expect(await themeOf(page)).toBe('light');
		expect(await page.getByRole('radio', { name: 'Light' }).isChecked()).toBe(true);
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
