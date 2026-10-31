// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks each @example in the documented files (CONTRIBUTING.md, "Examples"): it type-checks against its module's exports, and unless it's no-run, it runs and each result comment matches. Its own Vitest project runs it, with the plugin that serves each example's run module, so the code the examples run doesn't count toward the tooling's coverage.

import path from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import {
	documentedExamples,
	exampleProblems,
	resultMatchers,
	typeErrors,
} from './scripts/lib/examples.ts';

expect.extend(resultMatchers);

const root = import.meta.dirname;
const groups = Map.groupBy(documentedExamples(root), ({ tsconfig }) => tsconfig)
	.entries()
	.map(([tsconfig, examples]) => {
		return {
			tsconfig,
			name: path.relative(root, tsconfig),
			examples: examples.map((example, index) => ({ ...example, index })),
		};
	})
	.toArray();

describe.each(groups)('examples checked by $name', ({ tsconfig, examples }) => {
	let errors: string[][] = [];
	beforeAll(() => {
		errors = typeErrors(
			tsconfig,
			examples.map(({ module }) => module),
		);
	});

	it.each(examples)('$name', async ({ example, index, file, number }) => {
		expect({ problems: exampleProblems(example), errors: errors[index] }).toStrictEqual({
			problems: [],
			errors: [],
		});
		if (example.isRunnable) {
			await import(/* @vite-ignore */ `${file}?example=${String(number)}`);
		}
	});
});
