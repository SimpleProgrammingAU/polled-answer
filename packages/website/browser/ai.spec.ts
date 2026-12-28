// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the page about AI: the footer's link to it, and what a visitor finds on the page that they left when they go back.

import type { Locator, Page } from 'playwright';
import { describe, expect, it } from 'vitest';

import { labels } from '../src/words.ts';
import { holdAnswers, websiteWithApi } from './api.ts';

const open = websiteWithApi();

function footerLink(page: Page): Locator {
	return page.locator('footer').getByRole('link', { name: labels.ai, exact: true });
}

async function untilOnIt(page: Page): Promise<void> {
	await page.getByRole('heading', { name: labels.ai, level: 1 }).waitFor();
}

function addressOf(page: Page): string {
	const { pathname, search } = new URL(page.url());
	return pathname + search;
}

describe('the page about AI', () => {
	it.each(['/', '/ai', '/nothing'])("opens from the footer's link on %s", async (url) => {
		const { page } = await open(url);
		await footerLink(page).click();
		await untilOnIt(page);
		expect(addressOf(page)).toBe('/ai');
		expect(await page.title()).toBe(`${labels.ai} – ${labels.site}`);
		expect(await footerLink(page).getAttribute('aria-current')).toBe('page');
	});

	it("is the footer link's current page nowhere else", async () => {
		const { page } = await open('/');
		expect(await footerLink(page).getAttribute('aria-current')).toBeNull();
	});

	it('links to the rules on AI', async () => {
		const { page } = await open('/ai');
		const link = page.getByRole('main').getByRole('link', { name: labels.aiStatement });
		expect(await link.getAttribute('href')).toBe('https://simpleprogramming.com.au/ai-ethics');
	});

	it('gives back the scenario that the visitor picked, without its results', async () => {
		const { page, problems } = await open('/');
		const scenario = page.getByLabel(labels.scenario);
		await scenario.selectOption('spoiler-effect');
		await page.getByRole('button', { name: labels.count, exact: true }).click();
		await page.getByRole('heading', { name: labels.shows }).waitFor();
		await footerLink(page).click();
		await untilOnIt(page);

		await page.goBack();
		await expect.poll(() => scenario.inputValue()).toBe('spoiler-effect');
		expect(addressOf(page)).toBe('/?scenario=spoiler-effect');
		expect(await page.getByRole('heading', { level: 2 }).first().textContent()).toBe(
			'Spoiler effect',
		);
		expect(await page.locator('article').count()).toBe(0);
		expect(problems).toEqual([]);
	});

	it('gives back the ballots that the visitor entered', async () => {
		const { page, problems } = await open('/');
		const option = page.getByLabel('Option 1', { exact: true }).first();
		await option.fill('Beach');
		await footerLink(page).click();
		await untilOnIt(page);

		await page.goBack();
		await expect.poll(() => option.inputValue()).toBe('Beach');
		expect(problems).toEqual([]);
	});

	it('stops a count that the visitor leaves, and logs no error', async () => {
		const { page, problems } = await open('/');
		const release = await holdAnswers(page);
		const asked = page.waitForEvent('request', (request) => request.method() === 'POST');
		const dropped = page.waitForEvent('requestfailed');
		await page.getByRole('button', { name: labels.count, exact: true }).click();
		await asked;
		await footerLink(page).click();
		await dropped;
		await untilOnIt(page);
		release();

		await page.goBack();
		await page.getByRole('button', { name: labels.count, exact: true }).waitFor();
		expect(await page.locator('article').count()).toBe(0);
		expect(problems).toEqual([]);
	});
});
