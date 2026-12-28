// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes the types of the API's requests and answers for the website, from the OpenAPI document. A field that the API renames or takes away then fails the website's type check, before anyone sees a broken page.

import openapiTypes, { astToString, type OpenAPI3 } from 'openapi-typescript';
import { format, resolveConfig } from 'prettier';

/** The document that the types are made from, from the repository's root. */
export const openapiPath = 'packages/api/openapi.json';

/** The file that holds them, from the repository's root. */
export const apiTypesPath = 'packages/website/api-types.ts';

const header = `// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// The API's requests and answers, written from ${openapiPath} by \`pnpm gen:api-types\`. Change the API's schemas rather than this file.

/* eslint-disable unicorn/no-asterisk-prefix-in-documentation-comments, @typescript-eslint/consistent-indexed-object-style -- openapi-typescript writes its comments and its records this way. */
`;

/**
Writes the types of an API's requests and answers.
@param document - The API's OpenAPI document.
@returns The text of {@link apiTypesPath}, as Prettier formats it.
@example
```ts
const types = await apiTypes({ openapi: '3.1.0', info: { title: 'Polls', version: '1.0.0' }, paths: {} });
const hasPaths = types.includes('export type paths'); // true
```
*/
export async function apiTypes(document: OpenAPI3): Promise<string> {
	// A description goes in a comment of its own, and TypeDoc doesn't know the tag that openapi-typescript puts before it.
	const types = astToString(await openapiTypes(document, { immutable: true })).replaceAll(
		'@description ',
		'',
	);
	const options = await resolveConfig(apiTypesPath);
	return format(`${header}\n${types}`, { ...options, filepath: apiTypesPath });
}
