// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Fails when some of the website's words are still to be written, and lists them (docs/agents/website-words.md). It isn't part of `pnpm check`, since the writing never holds up a change to the code. Whoever deploys the website runs it first.

import path from 'node:path';

import type { StoredScenario } from '../packages/api/src/scenario.ts';
import { servedScenarios } from './lib/scenarios.ts';
import { unwrittenWords, wordsFile } from './lib/words.ts';
import { readText } from './lib/workspace.ts';

const root = path.resolve(import.meta.dirname, '..');
const scenarios = JSON.parse(readText(path.join(root, servedScenarios.path))) as StoredScenario[];
const unwritten = unwrittenWords(readText(path.join(root, wordsFile)), scenarios);
for (const each of unwritten) {
	console.error(each);
}
if (unwritten.length > 0) {
	process.exitCode = 1;
}
