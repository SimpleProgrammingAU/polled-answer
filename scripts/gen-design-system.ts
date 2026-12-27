// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes the design system's tokens.css from its tokens.json, then the files of its copy on claude.ai to dist/design-system/ (scripts/lib/design-system.ts). Nothing is written when tokens.json isn't whole, and the copy isn't when anything else breaks a rule. `pnpm check:design-system` fails when the committed tokens.css isn't what this writes.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import {
	artifactFiles,
	designSystemDirectory,
	designSystemViolations,
	readTokens,
	tokensStylesheet,
	tokenViolations,
} from './lib/design-system.ts';

const root = path.resolve(import.meta.dirname, '..');
const tokens = readTokens(root);
if (tokenViolations(tokens).length === 0) {
	const css = await tokensStylesheet(tokens);
	writeFileSync(path.join(root, designSystemDirectory, 'tokens.css'), css);
}
const violations = await designSystemViolations(root);
if (violations.length === 0) {
	const copy = path.join(root, 'dist', 'design-system');
	rmSync(copy, { recursive: true, force: true });
	for (const [name, contents] of artifactFiles(root)) {
		const file = path.join(copy, name);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, contents);
	}
} else {
	for (const violation of violations) {
		console.error(violation);
	}
	process.exitCode = 1;
}
