// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Keeps what a visitor picks or enters in their own browser. A browser can refuse a page its storage, and the page then goes on without it: what they picked is still on the page, and lasts until they leave it.

function write(
	key: string,
	text: string | undefined,
	storage: Pick<Storage, 'setItem' | 'removeItem'>,
): void {
	if (text === undefined) {
		storage.removeItem(key);
	} else {
		storage.setItem(key, text);
	}
}

/**
Keeps some text, or removes what was kept.
@param key - The name to keep it under.
@param text - The text, or nothing at all to leave no trace of it.
@param storage - Gives the browser's storage. It's a function because reading `localStorage` or `sessionStorage` throws when the browser refuses it.
@example
```ts
const kept = new Map<string, string>();
keepText('theme', 'dark', () => ({ setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }));
const text = kept.get('theme'); // 'dark'
```
*/
export function keepText(
	key: string,
	text: string | undefined,
	storage: () => Pick<Storage, 'setItem' | 'removeItem'>,
): void {
	try {
		write(key, text, storage());
	} catch {
		// The browser refuses it, or has no room left.
	}
}

/**
Reads the text that {@link keepText} kept.
@param key - The name it was kept under.
@param storage - Gives the browser's storage.
@returns The text, or `null` when none was kept or the browser refuses its storage.
@example
```ts
keptText('theme', () => ({ getItem: () => 'dark' })); // 'dark'
```
*/
export function keptText(key: string, storage: () => Pick<Storage, 'getItem'>): string | null {
	try {
		return storage().getItem(key);
	} catch {
		return null;
	}
}
