// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes packages/api/scenarios.json, the scenarios that the API serves, from docs/methods/scenarios/ (scripts/lib/scenarios.ts), once nothing in docs/methods/ breaks its rules. The `gen:scenarios` script formats it afterwards, and `pnpm check:methods` fails when the committed file isn't what this writes.

import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { methodsFilesIn } from './lib/methods-reader.ts';
import { methodsViolations } from './lib/methods.ts';
import { scenariosFile, scenariosViolations, storedScenarios } from './lib/scenarios.ts';

const root = path.resolve(import.meta.dirname, '..');
const files = methodsFilesIn(root);
const violations = [...methodsViolations(files), ...scenariosViolations(files)];
if (violations.length === 0) {
	// On one line, which Prettier breaks only where it's too long, so that each ballot keeps to a line of its own.
	const json = JSON.stringify(storedScenarios(files));
	writeFileSync(path.join(root, scenariosFile), `${json}\n`);
} else {
	for (const violation of violations) {
		console.error(violation);
	}
	process.exitCode = 1;
}
