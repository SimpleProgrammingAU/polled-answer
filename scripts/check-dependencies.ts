// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when the engine or verifier breaks its dependency rules (scripts/lib/dependencies.ts).

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { dependencyViolations, type Manifest } from './lib/dependencies.ts';

async function manifest(name: string): Promise<Manifest> {
	const file = path.resolve(import.meta.dirname, '..', 'packages', name, 'package.json');
	return JSON.parse(await readFile(file, 'utf8')) as Manifest;
}

const violations = dependencyViolations(await manifest('engine'), await manifest('verifier'));
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
