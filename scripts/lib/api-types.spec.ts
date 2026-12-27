// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import type { OpenAPI3 } from 'openapi-typescript';
import { expect, it } from 'vitest';

import { apiTypes, apiTypesPath, openapiPath } from './api-types.ts';
import { readText } from './workspace.ts';

const root = path.resolve(import.meta.dirname, '../..');

function documentWith(field: string): OpenAPI3 {
	return {
		openapi: '3.1.0',
		info: { title: 'Polls', version: '1.0.0' },
		paths: {},
		components: {
			schemas: {
				Result: {
					type: 'object',
					required: [field],
					properties: { [field]: { type: 'string' } },
				},
			},
		},
	};
}

it("are what the API's OpenAPI document gives (run `pnpm gen:api-types` if not)", async () => {
	const document = JSON.parse(readText(path.join(root, openapiPath))) as OpenAPI3;
	expect(readText(path.join(root, apiTypesPath))).toBe(await apiTypes(document));
});

it('change when a field of an answer does', async () => {
	expect(await apiTypes(documentWith('elected'))).toContain('readonly elected: string;');
	expect(await apiTypes(documentWith('winner'))).not.toContain('elected');
});
