// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when an `@since` doesn't say which package release added what it documents (CONTRIBUTING.md, "Versions").

import path from 'node:path';

import { sinceViolations } from './lib/since.ts';
import { packagesWithSources } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const violations = packagesWithSources(root).flatMap((directory) =>
	sinceViolations(root, directory),
);
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
