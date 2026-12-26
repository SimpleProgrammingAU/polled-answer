// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The query and body every list shares, and the pages of a list that doesn't change while the API runs (docs/api-conventions.md, "Pagination"). The query is closed, so a misspelt parameter is rejected; the page is open, like every response schema, so a field added later doesn't fail older clients.

import { Type, type Static, type TSchema } from 'typebox';

import { ApiError } from './errors.ts';

// How many items a page holds when the request doesn't say.
const defaultLimit = 50;

/**
`?limit=` and `?cursor=`, for any list.
@since 0.1.0
*/
export const PageQuery = Type.Object(
	{
		/** How many items to return: from 1 to 100, and 50 when it's left out. */
		limit: Type.Optional(
			Type.Integer({
				minimum: 1,
				maximum: 100,
				default: defaultLimit,
				description: 'How many items to return.',
			}),
		),
		/** The previous page's `nextCursor`, to fetch the page after it. */
		cursor: Type.Optional(
			Type.String({
				minLength: 1,
				description: "The previous page's `nextCursor`, to fetch the page after it.",
			}),
		),
	},
	{ additionalProperties: false },
);

/**
A value {@link PageQuery} accepts.
@since 0.2.0
*/
export type PageQuery = Static<typeof PageQuery>;

/**
The body of one page of a list.
@typeParam Item - The type of the item schema, which the page's type keeps.
@param item - The schema of each item.
@param description - What the page holds, for the OpenAPI document.
@returns `{ items, nextCursor }`.
@example
```ts
import { Type } from 'typebox';
const MethodPage = pageOf(Type.Object({}), 'One page of voting methods.');
```
@since 0.1.0
*/
export function pageOf<Item extends TSchema>(item: Item, description: string) {
	return Type.Object(
		{
			/** The page's items, in order. */
			items: Type.Array(item, { description: "The page's items, in order." }),
			/** The cursor for the next page, or `null` on the last page. */
			nextCursor: Type.Union([Type.String(), Type.Null()], {
				description: 'Pass as `?cursor=` for the next page. `null` on the last page.',
			}),
		},
		{ description },
	);
}

/**
Makes an item's cursor, which clients never read or build.
@param id - The item's identifier.
@returns The identifier in base64url, so that it needs no escaping in a query string.
*/
function cursorFor(id: string): string {
	return Buffer.from(id).toBase64({ alphabet: 'base64url', omitPadding: true });
}

/**
One page of a list, as {@link pageOf} describes it.
@typeParam Item - The type of an item.
@since 0.2.0
*/
export interface Page<Item> {
	/** The page's items, in order. */
	readonly items: Item[];
	/** The cursor for the next page, or `null` on the last page. */
	readonly nextCursor: string | null;
}

/**
Pages a list that doesn't change while the API runs. Each item's cursor is made from its identifier, not its place, so a cursor still leads to the next item once a later version of the API adds others to the list.
@typeParam Item - The type of an item.
@param items - The whole list, in an order that depends on nothing but the items' identifiers, so that it doesn't change when anything else about an item does.
@param idOf - Gives an item's identifier, which no other item has. If a later version of the API changes it, a cursor made from the old one is refused.
@returns A function that gives the page a query asks for, and throws an `invalid_request` {@link ApiError} for a cursor that isn't one of the list's.
@example
```ts
const pageFor = pagesOf(['alice', 'bob', 'carol'], (name) => name);
const { items, nextCursor } = pageFor({ limit: 2 });
const rest = pageFor({ limit: 2, cursor: String(nextCursor) }); // { items: ['carol'], nextCursor: null }
```
@since 0.2.0
*/
export function pagesOf<Item>(
	items: readonly Item[],
	idOf: (item: Item) => string,
): (query: PageQuery) => Page<Item> {
	const cursors = items.map((item) => cursorFor(idOf(item)));
	const startAfter = new Map(cursors.map((cursor, index) => [cursor, index + 1]));
	return ({ limit = defaultLimit, cursor }) => {
		const start = cursor === undefined ? 0 : startAfter.get(cursor);
		if (start === undefined) {
			throw new ApiError('invalid_request', 'No such cursor.');
		}
		const end = start + limit;
		const last = end < items.length ? cursors[end - 1] : undefined;
		return { items: items.slice(start, end), nextCursor: last ?? null };
	};
}
