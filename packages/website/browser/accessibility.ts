// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// The accessibility checks that a browser can make by itself. CONTRIBUTING.md, "Checks by hand", says what's left to check by hand.

import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from 'playwright';

// Every rule of WCAG 2.2 at levels A and AA that axe can check, by the version that added it.
const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'];

// What axe recommends beyond WCAG, such as one main heading on a page. Most of it is about a whole page, so an example of one component can't meet it.
const bestPractice = 'best-practice';

/** The narrowest screen that a page has to fit, and a wide one. */
const widths = [320, 1280];

const colourSchemes = ['light', 'dark'] as const;

interface Options {
	/** Whether it's a whole page, rather than an example of a component. */
	readonly isWholePage: boolean;
	/** The part of the page to check, as a CSS selector, or all of it without one. */
	readonly within?: string;
}

interface Findings {
	/** One line for each thing that's wrong. */
	readonly problems: readonly string[];
	/** Each thing that axe can't tell, so a person has to look. */
	readonly forReview: readonly { readonly why: string; readonly where: string }[];
}

/**
Checks a page as it is now.
@param page - The page.
@param options - How much of a page it is.
@returns What's wrong, and what a person has to look at.
*/
export async function findingsNow(page: Page, { isWholePage, within }: Options): Promise<Findings> {
	const axe = new AxeBuilder({ page });
	axe.withTags(isWholePage ? [...wcag, bestPractice] : wcag);
	if (within !== undefined) {
		axe.include(within);
	}
	const { violations, incomplete } = await axe.analyze();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	return {
		problems: [
			...violations.flatMap(({ id, help, nodes }) =>
				nodes.map(({ target }) => `${id}: ${help}, at ${target.join(' ')}`),
			),
			...(overflow > 0 ? [`scrolls ${String(overflow)}px sideways`] : []),
		],
		forReview: incomplete.flatMap(({ id, nodes }) => {
			return nodes.map(({ target, any, all, none }) => {
				const reasons = [...any, ...all, ...none].map(({ message }) => message);
				return { why: `${id}: ${reasons.join('; ')}`, where: target.join(' ') };
			});
		}),
	};
}

/**
Checks a page in light and dark, on a narrow screen and a wide one, and prints what a person has to
look at.
@param page - The page.
@param options - How much of a page it is.
@returns One line for each thing that's wrong, and where.
*/
export async function accessibilityProblems(page: Page, options: Options): Promise<string[]> {
	const problems: string[] = [];
	const forReview: Findings['forReview'][number][] = [];
	for (const colorScheme of colourSchemes) {
		await page.emulateMedia({ colorScheme });
		for (const width of widths) {
			await page.setViewportSize({ width, height: 900 });
			const found = await findingsNow(page, options);
			problems.push(
				...found.problems.map((each) => `${colorScheme}, ${String(width)}px: ${each}`),
			);
			forReview.push(...found.forReview);
		}
	}
	const byReason = Map.groupBy(forReview, ({ why }) => why);
	for (const [why, places] of byReason) {
		const where = new Set(places.map((place) => place.where));
		console.warn(`Needs review: ${why}, at ${[...where].join(', ')}`);
	}
	return problems;
}
