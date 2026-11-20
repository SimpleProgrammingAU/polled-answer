// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a machine-readable file in docs/methods/ breaks its rules (scripts/lib/methods.ts). Only the ballot types have one yet.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { ballotTypesDirectoryViolations } from './lib/methods.ts';

const root = path.resolve(import.meta.dirname, '..');
const directory = 'docs/methods/ballot-types';

const violations = ballotTypesDirectoryViolations(
	directory,
	readdirSync(path.join(root, directory), { withFileTypes: true }),
	(name) => {
		const file = path.join(root, directory, name);
		return statSync(file, { throwIfNoEntry: false })?.isFile() === true
			? readFileSync(file, 'utf8')
			: undefined;
	},
);
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
