// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a machine-readable file in docs/methods/ breaks its rules (scripts/lib/methods.ts). Only the ballot types have one yet.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { ballotTypesViolations } from './lib/methods.ts';

const root = path.resolve(import.meta.dirname, '..');
const directory = 'docs/methods/ballot-types';
const violations = readdirSync(path.join(root, directory))
	.filter((name) => name.endsWith('.json'))
	.flatMap((name) => {
		const file = `${directory}/${name}`;
		const page = path.join(root, directory, `${path.basename(name, '.json')}.md`);
		return ballotTypesViolations(
			file,
			readFileSync(path.join(root, file), 'utf8'),
			existsSync(page) ? readFileSync(page, 'utf8') : undefined,
		);
	});
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
