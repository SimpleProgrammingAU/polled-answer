// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The query and body every list shares (docs/api-conventions.md, "Pagination"). The query is closed, so a misspelt parameter is rejected; the page is open, like every response schema, so a field added later doesn't fail older clients.

import { Type, type TSchema } from 'typebox';

/** `?limit=` and `?cursor=`, for any list. */
export const PageQuery = Type.Object(
	{
		limit: Type.Optional(
			Type.Integer({
				minimum: 1,
				maximum: 100,
				default: 50,
				description: 'How many items to return.',
			}),
		),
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
The body of one page of a list.
@param item - The schema of each item.
@param description - What the page holds, for the OpenAPI document.
@returns `{ items, nextCursor }`.
*/
export function pageOf<Item extends TSchema>(item: Item, description: string) {
	return Type.Object(
		{
			items: Type.Array(item),
			nextCursor: Type.Union([Type.String(), Type.Null()], {
				description: 'Pass as `?cursor=` for the next page. `null` on the last page.',
			}),
		},
		{ description },
	);
}
