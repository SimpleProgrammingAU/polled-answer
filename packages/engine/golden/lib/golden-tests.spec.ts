// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden tests' table against the docs, offline: each spec version the engine counts has a golden test for every golden dataset its page names, and none for one it doesn't, and every file a golden test reads is in its golden dataset's Files table in docs/methods/datasets.md.

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { goldenDatasetsNamedIn } from '../../../../scripts/lib/methods.ts';
import { specVersions } from '../../src/spec-versions.ts';
import { goldenFileOf } from './files.ts';
import { goldenTests, type SpecVersionKey } from './golden-tests.ts';

const root = path.resolve(import.meta.dirname, '..', '..', '..', '..');

function byCodeUnits(first: string, second: string): number {
	return Number(first > second) - Number(first < second);
}

describe('goldenTests', () => {
	it('counts each golden dataset under every spec version that names it and that the engine counts', () => {
		const named = new Map<string, SpecVersionKey[]>();
		for (const key of Object.keys(specVersions) as SpecVersionKey[]) {
			const pageFile = `docs/methods/specs/${key}.md`;
			const page = readFileSync(path.join(root, pageFile), 'utf8');
			for (const dataset of goldenDatasetsNamedIn(root, pageFile, page)) {
				named.set(dataset, [...(named.get(dataset) ?? []), key]);
			}
		}
		const counted = new Map<string, SpecVersionKey[]>();
		for (const { dataset, specVersions: keys } of Object.values(goldenTests)) {
			counted.set(dataset, keys.toSorted(byCodeUnits));
		}
		for (const [dataset, keys] of named) {
			named.set(dataset, keys.toSorted(byCodeUnits));
		}
		expect(counted).toStrictEqual(named);
	});

	it('names each golden test by its golden dataset', () => {
		for (const [key, { dataset }] of Object.entries(goldenTests)) {
			expect(dataset).toBe(key);
		}
	});

	it.each(
		Object.values(goldenTests).flatMap(({ dataset, files }) =>
			files.map((file) => [dataset, file]),
		),
	)("finds %s's file %s in docs/methods/datasets.md", (dataset, file) => {
		expect(goldenFileOf(dataset, file).name).toBe(file);
	});
});
