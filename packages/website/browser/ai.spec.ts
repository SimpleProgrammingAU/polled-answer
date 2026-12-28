// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the page about AI: the footer's link to it, that the page that compares voting methods still works for a visitor who comes from it or goes back, and what they see when the connection drops on the way.

import type { Locator, Page } from 'playwright';
import { describe, expect, it } from 'vitest';

import { labels, page as words } from '../src/words.ts';
import { accessibilityProblems } from './accessibility.ts';
import { holdAnswers, websiteWithApi } from './api.ts';
import {
	countMine,
	countScenario,
	entered,
	filledIn,
	fillIn,
	isForCount,
	results,
	scenarioHeading,
	untilCounted,
} from './comparison.ts';

const open = websiteWithApi();

function footerLink(page: Page): Locator {
	return page.locator('footer').getByRole('link', { name: labels.ai, exact: true });
}

async function follow(page: Page): Promise<void> {
	await footerLink(page).click();
	await page.getByRole('heading', { name: labels.ai, level: 1 }).waitFor();
}

function addressOf(page: Page): string {
	const { pathname, search } = new URL(page.url());
	return pathname + search;
}

async function untilNotLoaded(page: Page): Promise<void> {
	await page.getByRole('heading', { name: labels.notLoaded, level: 1 }).waitFor();
}

async function tryAgain(page: Page): Promise<void> {
	await page.context().setOffline(false);
	await page.getByRole('button', { name: labels.tryAgain }).click();
}

describe('the page about AI', () => {
	it.each(['/', '/nothing'])("opens from the footer's link on %s", async (url) => {
		const { page } = await open(url);
		expect(await footerLink(page).getAttribute('aria-current')).toBeNull();
		await follow(page);
		expect(addressOf(page)).toBe('/ai');
		expect(await page.title()).toBe(`${labels.ai} – ${labels.site}`);
		expect(await footerLink(page).getAttribute('aria-current')).toBe('page');
	});

	it("opens at its own address, with the footer's link to it marked as the current page", async () => {
		const { page } = await open('/ai');
		expect(await page.getByRole('heading', { level: 1 }).textContent()).toBe(labels.ai);
		expect(await footerLink(page).getAttribute('aria-current')).toBe('page');
	});

	it('links to the rules on AI', async () => {
		const { page } = await open('/ai');
		const link = page.getByRole('main').getByRole('link', { name: words.aiStatement.link });
		expect(await link.getAttribute('href')).toBe('https://simpleprogramming.com.au/ai-ethics');
	});

	it('leaves a visitor who starts on it able to count ballots', async () => {
		const { page, problems } = await open('/ai');
		// This page's security policy stays in force on the next one, so it has to allow the API.
		await page.getByRole('banner').getByRole('link').click();
		await countScenario(page);
		await untilCounted(page);
		expect(problems).toEqual([]);
	});

	it('gives back the scenario that the visitor picked, without its results', async () => {
		const { page, problems } = await open('/');
		const scenario = page.getByLabel(labels.scenario);
		await scenario.selectOption('spoiler-effect');
		await countScenario(page);
		await untilCounted(page);
		await follow(page);

		await page.goBack();
		await expect.poll(() => scenario.inputValue()).toBe('spoiler-effect');
		expect(addressOf(page)).toBe('/?scenario=spoiler-effect');
		expect(await scenarioHeading(page)).toBe('Spoiler effect');
		expect(await page.locator('article').count()).toBe(0);
		expect(problems).toEqual([]);
	});

	it('gives back the ballots that the visitor entered, without their results', async () => {
		const { page, problems } = await open('/');
		await fillIn(page);
		await countMine(page);
		await results(page, 11).waitFor();
		await follow(page);

		await page.goBack();
		await expect.poll(() => entered(page)).toEqual(filledIn);
		expect(await results(page, 11).count()).toBe(0);
		expect(problems).toEqual([]);
	});

	it('stops a count that the visitor leaves, and logs no error', async () => {
		const { page, problems } = await open('/');
		const release = await holdAnswers(page);
		const asked = page.waitForEvent('request', isForCount);
		const dropped = page.waitForEvent('requestfailed');
		await countScenario(page);
		await asked;
		await follow(page);
		await dropped;
		release();

		await page.goBack();
		await page.getByRole('button', { name: labels.count, exact: true }).waitFor();
		expect(await page.locator('article').count()).toBe(0);
		expect(problems).toEqual([]);
	});
});

describe('a page that the connection drops on the way to', () => {
	it("says that it didn't load, and opens once the visitor tries again", async () => {
		const { page } = await open('/');
		await page.context().setOffline(true);
		await footerLink(page).click();
		await untilNotLoaded(page);
		expect(await page.title()).toBe(`${labels.notLoaded} – ${labels.site}`);
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);

		await tryAgain(page);
		await page.getByRole('heading', { name: labels.ai, level: 1 }).waitFor();
		expect(addressOf(page)).toBe('/ai');
	});

	it('gives back the ballots that the visitor entered, once they try again', async () => {
		const { page } = await open('/');
		await fillIn(page);
		await follow(page);
		await page.context().setOffline(true);
		await page.goBack();
		await untilNotLoaded(page);

		await tryAgain(page);
		await expect.poll(() => entered(page)).toEqual(filledIn);
	});
});
