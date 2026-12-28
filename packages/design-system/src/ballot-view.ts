// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// How a visitor likes to see ballot groups. Like the page's colours (theme.ts), it's kept only in their browser, since it could show that they have a disability.

import { keepText, keptText } from './storage.ts';

/** One of the ways that BallotGroups shows ballots. */
export type BallotView = 'papers' | 'list' | 'table' | 'bars';

/** A view, as a visitor picks it. */
export interface BallotViewChoice {
	/** The view. */
	readonly value: BallotView;
	/** The words to pick it by. */
	readonly label: string;
}

/** Every view. A page starts on the first. */
export const ballotViews: readonly BallotViewChoice[] = [
	{ value: 'papers', label: 'Ballot papers' },
	{ value: 'list', label: 'A list' },
	{ value: 'table', label: 'A table' },
	{ value: 'bars', label: 'Bars' },
];

const key = 'ballot-view';

/**
Keeps the visitor's choice for their next page.
@param view - What the visitor picked.
@param storage - Gives the browser's storage. It's a function because reading `localStorage` throws when the browser refuses it.
@example
```ts
const kept = new Map<string, string>();
rememberBallotView('bars', () => ({ setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) }));
const value = kept.get('ballot-view'); // 'bars'
```
*/
export function rememberBallotView(
	view: BallotView,
	storage: () => Pick<Storage, 'setItem' | 'removeItem'>,
): void {
	keepText(key, view === 'papers' ? undefined : view, storage);
}

/**
Reads the choice that {@link rememberBallotView} kept.
@param storage - Gives the browser's storage.
@returns The view, which is ballot papers when there's no choice, or none that there is.
@example
```ts
rememberedBallotView(() => ({ getItem: () => 'bars' })); // 'bars'
```
*/
export function rememberedBallotView(storage: () => Pick<Storage, 'getItem'>): BallotView {
	const kept = keptText(key, storage);
	return ballotViews.find(({ value }) => value === kept)?.value ?? 'papers';
}
