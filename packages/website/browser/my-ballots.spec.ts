// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks a visitor's own ballots on the website's page, with the API's own code counting them.

import type { Locator, Page } from 'playwright';
import { describe, expect, it } from 'vitest';

import { mostEntered } from '../src/own-ballots.ts';
import { issuesHeading, labels, messages, myResultsHeading, page as words } from '../src/words.ts';
import { accessibilityProblems } from './accessibility.ts';
import { holdAnswers, refuseNext, websiteWithApi } from './api.ts';
import { untilRunning } from './browser.ts';

const open = websiteWithApi();

const options = ['Beach', 'Forest', 'River'];

// Types into the box that has the focus, then goes on to the next, as someone with only a keyboard does.
async function typeOn(page: Page, ...texts: readonly string[]): Promise<void> {
	for (const text of texts) {
		await page.keyboard.type(text);
		await page.keyboard.press('Tab');
	}
}

async function hasFocus(locator: Locator): Promise<boolean> {
	return locator.evaluate((node) => node === document.activeElement);
}

function box(page: Page, group: number, option: string): Locator {
	return page.getByRole('group', { name: `Ballot group ${String(group)}` }).getByLabel(option);
}

// Two groups of ballots: 6 with the options in order, and 5 the other way round.
async function fillIn(page: Page): Promise<void> {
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

async function count(page: Page): Promise<void> {
	await page.getByRole('button', { name: labels.countMine }).click();
}

function results(page: Page, ballots: number): Locator {
	return page.getByRole('region', { name: myResultsHeading(ballots) });
}

async function entered(page: Page): Promise<string[]> {
	return page
		.getByRole('region', { name: labels.myBallots })
		.locator('input')
		.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
}

const filledIn = [...options, '6', '1', '2', '3', '5', '3', '2', '1'];

describe("a visitor's own ballots", () => {
	it('are filled in and counted by keyboard alone', async () => {
		const { page, problems } = await open('/');
		await page.getByRole('link', { name: labels.useMyOwn }).press('Enter');
		await page.getByLabel('Option 1', { exact: true }).first().focus();
		await page.keyboard.type('Beach');
		// Each option has a button to remove it, between its name and the next one's.
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await page.keyboard.type('Forest');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await page.keyboard.type('River');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		// The button that adds an option.
		await page.keyboard.press('Tab');
		await typeOn(page, '6', '1', '2', '3');
		await page.keyboard.press('Enter');
		expect(await hasFocus(box(page, 2, 'How many ballots'))).toBe(true);
		await typeOn(page, '5', '3', '2', '1');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Enter');
		await expect
			.poll(() => hasFocus(page.getByRole('heading', { name: myResultsHeading(11) })))
			.toBe(true);
		const cards = results(page, 11).locator('article');
		expect(await cards.getByRole('heading', { level: 4 }).allTextContents()).toEqual([
			'Borda count',
			'Copeland',
			'Instant-runoff',
			'Ranked Pairs',
			'Schulze',
		]);
		const plurality = page.getByRole('region', { name: labels.firstChoices });
		expect(await plurality.locator('.pa-elected .pa-option').allTextContents()).toEqual([
			'Beach',
		]);
		expect(problems).toEqual([]);
	});

	it('never leave the browser with their names, and are kept nowhere but the tab', async () => {
		const { page, sent } = await open('/');
		await fillIn(page);
		await count(page);
		await results(page, 11).waitFor();
		expect(sent).toHaveLength(2);
		for (const body of sent) {
			expect(body).not.toMatch(/beach|forest|river/iv);
		}
		const { pathname, search, hash } = new URL(page.url());
		expect([pathname, search, hash]).toEqual(['/', '', '']);
		expect(await page.context().cookies()).toEqual([]);
		expect(await page.evaluate(() => localStorage.length)).toBe(0);
		expect(await page.evaluate(() => Object.keys(sessionStorage))).toContain('my-ballots');

		const another = await page.context().newPage();
		await another.goto(page.url());
		await untilRunning(another);
		const inAnother = await entered(another);
		expect(new Set(inAnother)).toEqual(new Set(['']));
	});

	it('are still there after the page is loaded again, and after a trip to another page', async () => {
		const { page } = await open('/');
		await fillIn(page);
		await page.reload();
		await untilRunning(page);
		await expect.poll(() => entered(page)).toEqual(filledIn);

		const { href } = new URL('/nothing', page.url());
		await page.goto(href);
		await untilRunning(page);
		await page.getByRole('link', { name: labels.compare }).click();
		await expect.poll(() => entered(page)).toEqual(filledIn);
	});

	it('start as a copy of a scenario, with its lot order', async () => {
		const { page, sent } = await open('/?scenario=condorcet-cycle');
		const sushi = page.getByRole('region', {
			name: 'The same ballots, with a lot order that puts sushi first.',
		});
		await sushi.getByRole('button', { name: labels.change }).click();
		await expect
			.poll(() => hasFocus(page.getByRole('heading', { name: labels.myBallots })))
			.toBe(true);
		await count(page);
		await page.getByRole('region', { name: 'Results from my' }).waitFor();
		const [first] = sent;
		const { options: numbers, lotOrder } = JSON.parse(first ?? '') as Record<string, string[]>;
		const names = await entered(page);
		expect(numbers).toEqual(['1', '2', '3']);
		expect(names[Number(lotOrder?.[0]) - 1]).toBe('Sushi');
	});

	it.each([
		['replaces them with a copy', labels.change, labels.replaces, labels.replace],
		['clears them', labels.startAgain, labels.clears, labels.clear],
	])('are asked about before anything %s', async (_, button, question, confirm) => {
		const { page } = await open('/');
		await fillIn(page);
		const ask = page.getByRole('button', { name: button });
		await ask.click();
		const asking = page.getByRole('group', { name: question });
		await expect.poll(() => hasFocus(asking)).toBe(true);
		expect(await asking.innerText()).toContain(messages.aboutToLose(2));
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);

		await asking.getByRole('button', { name: labels.keep }).click();
		expect(await asking.count()).toBe(0);
		await expect.poll(() => hasFocus(ask)).toBe(true);
		expect(await entered(page)).toEqual(filledIn);

		await ask.click();
		await asking.getByRole('button', { name: confirm }).click();
		await expect
			.poll(() => hasFocus(page.getByRole('heading', { name: labels.myBallots })))
			.toBe(true);
		expect(await entered(page)).not.toEqual(filledIn);
	});

	it('go without asking when the visitor has changed nothing', async () => {
		const { page } = await open('/');
		await page.getByRole('button', { name: labels.change }).click();
		await expect.poll(() => entered(page)).toContain('Platypus');
		await page.getByRole('button', { name: labels.startAgain }).click();
		await expect.poll(() => entered(page)).not.toContain('Platypus');
		expect(await page.evaluate(() => sessionStorage.getItem('my-ballots'))).toBeNull();
	});

	it('can be as many as there can be, and no more', { timeout: 60_000 }, async () => {
		const { page } = await open('/');
		const optionButton = page.getByRole('button', { name: 'Add an option' });
		for (let count = 3; count < mostEntered.options; count += 1) {
			await optionButton.click();
		}
		expect(await optionButton.count()).toBe(0);
		await page.getByText(messages.mostOptions(mostEntered.options)).waitFor();
		const groupButton = page.getByRole('button', { name: 'Add a ballot group' });
		for (let count = 1; count < mostEntered.groups; count += 1) {
			await groupButton.click();
		}
		expect(await groupButton.count()).toBe(0);
		await page.getByText(messages.mostGroups(mostEntered.groups)).waitFor();

		// Names as long as they can be, with nowhere to break, and as many ballots as the API takes.
		const longest = Array.from(
			{ length: mostEntered.options },
			(_, index) => `${String(index)}${'W'.repeat(99)}`,
		);
		const names = page.locator('.pa-names').getByRole('textbox');
		for (const [index, name] of longest.entries()) {
			await names.nth(index).fill(name);
		}
		for (let group = 1; group <= mostEntered.groups; group += 1) {
			const boxes = page
				.getByRole('group', { name: `Ballot group ${String(group)}`, exact: true })
				.getByRole('textbox');
			await boxes.first().fill(group === 1 ? '9,971' : '1');
			for (let option = 1; option <= mostEntered.options; option += 1) {
				const mark = ((option + group) % mostEntered.options) + 1;
				await boxes.nth(option).fill(String(mark));
			}
		}
		await count(page);
		await results(page, mostEntered.ballots).waitFor();
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
	});
});

