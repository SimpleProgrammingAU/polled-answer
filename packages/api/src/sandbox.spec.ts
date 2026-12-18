// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the sandbox's routes share: the rules they take, checked against the method specs. Each route's own spec tests it through the API.

import path from 'node:path';

import { countedSpecVersions } from '@polledanswer/engine';
import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { BooleanValue, CountValue, LabelsValue, RangeValue, SizeValue } from './method-files.ts';
import { Rules } from './sandbox.ts';

/** A JSON file in docs/methods/, by its path there. */
function methodFile(...segments: string[]): unknown {
	const methods = path.resolve(import.meta.dirname, '../../../docs/methods');
	return JSON.parse(readText(path.join(methods, ...segments)));
}

/** A parameter, as a method spec's files define one. */
interface DefinedParameter {
	readonly id: string;
	readonly kind: string;
}

// The parameters each spec version the engine counts takes, each with its kind, from its method spec's files: its ballot type's that it doesn't fix, and those it adds (docs/methods/README.md, "A spec version").
function parametersTaken(): ReadonlyMap<string, string> {
	const ballotTypes = methodFile('ballot-types', '1.json') as {
		readonly parameters: readonly DefinedParameter[];
		readonly ballotTypes: readonly {
			readonly id: string;
			readonly parameters: readonly string[];
		}[];
	};
	const kinds = new Map(ballotTypes.parameters.map(({ id, kind }) => [id, kind]));
	const taken = new Map<string, string>();
	for (const { method, specVersion } of countedSpecVersions) {
		const entry = methodFile('specs', method, 'method.json') as { readonly ballotType: string };
		const version = methodFile('specs', method, `${String(specVersion)}.json`) as {
			readonly parameters: readonly DefinedParameter[];
			readonly fixedParameters?: Readonly<Record<string, unknown>>;
		};
		const ballotType = ballotTypes.ballotTypes.find(({ id }) => id === entry.ballotType);
		const fixed = new Set(Object.keys(version.fixedParameters ?? {}));
		if (ballotType !== undefined) {
			for (const id of ballotType.parameters) {
				if (!fixed.has(id)) {
					taken.set(id, kinds.get(id) ?? 'none');
				}
			}
		}
		for (const { id, kind } of version.parameters) {
			taken.set(id, kind);
		}
	}
	return taken;
}

// Each kind's schema, from the parameter format.
const kindSchemas: Readonly<Record<string, object>> = {
	boolean: BooleanValue,
	count: CountValue,
	range: RangeValue,
	labels: LabelsValue,
	size: SizeValue,
};

// A schema without its description, since a parameter has its own in place of its kind's.
function undescribed(schema: object): unknown {
	const { description: _, ...rest } = schema as { readonly description?: unknown };
	return rest;
}

describe('Rules', () => {
	it('takes the parameters of each spec version the engine counts, each in its kind, and no others', () => {
		const properties: Readonly<Record<string, object>> = Rules.properties.parameters.properties;
		const taken = parametersTaken();
		expect(new Set(Object.keys(properties))).toStrictEqual(new Set(taken.keys()));
		for (const [id, kind] of taken) {
			expect(undescribed(properties[id] ?? {}), id).toStrictEqual(
				undescribed(kindSchemas[kind] ?? {}),
			);
		}
	});
});
