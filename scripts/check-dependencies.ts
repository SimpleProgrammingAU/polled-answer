// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when the schemas package, the engine or the verifier breaks its dependency rules (scripts/lib/dependencies.ts).

import path from 'node:path';

import { dependencyViolations, type Manifest } from './lib/dependencies.ts';
import { readText } from './lib/workspace.ts';

function manifest(name: string): Manifest {
	const file = path.resolve(import.meta.dirname, '..', 'packages', name, 'package.json');
	return JSON.parse(readText(file)) as Manifest;
}

const violations = dependencyViolations({
	schemas: manifest('schemas'),
	engine: manifest('engine'),
	verifier: manifest('verifier'),
});
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
