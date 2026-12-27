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

/**
Checks a page as it is now.
@param page - The page.
@param options - How much of a page it is.
@returns One line for each thing that's wrong.
*/
export async function problemsNow(page: Page, { isWholePage, within }: Options): Promise<string[]> {
	const axe = new AxeBuilder({ page });
	axe.withTags(isWholePage ? [...wcag, bestPractice] : wcag);
	if (within !== undefined) {
		axe.include(within);
	}
	const { violations, incomplete } = await axe.analyze();
	for (const { id, help, nodes } of incomplete) {
		// Axe can't tell, so a person has to look.
		console.warn(
			`Needs review: ${id} (${help}), at ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
		);
	}
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	return [
		...violations.flatMap(({ id, help, nodes }) =>
			nodes.map(({ target }) => `${id}: ${help}, at ${target.join(' ')}`),
		),
		...(overflow > 0 ? [`scrolls ${String(overflow)}px sideways`] : []),
	];
}

/**
Checks a page in light and dark, on a narrow screen and a wide one.
@param page - The page.
@param options - How much of a page it is.
@returns One line for each thing that's wrong, and where.
*/
export async function accessibilityProblems(page: Page, options: Options): Promise<string[]> {
	const problems: string[] = [];
	for (const colorScheme of colourSchemes) {
		await page.emulateMedia({ colorScheme });
		for (const width of widths) {
			await page.setViewportSize({ width, height: 900 });
			const found = await problemsNow(page, options);
			problems.push(...found.map((each) => `${colorScheme}, ${String(width)}px: ${each}`));
		}
	}
	return problems;
}
