// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Checks every example in the design system, as example.html shows it.

import { expect, it } from 'vitest';

import { accessibilityProblems } from './accessibility.ts';
import { browserFor, designSystem, exampleNames } from './browser.ts';

const open = browserFor(designSystem);

it.each(exampleNames)('%s has an accessible example', async (name) => {
	const { page, problems } = await open(`/components/${name}/example.html`);
	expect(await accessibilityProblems(page, { isWholePage: false })).toEqual([]);
	expect(problems).toEqual([]);
});
