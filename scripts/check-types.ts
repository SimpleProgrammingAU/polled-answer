// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Type-checks the directory it runs in, a package or the repository's tooling from its root, with each of its tsconfigs (`tsconfigsIn` in scripts/lib/workspace.ts). Each package's `check` script runs it, and so does the root's `check:types`. It checks with every tsconfig even after one fails, so one run shows every error.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { tsconfigsIn } from './lib/workspace.ts';

// TypeScript 7's `tsc`, as the `bin` of the checked directory's `typescript-7` names it, run with this
// Node. The `tsc` pnpm puts on the PATH is a `tsc.cmd` shim on Windows, which `spawnSync` can't start
// without a shell.
const requireHere = createRequire(path.join(process.cwd(), 'package.json'));
const manifest = requireHere.resolve('typescript-7/package.json');
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as {
	readonly bin?: { readonly tsc?: unknown };
};
if (typeof bin?.tsc !== 'string') {
	throw new TypeError(
		`${manifest} has no \`bin.tsc\`, so there's no TypeScript 7 \`tsc\` to run.`,
	);
}
const tsc = path.join(path.dirname(manifest), bin.tsc);

for (const tsconfig of tsconfigsIn(process.cwd())) {
	const { status, error } = spawnSync(process.execPath, [tsc, '-p', tsconfig], {
		stdio: 'inherit',
	});
	if (error !== undefined) {
		throw error;
	}
	if (status !== 0) {
		process.exitCode = 1;
	}
}
