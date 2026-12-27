// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, it } from 'vitest';

const packages = path.join(import.meta.dirname, '../..');

it('is under the same licence as the design system', () => {
	const [website, designSystem] = ['website', 'design-system'].map((name) =>
		readFileSync(path.join(packages, name, 'LICENSE.md'), 'utf8'),
	);
	expect(website).toBe(designSystem);
});
