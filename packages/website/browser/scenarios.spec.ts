// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks the scenarios on the website's page, with the API's own code counting their ballots.

import catalogue from '@polledanswer/api/catalogue.json' with { type: 'json' };
import stored from '@polledanswer/api/scenarios.json' with { type: 'json' };
import type { CatalogueMethod } from '@polledanswer/api/src/catalogue.ts';
import type { StoredScenario } from '@polledanswer/api/src/scenario.ts';
import type { Page, Request } from 'playwright';
import { describe, expect, it } from 'vitest';

import { openingScenario } from '../src/scenarios.ts';
import { labels, messages, page as words } from '../src/words.ts';
import { accessibilityProblems } from './accessibility.ts';
import { holdAnswers, refuseNext, websiteWithApi } from './api.ts';
import { untilRunning } from './browser.ts';

const open = websiteWithApi();

const scenarios = stored as readonly StoredScenario[];
const nameOf = new Map((catalogue as readonly CatalogueMethod[]).map(({ id, name }) => [id, name]));
const opening = scenarios.find(({ id }) => id === openingScenario);

function scenarioName(id: string): string | undefined {
	return scenarios.find((scenario) => scenario.id === id)?.name;
}

async function count(page: Page): Promise<void> {
	await page.getByRole('button', { name: labels.count, exact: true }).click();
}

function isForCount(request: Request): boolean {
	return request.method() === 'POST';
}

async function untilCounted(page: Page): Promise<void> {
	await page.getByRole('heading', { name: labels.shows }).waitFor();
}

function searchIn(page: Page): string {
	const { search } = new URL(page.url());
	return search;
}

async function heading(page: Page): Promise<string | null> {
	return page.getByRole('heading', { level: 2 }).first().textContent();
}

// What each voting method elects, by the ballot set's description and the voting method's name, as the scenario's file says it.
function electedIn({ ballotSets }: StoredScenario): unknown {
	const sets = ballotSets.map(({ description, counts }) => {
		const results = counts.map(({ rules, elected }) => {
			const method = nameOf.get(rules.method);
			return [method, elected];
		});
		return [description, Object.fromEntries(results) as unknown];
	});
	return Object.fromEntries(sets);
}

// What each voting method elected, by the ballot set's description and the voting method's name, as the page shows it.
async function electedOn(page: Page, scenario: StoredScenario): Promise<unknown> {
	const sets = await Promise.all(
		scenario.ballotSets.map(async ({ description }) => {
			const cards = page.getByRole('region', { name: description }).locator('article');
			const results = await cards.evaluateAll((articles) => {
				return articles.map((article) => {
					return [
						article.querySelector(':scope h4')?.textContent.trim(),
						[...article.querySelectorAll(':scope .pa-elected .pa-option')].map(
							(option) => option.textContent.trim(),
						),
					];
				});
			});
			return [description, Object.fromEntries(results) as unknown];
		}),
	);
	return Object.fromEntries(sets);
}

