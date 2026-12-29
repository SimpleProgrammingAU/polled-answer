// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// What the checks do on the page that compares voting methods: count a scenario's ballots, and fill in and count a visitor's own.

import type { Locator, Page, Request } from 'playwright';

import { labels, myResultsHeading } from '../src/words.ts';

const options = ['Beach', 'Forest', 'River'];

/**
Presses the button that counts the scenario's ballots.
@param page - The page.
*/
export async function countScenario(page: Page): Promise<void> {
	await page.getByRole('button', { name: labels.count, exact: true }).click();
}

/**
Waits until the scenario's results are on the page.
@param page - The page.
*/
export async function untilCounted(page: Page): Promise<void> {
	await page.getByRole('heading', { name: labels.shows }).waitFor();
}

/**
Tells the request for a count from the page's others, and from the one that a browser sends first to ask whether it may.
@param request - The request.
@returns Whether it asks for a count.
*/
export function isForCount(request: Request): boolean {
	return request.method() === 'POST';
}

/**
Reads the name of the scenario on the page.
@param page - The page.
@returns The text of its heading.
*/
export async function scenarioHeading(page: Page): Promise<string | null> {
	return page.getByRole('heading', { level: 2 }).first().textContent();
}

/**
Finds a box in one of the visitor's own ballot groups.
@param page - The page.
@param group - Which ballot group it's in, from 1.
@param label - The box's label, which is an option's name or "How many ballots".
@returns The box.
*/
export function box(page: Page, group: number, label: string): Locator {
	return page.getByRole('group', { name: `Ballot group ${String(group)}` }).getByLabel(label);
}

/**
Fills in two ballot groups: 6 ballots with the options in order, and 5 the other way round.
@param page - The page.
*/
export async function fillIn(page: Page): Promise<void> {
	for (const [index, option] of options.entries()) {
		await page
			.getByLabel(`Option ${String(index + 1)}`, { exact: true })
			.first()
			.fill(option);
	}
	await page.getByRole('button', { name: 'Add a ballot group' }).click();
	for (const [group, count, marks] of [
		[1, '6', ['1', '2', '3']],
		[2, '5', ['3', '2', '1']],
	] as const) {
		await box(page, group, 'How many ballots').fill(count);
		for (const [index, option] of options.entries()) {
			await box(page, group, option).fill(marks[index] ?? '');
		}
	}
}

/** What `entered` reads once `fillIn` has run. */
export const filledIn: readonly string[] = [...options, '6', '1', '2', '3', '5', '3', '2', '1'];

/**
Reads what's in each box of the visitor's own ballots.
@param page - The page.
@returns The options' names, then each ballot group's boxes.
*/
export async function entered(page: Page): Promise<string[]> {
	return page
		.getByRole('region', { name: labels.myBallots })
		.locator('input')
		.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
}

/**
Presses the button that counts the visitor's own ballots.
@param page - The page.
*/
export async function countMine(page: Page): Promise<void> {
	await page.getByRole('button', { name: labels.countMine }).click();
}

/**
Finds the results from the visitor's own ballots.
@param page - The page.
@param ballots - How many ballots were counted.
@returns The results.
*/
export function results(page: Page, ballots: number): Locator {
	return page.getByRole('region', { name: myResultsHeading(ballots) });
}
