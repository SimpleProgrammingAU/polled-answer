// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks each @example in the documented files (CONTRIBUTING.md, "Examples"): it type-checks against its module's exports, and unless it's no-run, it runs and each result comment matches. Its own Vitest project runs it, with the plugin that serves each example's run module, so the code the examples run doesn't count toward the tooling's coverage.

import { expect, it } from 'vitest';

import { checkExamples } from './scripts/lib/examples.ts';

const verdicts = await checkExamples(import.meta.dirname);

it.each(verdicts)('$name', async ({ problems, run }) => {
	expect(problems).toStrictEqual([]);
	await run?.();
});