describe('a scenario', () => {
	it.each(scenarios.map((scenario) => [scenario.name, scenario] as const))(
		'elects what its file says, in every ballot set: %s',
		async (_, scenario) => {
			const { page, problems } = await open(`/?scenario=${scenario.id}`);
			await expect.poll(() => heading(page)).toBe(scenario.name);
			expect(await page.getByText(scenario.shows).count()).toBe(0);
			await count(page);
			await untilCounted(page);
			expect(await electedOn(page, scenario)).toEqual(electedIn(scenario));
			expect(await page.getByText(scenario.shows).count()).toBe(1);
			expect(problems).toEqual([]);
		},
	);

	it('shows its ballots, but not what it shows, before the count, without JavaScript too', async () => {
		const { page } = await open('/', { context: { javaScriptEnabled: false } });
		const [set] = opening?.ballotSets ?? [];
		const ballots = page.getByRole('region', { name: set?.description ?? '' });
		expect(await ballots.getByRole('listitem').first().innerText()).toMatch(
			/18 ballots\s+1\s*Platypus/v,
		);
		// Playwright doesn't look for text inside `<noscript>`, though the browser shows it.
		expect(await page.locator('main').innerText()).toContain(messages.noScript);
		expect(await page.getByText(opening?.shows ?? '').count()).toBe(0);
	});

	it.each(
		scenarios.filter(({ dataset }) => dataset).map(({ id, dataset }) => [id, dataset] as const),
	)("has its credit beside its ballots, when it's a real election: %s", async (id, dataset) => {
		const { page } = await open(`/?scenario=${id}`);
		await page.getByRole('link', { name: dataset?.credit ?? '', exact: true }).waitFor();
		expect(await page.getByText(dataset?.changes ?? '').isVisible()).toBe(true);
		expect(
			await page
				.getByRole('link', { name: dataset?.licence.name ?? '' })
				.getAttribute('href'),
		).toBe(dataset?.licence.url);
	});

	it('says when the lot order broke a tie, and gives the lot order', async () => {
		const { page } = await open('/?scenario=condorcet-cycle');
		await count(page);
		await untilCounted(page);
		const tied = page.locator('article').filter({ hasText: messages.tieBroken });
		expect(await tied.getByRole('heading', { level: 4 }).allTextContents()).toEqual([
			'Copeland',
			'Copeland',
		]);
		expect(await page.getByText('Lot order: Pizza, then').count()).toBe(1);
		expect(await page.getByText('Lot order: Sushi, then').count()).toBe(1);
	});

	it.each(scenarios.map(({ id }) => id))(
		'is accessible before and after the count: %s',
		async (id) => {
			const { page, problems } = await open(`/?scenario=${id}`);
			expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
			await count(page);
			await untilCounted(page);
			expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
			expect(problems).toEqual([]);
		},
	);
});

it("works in a browser without ES2025's iterator helpers, such as Safari before 18.4", async () => {
	const { page, problems } = await open('/', {
		before: async (starting) => {
			await starting.addInitScript(() => {
				const arrayIterator = Object.getPrototypeOf([].values()) as object;
				const iterator = Object.getPrototypeOf(arrayIterator) as Record<string, unknown>;
				for (const helper of [
					'drop',
					'every',
					'filter',
					'find',
					'flatMap',
					'forEach',
					'map',
					'reduce',
					'some',
					'take',
					'toArray',
				]) {
					// eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- An older browser has none of them.
					delete iterator[helper];
				}
			});
		},
	});
	expect(await page.evaluate(() => 'some' in [].values())).toBe(false);
	await count(page);
	await untilCounted(page);

	const mine = page.getByRole('group', { name: 'Ballot group 1' });
	await mine.getByLabel('Option 1').fill('1');
	await mine.getByLabel('Option 2').fill('1');
	await page.getByRole('button', { name: labels.countMine }).click();
	await page.getByText(messages.repeated(1, 2)).first().waitFor();
	expect(problems).toEqual([]);
});

