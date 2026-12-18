// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { InvalidInputError } from './invalid-input.ts';
import type { Rules } from './rules.ts';
import { countedSpecVersions, specVersionOf, specVersions } from './spec-versions.ts';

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

describe('countedSpecVersions', () => {
	it('names each spec version in the table that a count looks up, once, in its order', () => {
		const named = countedSpecVersions.map(
			({ method, specVersion }) => `${method}/${String(specVersion)}`,
		);
		expect(named).toStrictEqual(Object.keys(specVersions));
	});

	it.each(countedSpecVersions)(
		"names $method's spec version $specVersion as a count finds it, by a number",
		({ method, specVersion }) => {
			const rules = { method, specVersion, parameters: {} } as Rules;
			const entries = new Map(Object.entries(specVersions));
			expect(specVersionOf(rules)).toBe(entries.get(`${method}/${String(specVersion)}`));
		},
	);

	it.each(countedSpecVersions)(
		"gives $method's spec version $specVersion the ballot type its catalogue entry does",
		({ method, ballotType }) => {
			const entry = specFile(method, 'method.json') as { readonly ballotType: string };
			expect(ballotType).toBe(entry.ballotType);
		},
	);

	it("can't be changed by whoever imports it", () => {
		expect(Object.isFrozen(countedSpecVersions)).toBe(true);
		expect(countedSpecVersions.every((counted) => Object.isFrozen(counted))).toBe(true);
	});
});

describe('specVersionOf', () => {
	it('finds the spec version that the rules name', () => {
		const rules: Rules = { method: 'plurality', specVersion: 1, parameters: {} };
		expect(specVersionOf(rules)).toBe(specVersions['plurality/1']);
	});

	it.each([
		['a voting method named __proto__', '__proto__', 1, 'method'],
		['a voting method named toString', 'toString', 1, 'method'],
		['a voting method named constructor', 'constructor', 1, 'method'],
		['a spec version given as a string', 'plurality', '1', 'specVersion'],
		['a spec version the engine does not count', 'plurality', 2, 'specVersion'],
		['a voting method given as a symbol', Symbol('plurality'), 1, 'method'],
		['a voting method given as a symbol, with no spec version', Symbol('x'), 1n, 'method'],
		['a voting method it does not count, with no spec version', 'nope', undefined, 'method'],
		[
			'a voting method it does not count, with a spec version as a string',
			'nope',
			'1',
			'method',
		],
		['a spec version given as a bigint', 'plurality', 1n, 'specVersion'],
		['no spec version', 'plurality', undefined, 'specVersion'],
	])('finds none for %s, which is refused at it', (_, method, specVersion, at) => {
		const rules = { method, specVersion, parameters: {} } as unknown as Rules;
		expect(() => specVersionOf(rules)).toThrow(InvalidInputError);
		expect(() => specVersionOf(rules)).toThrow(
			expect.objectContaining({ path: `/rules/${at}` }),
		);
	});
});
