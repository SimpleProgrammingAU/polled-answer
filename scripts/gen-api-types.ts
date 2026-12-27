// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes the types of the API's requests and answers for the website, from the API's OpenAPI document (scripts/lib/api-types.ts). scripts/lib/api-types.spec.ts fails when the committed file isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import type { OpenAPI3 } from 'openapi-typescript';

import { apiTypes, apiTypesPath, openapiPath } from './lib/api-types.ts';
import { readText } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const document = JSON.parse(readText(path.join(root, openapiPath))) as OpenAPI3;
writeFileSync(path.join(root, apiTypesPath), await apiTypes(document));