describe('picking a scenario', () => {
	it('shows it, forgets the last one, and puts it in the address to share', async () => {
		const { page } = await open('/');
		await count(page);
		await untilCounted(page);
		await page.getByLabel(labels.scenario).selectOption({ label: 'Spoiler effect' });
		expect(await heading(page)).toBe('Spoiler effect');
		expect(await page.locator('article').count()).toBe(0);
		expect(searchIn(page)).toBe('?scenario=spoiler-effect');

		await page.reload();
		await untilRunning(page);
		await expect.poll(() => heading(page)).toBe('Spoiler effect');
		expect(await page.getByLabel(labels.scenario).inputValue()).toBe('spoiler-effect');

		await page.getByLabel(labels.scenario).selectOption(openingScenario);
		expect(searchIn(page)).toBe('');
	});

	it('goes with the address when the link on the logo changes it, and when Back does', async () => {
		const { page } = await open('/?scenario=alaska-2022');
		await expect.poll(() => heading(page)).toBe(scenarioName('alaska-2022'));
		await page.getByRole('banner').getByRole('link').click();
		await expect.poll(() => heading(page)).toBe(opening?.name);
		expect(searchIn(page)).toBe('');

		await page.goBack();
		await expect.poll(() => heading(page)).toBe(scenarioName('alaska-2022'));
		expect(searchIn(page)).toBe('?scenario=alaska-2022');
	});

	it("goes with the address when Back leaves the visitor's own ballots", async () => {
		const { page } = await open('/?scenario=alaska-2022');
		await page.getByRole('link', { name: labels.useMyOwn }).click();
		await page.getByLabel(labels.scenario).selectOption('centre-squeeze');
		await expect.poll(() => searchIn(page)).toBe('?scenario=centre-squeeze');
		expect(await heading(page)).toBe(scenarioName('centre-squeeze'));

		await page.goBack();
		await expect.poll(() => heading(page)).toBe(scenarioName('alaska-2022'));
		expect(searchIn(page)).toBe('?scenario=alaska-2022');
		expect(await page.getByLabel(labels.scenario).inputValue()).toBe('alaska-2022');
	});

	it('goes on with the opening one when the address names none that there is', async () => {
		const { page } = await open('/?scenario=nothing');
		expect(await heading(page)).toBe(opening?.name);
	});

	it("keeps what's picked before the page's code has arrived", async () => {
		const { promise: arrived, resolve } = Promise.withResolvers<undefined>();
		const { page } = await open('/', {
			before: async (starting) => {
				await starting.route('**/_app/**/*.js', async (route) => {
					await arrived;
					await route.continue();
				});
				void starting
					.getByLabel(labels.scenario)
					.selectOption('centre-squeeze')
					.then(async () => starting.getByText('Bars', { exact: true }).click())
					.then(() => {
						resolve(undefined);
					});
			},
		});
		await expect.poll(() => searchIn(page)).toBe('?scenario=centre-squeeze');
		expect(await heading(page)).toBe('Centre squeeze');
		expect(await page.getByRole('radio', { name: 'Bars' }).isChecked()).toBe(true);
		expect(await page.locator('.pa-share').count()).toBeGreaterThan(0);
	});
});

describe('the ballots', () => {
	it('are shown the way the visitor likes, on their next visit too', async () => {
		const { page } = await open('/');
		await page.getByText('A table', { exact: true }).click();
		// The choice is for every ballot set.
		expect(await page.getByRole('table').count()).toBe(opening?.ballotSets.length);
		await page.reload();
		await untilRunning(page);
		await expect.poll(() => page.getByRole('table').count()).toBe(opening?.ballotSets.length);
	});

	it('start with the largest groups when there are many, and show them all when asked', async () => {
		const { page } = await open('/?scenario=debian-2006');
		const papers = page.locator('.pa-paper');
		await expect.poll(() => papers.count()).toBe(12);
		await page.getByRole('button', { name: 'Show all 378 ballot groups' }).click();
		expect(await papers.count()).toBe(378);
		await page.getByRole('button', { name: 'Show fewer ballot groups' }).click();
		expect(await papers.count()).toBe(12);
	});
});

