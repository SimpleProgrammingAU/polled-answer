// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Type-checks the directory it runs in, a package or the repository's tooling from its root, with each of its tsconfigs (`tsconfigsIn` in scripts/lib/workspace.ts). Each package's `check` script runs it, and so does the root's `check:types`. It checks with every tsconfig even after one fails, so one run shows every error.

import { spawnSync } from 'node:child_process';

import { tsconfigsIn } from './lib/workspace.ts';

for (const tsconfig of tsconfigsIn(process.cwd())) {
	// pnpm puts the package's own `tsc` on the PATH, which is TypeScript 7's.
	const { status, error } = spawnSync('tsc', ['-p', tsconfig], { stdio: 'inherit' });
	if (error !== undefined) {
		throw error;
	}
	if (status !== 0) {
		process.exitCode = 1;
	}
}
