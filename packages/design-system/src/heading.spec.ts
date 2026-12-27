// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { expect, it } from 'vitest';

import { headingTag, headingTagWithin, type HeadingLevel } from './heading.ts';

it.each<[HeadingLevel, string, string]>([
	[2, 'h2', 'h3'],
	[5, 'h5', 'h6'],
])('a heading at level %d is an %s, and one inside its part is an %s', (level, tag, within) => {
	expect(headingTag(level)).toBe(tag);
	expect(headingTagWithin(level)).toBe(within);
});