describe('a count', () => {
	it('works by keyboard, and leaves the focus on the results', async () => {
		const { page } = await open('/');
		await page.getByLabel(labels.scenario).focus();
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await page.keyboard.press('Enter');
		await untilCounted(page);
		const results = page.getByRole('heading', { name: 'Results from these 55 ballots' });
		await expect
			.poll(() => results.first().evaluate((node) => node === document.activeElement))
			.toBe(true);
		expect(await page.getByRole('status').first().textContent()).toBe(messages.counted(55));
	});

	it('leaves the focus where it is when the visitor has gone on to something else', async () => {
		const { page } = await open('/', {
			before: async (starting) => {
				await starting.clock.install();
			},
		});
		await refuseNext(page, 503, 503);
		await count(page);
		await page.getByText('The server is busy').waitFor();
		await page.locator('#option-1').focus();
		await page.clock.fastForward(10_000);
		await untilCounted(page);
		expect(await page.evaluate(() => document.activeElement?.id)).toBe('option-1');
	});

	it('marks the option that the visitor follows, in every result', async () => {
		const { page } = await open('/');
		await count(page);
		await page.getByLabel(labels.follow).selectOption('Galah');
		expect(await page.locator('article .pa-option-followed').count()).toBe(
			await page.locator('article').count(),
		);
	});

	it('says that it is still going when it takes more than a second', async () => {
		const { page } = await open('/', {
			before: async (starting) => {
				await starting.clock.install();
			},
		});
		const release = await holdAnswers(page);
		// The clock goes on by itself until it's paused, and a slow computer would take it past the second.
		await page.clock.pauseAt(Date.now() + 60_000);
		await count(page);
		const counting = page.getByText(messages.counting(55));
		await page.clock.runFor(900);
		expect(await counting.count()).toBe(0);
		await page.clock.runFor(200);
		await counting.waitFor();
		await page.clock.resume();
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
		release();
		await untilCounted(page);
		expect(await counting.count()).toBe(0);
	});

	it.each([
		['before any answer', 0],
		['after the answer for one ballot set', 1],
	])('is dropped when the visitor picks another scenario %s', async (_, answers) => {
		const { page } = await open('/');
		const release = await holdAnswers(page, answers);
		const answered =
			answers === 0 ? undefined : page.waitForEvent('requestfinished', isForCount);
		await count(page);
		await answered;
		await page.getByLabel(labels.scenario).selectOption('spoiler-effect');
		release();
		// Long enough for a dropped count to have shown its results.
		await page.waitForTimeout(300);
		expect(await page.locator('article').count()).toBe(0);
		expect(await page.getByRole('button', { name: labels.count, exact: true }).count()).toBe(1);

		await count(page);
		await untilCounted(page);
		const spoiler = scenarios.find(({ id }) => id === 'spoiler-effect');
		expect(await page.locator('article').count()).toBe(
			spoiler?.ballotSets.flatMap(({ counts }) => counts).length,
		);
	});
});

describe('a count that the API refuses', () => {
	it('is tried once more by itself', async () => {
		const { page } = await open('/', {
			before: async (starting) => {
				await starting.clock.install();
			},
		});
		await refuseNext(page, 429, 503);
		await count(page);
		await page.getByText('The server is busy').waitFor();
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
		await page.clock.fastForward(10_000);
		await untilCounted(page);
	});

	it.each([
		['is still too busy', [429, 429, 503, 503], messages.failures.busy],
		['has something wrong with it', [500, 500], messages.failures.broken],
		["can't be reached", ['offline', 'offline'], messages.failures.unanswered],
	] as const)(
		'says so when the API %s, and offers to try again',
		async (_, refusals, message) => {
			const { page } = await open('/', {
				before: async (starting) => {
					await starting.clock.install();
				},
			});
			await refuseNext(page, ...refusals);
			await count(page);
			if (message === messages.failures.busy) {
				await page.getByText('The server is busy').waitFor();
				await page.clock.fastForward(10_000);
			}
			await page.getByRole('alert').getByText(message).waitFor();
			const again = page.getByRole('button', { name: labels.tryAgain });
			await expect
				.poll(() => again.evaluate((node) => node === document.activeElement))
				.toBe(true);
			expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);

			await again.click();
			await untilCounted(page);
			expect(await page.getByRole('alert').count()).toBe(0);
		},
	);

	it('leaves the results of the other ballot sets, and can be tried by itself', async () => {
		const { page, sent } = await open('/');
		await refuseNext(page, 500);
		await count(page);
		await page.getByRole('heading', { name: labels.setNotCounted }).waitFor();
		expect(await page.locator('article').count()).toBeGreaterThan(0);
		expect(await page.getByLabel(labels.follow).count()).toBe(1);
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);

		const before = sent.length;
		await page.getByRole('button', { name: labels.tryAgain }).click();
		await expect.poll(() => page.locator('article').count()).toBe(6);
		expect(sent.length - before).toBe(1);
		expect(await page.getByLabel(labels.follow).count()).toBe(1);
	});
});

it("tells a search engine what it's for", async () => {
	const { page } = await open('/');
	expect(await page.locator('meta[name="description"]').getAttribute('content')).toBe(
		words.description,
	);
});
