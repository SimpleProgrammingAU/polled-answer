// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Holds static/theme.js to the design system's own code. A page has to run it before it's drawn, so it's a script of its own that can import nothing.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';

import { rememberTheme, shownTheme, type Theme } from '@polledanswer/design-system/theme.ts';
import { describe, expect, it } from 'vitest';

const script = readFileSync(path.join(import.meta.dirname, '../static/theme.js'), 'utf8');

function refuseStorage(): never {
	throw new Error('The operation is insecure.');
}

// Runs the script as a new page does, and reads the colours that it leaves the page in. A browser gives a page its storage, or throws.
function themeOfNextPage(storage: () => Pick<Storage, 'getItem'>): Theme {
	const root: { dataset: DOMStringMap } = { dataset: {} };
	runInNewContext(script, {
		document: { documentElement: root },
		get localStorage() {
			return storage();
		},
	});
	return shownTheme(root);
}

describe('static/theme.js', () => {
	it.each<Theme>(['device', 'light', 'dark'])(
		'puts the next page in what the footer keeps for %s',
		(theme) => {
			const kept = new Map([['theme', 'light']]);
			rememberTheme(theme, () => {
				return {
					setItem: (key, value) => {
						kept.set(key, value);
					},
					removeItem: (key) => {
						kept.delete(key);
					},
				};
			});
			const getItem = (key: string): string | null => kept.get(key) ?? null;
			expect(themeOfNextPage(() => ({ getItem }))).toBe(theme);
		},
	);

	it('ignores a theme that there is none of', () => {
		expect(themeOfNextPage(() => ({ getItem: () => 'sepia' }))).toBe('device');
	});

	it("leaves the page in the device's colours when the browser refuses it storage", () => {
		expect(themeOfNextPage(refuseStorage)).toBe('device');
	});
});
