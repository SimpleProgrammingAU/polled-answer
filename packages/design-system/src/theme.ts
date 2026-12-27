// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// The colours a visitor picks in the footer. They're kept only in the visitor's browser, and a browser can refuse a page its storage, in which case a choice lasts until the page is left. The website's `static/theme.js` reads the choice back, before the next page is drawn.

/** The colours a visitor picks: what their device asks for, light or dark. */
export type Theme = 'device' | 'light' | 'dark';

/** The name the choice is kept under, as `static/theme.js` reads it. */
export const themeKey = 'theme';

function keep(theme: Theme, storage: Pick<Storage, 'setItem' | 'removeItem'>): void {
	if (theme === 'device') {
		storage.removeItem(themeKey);
	} else {
		storage.setItem(themeKey, theme);
	}
}

/**
Keeps the visitor's choice for their next page. The device's colours are kept as nothing at all, so a visitor who goes back to them leaves no trace.
@param theme - What the visitor picked.
@param storage - Gives the browser's storage. It's a function because reading `localStorage` throws when the browser refuses it.
@example
```ts
const kept = new Map<string, string>();
rememberTheme('dark', () => ({ setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }));
const value = kept.get('theme'); // 'dark'
```
*/
export function rememberTheme(
	theme: Theme,
	storage: () => Pick<Storage, 'setItem' | 'removeItem'>,
): void {
	try {
		keep(theme, storage());
	} catch {
		// The page already shows the choice, which now lasts until the visitor leaves it.
	}
}

/**
Shows the page in some colours, by the attribute that tokens.css reads.
@param theme - The colours to show.
@param root - The page's `html` element.
@example
```ts
const root: { dataset: DOMStringMap } = { dataset: {} };
showTheme('dark', root);
const { theme } = root.dataset; // 'dark'
```
*/
export function showTheme(theme: Theme, root: Pick<HTMLElement, 'dataset'>): void {
	if (theme === 'device') {
		delete root.dataset.theme;
	} else {
		root.dataset.theme = theme;
	}
}

/**
Reads the colours that the page is in, as {@link showTheme} sets them.
@param root - The page's `html` element.
@returns The colours, which are the device's when the page has been given no others.
@example
```ts
const theme = shownTheme({ dataset: { theme: 'dark' } }); // 'dark'
```
*/
export function shownTheme(root: Pick<HTMLElement, 'dataset'>): Theme {
	const { theme } = root.dataset;
	return theme === 'light' || theme === 'dark' ? theme : 'device';
}
