// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a machine-readable file in docs/methods/ breaks its rules (scripts/lib/methods.ts). Only the ballot types have one yet.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { ballotTypesViolations } from './lib/methods.ts';

const root = path.resolve(import.meta.dirname, '..');
const directory = 'docs/methods/ballot-types';

// The text of a file in the directory, or nothing when it doesn't exist.
function read(name: string): string | undefined {
	const file = path.join(root, directory, name);
	return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
}

// Each version that has either of its files, `<n>.json` or `<n>.md`.
const versions = new Set(
	readdirSync(path.join(root, directory))
		.filter((name) => name.endsWith('.json') || name.endsWith('.md'))
		.map((name) => path.parse(name).name),
);
const violations = [...versions].flatMap((version) => {
	return ballotTypesViolations(
		directory,
		version,
		read(`${version}.json`),
		read(`${version}.md`),
	);
});
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
