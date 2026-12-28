// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { describe, expect, it } from 'vitest';

import {
	ballotViews,
	rememberBallotView,
	rememberedBallotView,
	type BallotView,
} from './ballot-view.ts';

function storageHolding(
	kept: Map<string, string>,
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
	return {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => {
			kept.set(key, value);
		},
		removeItem: (key) => {
			kept.delete(key);
		},
	};
}

function refuseStorage(): never {
	throw new Error('The operation is insecure.');
}

describe('the way a visitor likes to see ballots', () => {
	it.each(ballotViews.map(({ value }) => value))('is kept: %s', (view: BallotView) => {
		const storage = storageHolding(new Map([['ballot-view', 'list']]));
		rememberBallotView(view, () => storage);
		expect(rememberedBallotView(() => storage)).toBe(view);
	});

	it('is kept as nothing at all once it is what a page starts on', () => {
		const kept = new Map([['ballot-view', 'list']]);
		rememberBallotView('papers', () => storageHolding(kept));
		expect(kept.size).toBe(0);
	});

	it('is ballot papers when what was kept is no view', () => {
		const storage = storageHolding(new Map([['ballot-view', 'pie']]));
		expect(rememberedBallotView(() => storage)).toBe('papers');
	});

	it('is ballot papers when the browser refuses the page its storage', () => {
		rememberBallotView('list', refuseStorage);
		expect(rememberedBallotView(refuseStorage)).toBe('papers');
	});
});
