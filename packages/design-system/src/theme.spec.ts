// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { describe, expect, it } from 'vitest';

import { rememberTheme, shownTheme, showTheme, themeKey, type Theme } from './theme.ts';

function storageHolding(kept: Map<string, string>): Pick<Storage, 'setItem' | 'removeItem'> {
	return {
		setItem: (key, value) => {
			kept.set(key, value);
		},
		removeItem: (key) => {
			kept.delete(key);
		},
	};
}

describe('rememberTheme', () => {
	it.each<Theme>(['light', 'dark'])('keeps %s for the next page', (theme) => {
		const kept = new Map<string, string>();
		rememberTheme(theme, () => storageHolding(kept));
		expect([...kept]).toEqual([[themeKey, theme]]);
	});

	it("keeps nothing for the device's colours", () => {
		const kept = new Map([[themeKey, 'dark']]);
		rememberTheme('device', () => storageHolding(kept));
		expect(kept.size).toBe(0);
	});

	it('goes without storage that the browser refuses', () => {
		expect(() => {
			rememberTheme('dark', () => {
				throw new Error('The operation is insecure.');
			});
		}).not.toThrow();
	});
});

describe('showTheme and shownTheme', () => {
	it.each<Theme>(['light', 'dark'])('mark the page as %s', (theme) => {
		const root: { dataset: DOMStringMap } = { dataset: {} };
		showTheme(theme, root);
		expect(root.dataset).toEqual({ theme });
		expect(shownTheme(root)).toBe(theme);
	});

	it("leave the page to the device's colours", () => {
		const root: { dataset: DOMStringMap } = { dataset: { theme: 'dark' } };
		showTheme('device', root);
		expect(root.dataset).toEqual({});
		expect(shownTheme(root)).toBe('device');
	});

	it("read a theme there is none of as the device's colours", () => {
		expect(shownTheme({ dataset: { theme: 'sepia' } })).toBe('device');
	});
});
