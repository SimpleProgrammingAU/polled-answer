// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when a package's changelog doesn't cover its version (CONTRIBUTING.md, "Changelogs").

import path from 'node:path';

import { changelogViolations } from './lib/changelogs.ts';
import { packageChangelog, packageVersion, workspacePackages } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const violations = workspacePackages(root).flatMap((name) => {
	const directory = `packages/${name}`;
	return changelogViolations(
		directory,
		packageVersion(path.join(root, directory)),
		packageChangelog(path.join(root, directory)),
	);
});
for (const violation of violations) {
	console.error(violation);
}
if (violations.length > 0) {
	process.exitCode = 1;
}
