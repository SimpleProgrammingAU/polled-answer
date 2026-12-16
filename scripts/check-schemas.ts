// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a schema version that a package release has published changes or goes (docs/versioning.md, "Schema versions").

import path from 'node:path';

import { publishedSchemaViolations } from './lib/schemas.ts';

const violations = publishedSchemaViolations(path.resolve(import.meta.dirname, '..'));
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
