// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Rules } from './rules.ts';
import { specVersionOf, specVersions } from './spec-versions.ts';

const specs = path.resolve(import.meta.dirname, '../../../docs/methods/specs');

// A file of a method spec (docs/methods/README.md, "What each file holds"), as JSON.
function specFile(method: string, file: string): unknown {
	return JSON.parse(readFileSync(path.join(specs, method, file), 'utf8'));
}

describe('specVersions', () => {
	it.each(Object.entries(specVersions))(
		'gives %s the ballot type, and the fixed and added parameters, its method spec does',
		(key, { ballotType, fixedParameters, addedParameters }) => {
			const [method = '', number = ''] = key.split('/', 2);
			const entry = specFile(method, 'method.json') as { readonly ballotType: string };
			const version = specFile(method, `${number}.json`) as {
				readonly fixedParameters?: Readonly<Record<string, unknown>>;
				readonly parameters: readonly { readonly id: string }[];
			};
			expect(ballotType).toBe(entry.ballotType);
			expect(fixedParameters).toStrictEqual(version.fixedParameters ?? {});
			expect(addedParameters).toStrictEqual(version.parameters.map(({ id }) => id));
		},
	);
});

describe('specVersionOf', () => {
	it('finds the spec version that the rules name', () => {
		const rules: Rules = { method: 'plurality', specVersion: 1, parameters: {} };
		expect(specVersionOf(rules)).toBe(specVersions['plurality/1']);
	});

	it.each([
		['__proto__', 1],
		['toString', 1],
		['constructor', 1],
		['plurality', '1'],
		['plurality', 2],
	])('finds none for %s, spec version %j', (method, specVersion) => {
		const rules = { method, specVersion, parameters: {} } as unknown as Rules;
		expect(() => specVersionOf(rules)).toThrow(RangeError);
	});
});
