// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The query and body every list shares (docs/api-conventions.md, "Pagination"). The query is closed, so a misspelt parameter is rejected; the page is open, like every response schema, so a field added later doesn't fail older clients.

import { Type, type TSchema } from 'typebox';

/** `?limit=` and `?cursor=`, for any list. */
export const PageQuery = Type.Object(
	{
		/** How many items to return: from 1 to 100, and 50 when it's left out. */
		limit: Type.Optional(
			Type.Integer({
				minimum: 1,
				maximum: 100,
				default: 50,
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