describe('something to fix', () => {
	it('is pointed out once the visitor leaves it, and goes as soon as it is fixed', async () => {
		const { page } = await open('/');
		await fillIn(page);
		const wrong = page.getByText(messages.repeated(2, 2));
		await box(page, 1, 'Beach').fill('2');
		await box(page, 1, 'Forest').focus();
		expect(await wrong.count()).toBe(0);
		await box(page, 2, 'Beach').focus();
		expect(await wrong.count()).toBe(2);
		await box(page, 1, 'Forest').fill('1');
		expect(await wrong.count()).toBe(0);
		expect(await page.getByRole('group', { name: issuesHeading(1) }).count()).toBe(0);
	});

	it("isn't pointed out on an option that takes a removed one's place", async () => {
		const { page } = await open('/');
		await fillIn(page);
		const names = page.locator('.pa-names');
		await names.getByRole('textbox').last().fill('Beach');
		await names.getByRole('textbox').first().focus();
		await page.getByText(messages.sameName).waitFor();
		await names.getByRole('button').last().click();
		await page.getByRole('button', { name: 'Add an option' }).click();
		expect(await names.getByRole('textbox').count()).toBe(3);
		expect(await page.locator('.pa-field-error').count()).toBe(0);
	});

	it.each([
		['mouse', async (button: Locator) => button.click()],
		['finger', async (button: Locator) => button.tap()],
	])('never moves the button that a %s is pressing', async (_, press) => {
		const { page } = await open('/', { context: { hasTouch: true } });
		await fillIn(page);
		await box(page, 2, 'Beach').fill('2');
		await press(page.getByRole('button', { name: labels.countMine }));
		const summary = page.getByRole('group', { name: issuesHeading(2) });
		await expect.poll(() => hasFocus(summary)).toBe(true);
	});

	it("isn't pointed out before it is filled in, until the visitor asks for the count", async () => {
		const { page, sent } = await open('/');
		await page.getByLabel('Option 1', { exact: true }).first().focus();
		await page.keyboard.press('Tab');
		await box(page, 1, 'How many ballots').focus();
		await page.getByRole('button', { name: labels.countMine }).focus();
		expect(await page.locator('.pa-field-error').count()).toBe(0);

		await count(page);
		const summary = page.getByRole('group', { name: issuesHeading(5) });
		await expect.poll(() => hasFocus(summary)).toBe(true);
		expect(await page.locator('.pa-field-error').count()).toBe(5);
		expect(sent).toEqual([]);
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);

		// Going past a box that's still empty doesn't make it right.
		await box(page, 1, 'How many ballots').focus();
		await page.getByRole('button', { name: labels.startAgain }).focus();
		expect(await page.locator('.pa-field-error').count()).toBe(5);

		await summary.getByRole('link').first().click();
		expect(await hasFocus(page.locator('#option-1'))).toBe(true);
		const { hash } = new URL(page.url());
		expect(hash).toBe('');
		await page.keyboard.type('Beach');
		await page.getByRole('group', { name: issuesHeading(4) }).waitFor();

		// The focus goes back to what's left, each time the visitor asks.
		await count(page);
		await expect
			.poll(() => hasFocus(page.getByRole('group', { name: issuesHeading(4) })))
			.toBe(true);
	});
});

