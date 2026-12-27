// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Proves that the accessibility checks fail when they should, on a page with one mistake at a time.

// CSS's property, and the name of axe's rule.
// cspell:ignore color

import { describe, expect, it } from 'vitest';

import { accessibilityProblems, findingsNow } from './accessibility.ts';
import { browserFor, website } from './browser.ts';

const open = browserFor(website);

function pageWith(main: string): string {
	return `<!doctype html>
<html lang="en-AU">
	<head><title>A page</title><meta name="viewport" content="width=device-width" /></head>
	<body><main><h1>A page</h1>${main}</main></body>
</html>`;
}

describe('the accessibility checks', () => {
	it('find nothing wrong with a page that has no mistake', async () => {
		const { page } = await open('about:blank');
		await page.setContent(pageWith('<p>Text.</p><button type="button">Count</button>'));
		expect(await accessibilityProblems(page, { isWholePage: true })).toEqual([]);
	});

	it.each([
		['a button with no name', '<button type="button"></button>', 'button-name'],
		['a field with no label', '<input type="text" />', 'label'],
		['faint text', '<p style="color: #999">Text.</p>', 'color-contrast'],
		[
			'targets that are too small and too close',
			'<button type="button" style="all: unset; font-size: 10px">A</button><button type="button" style="all: unset; font-size: 10px">B</button>',
			'target-size',
		],
		[
			'something wider than a narrow screen',
			'<div style="width: 400px">Text.</div>',
			'scrolls',
		],
	])('find %s', async (_mistake, main, rule) => {
		const { page } = await open('about:blank');
		await page.setContent(pageWith(main));
		const problems = await accessibilityProblems(page, { isWholePage: false });
		expect(problems.some((problem) => problem.includes(rule))).toBe(true);
	});

	it("leave a person to look at contrast that axe can't measure", async () => {
		const { page } = await open('about:blank');
		await page.setContent(
			pageWith('<p style="background: linear-gradient(white, black)">Text.</p>'),
		);
		const { problems, forReview } = await findingsNow(page, { isWholePage: false });
		expect(problems).toEqual([]);
		expect(forReview.map(({ why }) => why).join('\n')).toContain('background gradient');
	});

	it("find what's only good practice on a whole page, and not on an example", async () => {
		const { page } = await open('about:blank');
		await page.setContent(pageWith('<h4>Skips two levels</h4>'));
		const example = await findingsNow(page, { isWholePage: false });
		expect(example.problems).toEqual([]);
		const { problems } = await findingsNow(page, { isWholePage: true });
		expect(problems.join('\n')).toContain('heading-order');
	});
});
