// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes packages/api/catalogue.json, the method catalogue that the API serves, from docs/methods/ (scripts/lib/catalogue.ts), once nothing in docs/methods/ breaks its rules. The `gen:catalogue` script formats it afterwards, and `pnpm check:methods` fails when the committed file isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { catalogueFile, methodCatalogue } from './lib/catalogue.ts';
import { methodsFilesIn } from './lib/methods-reader.ts';
import { methodsViolations } from './lib/methods.ts';

const root = path.resolve(import.meta.dirname, '..');
const files = methodsFilesIn(root);
const violations = methodsViolations(files);
if (violations.length === 0) {
	const json = JSON.stringify(methodCatalogue(files), undefined, '\t');
	writeFileSync(path.join(root, catalogueFile), `${json}\n`);
} else {
	for (const violation of violations) {
		console.error(violation);
	}
	process.exitCode = 1;
}
