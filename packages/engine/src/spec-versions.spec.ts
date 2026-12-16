// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import type { Rules } from './rules.ts';
import { specVersionOf, specVersions } from './spec-versions.ts';

const specs = path.resolve(import.meta.dirname, '../../../docs/methods/specs');

// A file of a method spec (docs/methods/README.md, "What each file holds"), as JSON.
function specFile(method: string, file: string): unknown {
	return JSON.parse(readText(path.join(specs, method, file)));
}

describe('specVersions', () => {
	it.each(Object.entries(specVersions))(
		'gives %s the ballot type, and the fixed and added parameters, its method spec does',
		(key, { ballotType, fixedParameters, addedParameters }) => {
			const [method = '', number = ''] = key.split('/', 2);
			const entry = specFile(method, 'method.json') as { readonly ballotType: string };
			const version = specFile(method, `${number}.json`) as {
				readonly fixedParameters?: Readonly<Record<string, unknown>>;
				readonly parameters: readonly { readonly id: string; readonly kind: string }[];
			};
			expect(ballotType).toBe(entry.ballotType);
			expect(fixedParameters).toStrictEqual(version.fixedParameters ?? {});
			expect(addedParameters).toStrictEqual(
				version.parameters.map(({ id, kind }) => ({ id, kind })),
			);
		},
	);
});

describe('specVersionOf', () => {
	it('finds the spec version that the rules name', () => {
		const rules: Rules = { method: 'plurality', specVersion: 1, parameters: {} };
		expect(specVersionOf(rules)).toBe(specVersions['plurality/1']);
	});

	it.each([
		['a voting method named __proto__', '__proto__', 1],
		['a voting method named toString', 'toString', 1],
		['a voting method named constructor', 'constructor', 1],
		['a spec version given as a string', 'plurality', '1'],
		['a spec version the engine does not count', 'plurality', 2],
		['a voting method given as a symbol', Symbol('plurality'), 1],
		['a spec version given as a bigint', 'plurality', 1n],
		['no spec version', 'plurality', undefined],
	])('finds none for %s', (_, method, specVersion) => {
		const rules = { method, specVersion, parameters: {} } as unknown as Rules;
		expect(() => specVersionOf(rules)).toThrow(RangeError);
	});
});
