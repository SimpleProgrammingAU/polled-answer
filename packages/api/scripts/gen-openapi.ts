// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes openapi.json from the routes' schemas. The `gen:openapi` script formats it afterwards, and
// src/app.spec.ts fails when it's stale.

import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { buildApp } from '../src/app.ts';

const app = await buildApp();
await app.ready();
await writeFile(
	path.resolve(import.meta.dirname, '..', 'openapi.json'),
	`${JSON.stringify(app.swagger(), undefined, '\t')}\n`,
);
await app.close();
