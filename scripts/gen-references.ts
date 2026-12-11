// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes docs/methods/references.md from docs/methods/references.json (`pnpm gen:references`), in APA 7 style (scripts/lib/references.ts). `pnpm check:methods` fails when the committed page isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { isReferencesFile, referencesFileErrors } from '../packages/api/src/method-files.ts';
import { referencesPage } from './lib/references.ts';
import { readText } from './lib/workspace.ts';

const directory = path.resolve(import.meta.dirname, '..', 'docs', 'methods');
const list: unknown = JSON.parse(readText(path.join(directory, 'references.json')));
const errors = referencesFileErrors(list);
if (errors.length === 0 && isReferencesFile(list)) {
	writeFileSync(path.join(directory, 'references.md'), referencesPage(list));
} else {
	for (const error of errors) {
		console.error(`docs/methods/references.json: ${error}`);
	}
	process.exitCode = 1;
}
