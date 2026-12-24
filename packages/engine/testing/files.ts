// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Small files for the tests that read one.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { onTestFinished } from 'vitest';

/**
Writes a file in a temporary folder of its own, removed when the running test finishes.
@param name - The file's name.
@param contents - What it holds.
@returns Its path.
*/
export function temporaryFile(name: string, contents: string | Uint8Array): string {
	const folder = mkdtempSync(path.join(tmpdir(), 'polled-answer-engine-'));
	onTestFinished(() => {
		rmSync(folder, { recursive: true, force: true });
	});
	const file = path.join(folder, name);
	writeFileSync(file, contents);
	return file;
}
