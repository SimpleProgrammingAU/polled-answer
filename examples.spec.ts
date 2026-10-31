// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks each @example in the documented files: it type-checks against its module's exports (CONTRIBUTING.md, "Examples"). Its own Vitest project runs it, so the code the examples run doesn't count toward the tooling's coverage.

import path from 'node:path';

import { beforeAll, describe, expect, it } from 'vitest';

import { documentedExamples, exampleProblems, typeErrors } from './scripts/lib/examples.ts';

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

	it.each(examples)('$name', ({ example, index }) => {
		expect({ problems: exampleProblems(example), errors: errors[index] }).toStrictEqual({
			problems: [],
			errors: [],
		});
	});
});