describe('the results', () => {
	it('say when the ballots have changed since, until they are changed back', async () => {
		const { page } = await open('/');
		await fillIn(page);
		await count(page);
		await results(page, 11).waitFor();
		const changed = page.getByText(messages.changed);
		expect(await changed.count()).toBe(0);
		await box(page, 1, 'How many ballots').fill('4');
		expect(await changed.count()).toBe(1);
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
		await box(page, 1, 'How many ballots').fill('6');
		expect(await changed.count()).toBe(0);
	});

	it('never come from ballots that have changed during the count', async () => {
		const { page } = await open('/');
		await fillIn(page);
		const release = await holdAnswers(page);
		await count(page);
		await box(page, 1, 'How many ballots').fill('7');
		release();
		await count(page);
		await results(page, 12).waitFor();
		expect(await results(page, 11).count()).toBe(0);
	});

	it('follow an option that has the same name as the choice to follow none', async () => {
		const { page, problems } = await open('/');
		await fillIn(page);
		await page.locator('.pa-names').getByRole('textbox').last().fill(labels.followNone);
		await count(page);
		await results(page, 11).waitFor();
		const follow = results(page, 11).getByLabel(labels.follow);
		expect(await follow.inputValue()).toBe('');
		await follow.selectOption({ value: labels.followNone });
		const followed = page.locator('.pa-option-followed').first();
		await followed.waitFor();
		expect(await followed.innerText()).toContain(labels.followNone);
		expect(problems).toEqual([]);
	});

	it('say what order they are in', async () => {
		const { page } = await open('/');
		await fillIn(page);
		await count(page);
		const [first] = words.howToRead;
		await results(page, 11).getByText(first).waitFor();
		expect(await page.getByText(first).count()).toBe(1);
	});

	it("draw a place in the lot order for an option that takes a removed one's place", async () => {
		const { page, sent } = await open('/?scenario=condorcet-cycle', {
			before: async (starting) => {
				await starting.addInitScript(() => {
					// Always draws the last place.
					crypto.getRandomValues = (array) => {
						(array as unknown as Uint32Array).fill(2);
						return array;
					};
				});
			},
		});
		// Sushi is first in this set's lot order, and last of its options.
		await page.getByRole('button', { name: labels.change }).last().click();
		const names = page.locator('.pa-names');
		expect(await names.getByRole('textbox').last().inputValue()).toBe('Sushi');
		await names.getByRole('button').last().click();
		await page.getByRole('button', { name: 'Add an option' }).click();
		await names.getByRole('textbox').last().fill('Noodles');
		for (const [index, mark] of ['3', '2', '1'].entries()) {
			await box(page, index + 1, 'Noodles').fill(mark);
		}
		await count(page);
		await expect.poll(() => sent.length).toBe(2);
		const { lotOrder } = JSON.parse(sent[0] ?? '') as { lotOrder: string[] };
		expect(lotOrder).toEqual(['1', '2', '3']);
	});

	it('keep a lot order while the ballots change', async () => {
		const { page, sent } = await open('/');
		await fillIn(page);
		await count(page);
		await results(page, 11).waitFor();
		await box(page, 1, 'How many ballots').fill('8');
		await count(page);
		await results(page, 13).waitFor();
		const orders = sent.map((body) => {
			const { lotOrder } = JSON.parse(body) as { lotOrder: string[] };
			return lotOrder.join(' ');
		});
		expect(orders).toHaveLength(4);
		expect(new Set(orders)).toEqual(new Set(orders.slice(0, 1)));
	});
});

it.each([
	['is too busy', [503, 503, 429, 429], messages.failures.busy],
	['has something wrong with it', [500], messages.failures.broken],
	["can't be reached", ['offline'], messages.failures.unanswered],
] as const)('keeps what was entered when the API %s', async (_, refusals, message) => {
	const { page } = await open('/', {
		before: async (starting) => {
			await starting.clock.install();
		},
	});
	await fillIn(page);
	await refuseNext(page, ...refusals);
	await count(page);
	if (message === messages.failures.busy) {
		await page.getByText('The server is busy').waitFor();
		await page.clock.fastForward(10_000);
	}
	await page.getByText(message).waitFor();
	expect(await entered(page)).toEqual(filledIn);
	await page.getByRole('button', { name: labels.tryAgain }).click();
	await results(page, 11).waitFor();
});
