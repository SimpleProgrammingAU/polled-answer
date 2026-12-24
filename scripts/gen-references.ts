// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes docs/methods/references.md from docs/methods/references.json (`pnpm gen:references`), in APA 7 style (scripts/lib/references.ts). `pnpm check:methods` fails when the committed page isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { readReferencesFile } from '../packages/api/src/method-files.ts';
import { referencesPage } from './lib/references.ts';
import { readText } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const file = 'docs/methods/references.json';
const { contents, problems } = readReferencesFile(file, readText(path.join(root, file)));
if (problems === undefined) {
	writeFileSync(path.join(root, 'docs', 'methods', 'references.md'), referencesPage(contents));
} else {
	for (const problem of problems) {
		console.error(problem);
	}
	process.exitCode = 1;
}
