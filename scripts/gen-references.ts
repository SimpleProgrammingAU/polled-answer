// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes docs/methods/references.md from docs/methods/references.json (`pnpm gen:references`), in APA 7 style (scripts/lib/references.ts). `pnpm check:methods` fails when the committed page isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { readReferencesFile } from '../packages/api/src/method-files.ts';
import { referencesFile, referencesPageFile } from './lib/methods.ts';
import { referencesPage } from './lib/references.ts';
import { readText } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const { contents, problems } = readReferencesFile(
	referencesFile,
	readText(path.join(root, referencesFile)),
);
if (problems === undefined) {
	writeFileSync(path.join(root, referencesPageFile), referencesPage(contents));
} else {
	for (const problem of problems) {
		console.error(problem);
	}
	process.exitCode = 1;
}
