// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the sandbox's routes share: the rules they take, checked against the method catalogue. Each route's own spec tests it through the API.

import { countedSpecVersions } from '@polledanswer/engine';
import { describe, expect, it } from 'vitest';

import catalogue from '../catalogue.json' with { type: 'json' };
import { votingMethodsCounted, type CatalogueMethod } from './catalogue.ts';
import { parameterValues, type ParameterKind } from './parameter-format.ts';
import { Rules } from './sandbox.ts';

// Each spec version the engine counts, with the parameters a poll sets under it, as the method catalogue lists them.
const counted = votingMethodsCounted(
	catalogue as readonly CatalogueMethod[],
	countedSpecVersions,
).flatMap(({ id, specVersions }) => {
	return specVersions
		.filter((version) => version.counted)
		.map(({ specVersion, parameters }) => ({ method: id, specVersion, parameters }));
});

// A schema without its description, since a parameter has its own in place of its kind's.
function undescribed(schema: object): unknown {
	const { description: _, ...rest } = schema as { readonly description?: unknown };
	return rest;
}

describe('Rules', () => {
	const properties: Readonly<Record<string, object>> = Rules.properties.parameters.properties;

	it('is checked against every spec version the engine counts', () => {
		expect(
			new Set(counted.map(({ method, specVersion }) => ({ method, specVersion }))),
		).toStrictEqual(
			new Set(
				countedSpecVersions.map(({ method, specVersion }) => ({ method, specVersion })),
			),
		);
	});

	it.each(counted)(
		'takes each parameter of $method $specVersion, in its kind',
		({ parameters }) => {
			const taken = parameters.map(({ id }) => [id, undescribed(properties[id] ?? {})]);
			const expected = parameters.map(({ id, kind }) => {
				const schema = parameterValues[kind as ParameterKind];
				return [id, undescribed(schema)];
			});
			expect(taken).toStrictEqual(expected);
		},
	);

	it('takes no parameter that none of them has', () => {
		const listed = counted.flatMap(({ parameters }) => parameters.map(({ id }) => id));
		expect(new Set(Object.keys(properties))).toStrictEqual(new Set(listed));
	});
});
