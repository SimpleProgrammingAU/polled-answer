// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { ApiError } from './errors.ts';
import { pagesOf, type Page, type PageQuery } from './pagination.ts';

const voters = ['alice', 'bob', 'carol', 'dave', 'erin'];
const pageFor = pagesOf(voters, (name) => name);

// Every page of a list, following each cursor to the next.
function pagesWith(query: (asked: PageQuery) => Page<string>, limit: number): string[][] {
	const pages: string[][] = [];
	let cursor: string | null | undefined;
	while (cursor !== null) {
		const { items, nextCursor } = query({ limit, ...(cursor !== undefined && { cursor }) });
		pages.push(items);
		cursor = nextCursor;
	}
	return pages;
}

describe('pagesOf', () => {
	it.each([
		[1, [['alice'], ['bob'], ['carol'], ['dave'], ['erin']]],
		[2, [['alice', 'bob'], ['carol', 'dave'], ['erin']]],
		[4, [['alice', 'bob', 'carol', 'dave'], ['erin']]],
		[5, [voters]],
		[100, [voters]],
	])('gives the whole list, %i at a time, with no item twice', (limit, pages) => {
		expect(pagesWith(pageFor, limit)).toEqual(pages);
	});

	it('gives an empty list one empty page', () => {
		expect(pagesOf([], String)({ limit: 10 })).toEqual({ items: [], nextCursor: null });
	});

	it('gives 50 items when the query does not say how many', () => {
		const many = Array.from({ length: 51 }, (_, index) => `option-${String(index)}`);
		expect(pagesOf(many, (id) => id)({}).items).toHaveLength(50);
	});

	it('gives a cursor the same place once the list gains items', () => {
		const { nextCursor } = pageFor({ limit: 2 });
		const longer = pagesOf(['aaron', ...voters, 'frank'], (name) => name);
		expect(longer({ limit: 1, cursor: String(nextCursor) }).items).toEqual(['carol']);
	});

	it.each([
		["an item's identifier itself", 'bob'],
		['one for an item the list does not have', 'bWFsbG9yeQ'],
		// Node decodes this as it decodes Ym9i, so a lenient reader would take it for bob's.
		['one written another way', 'Ym9i='],
	])('refuses a cursor that is %s', (_, cursor) => {
		expect(() => pageFor({ limit: 2, cursor })).toThrow(ApiError);
		expect(() => pageFor({ limit: 2, cursor })).toThrow('No such cursor.');
	});
});
