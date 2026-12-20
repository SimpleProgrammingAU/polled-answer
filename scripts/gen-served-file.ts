// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes one of the files that the API serves from docs/methods/, once nothing there breaks its rules: `catalogue` for the method catalogue (scripts/lib/catalogue.ts), or `scenarios` for the scenarios (scripts/lib/scenarios.ts). The `gen:catalogue` and `gen:scenarios` scripts format it afterwards, and `pnpm check:methods` fails when the committed file isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { servedCatalogue } from './lib/catalogue.ts';
import { methodsFilesIn } from './lib/methods-reader.ts';
import { methodsViolations } from './lib/methods.ts';
import { scenariosViolations, servedScenarios } from './lib/scenarios.ts';

const name = process.argv[2];
const servedFiles = new Map([
	['catalogue', servedCatalogue],
	['scenarios', servedScenarios],
]);
const served = servedFiles.get(String(name));
if (served === undefined) {
	throw new RangeError(`Name the file to write, catalogue or scenarios, not ${String(name)}.`);
}

const root = path.resolve(import.meta.dirname, '..');
const files = methodsFilesIn(root);
const violations = [...methodsViolations(files), ...scenariosViolations(files)];
if (violations.length === 0) {
	const json = JSON.stringify(served.make(files), undefined, served.indent);
	writeFileSync(path.join(root, served.path), `${json}\n`);
} else {
	for (const violation of violations) {
		console.error(violation);
	}
	process.exitCode = 1;
}
