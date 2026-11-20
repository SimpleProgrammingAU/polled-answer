// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { ballotTypesFileErrors, type Parameter } from './method-files.ts';

const marked: Parameter = { id: 'marked', name: 'Options marked', kind: 'count' };

// A ballot type with these parameters, which may break the schema, as a test needs.
function ballotType(id: string, ...parameters: object[]) {
	return { id, name: 'A name', parameters };
}

describe('ballotTypesFileErrors', () => {
	it.each([
		['one ballot type without parameters', [ballotType('single-choice')]],
		[
			'every kind of parameter',
			[
				ballotType(
					'ranked',
					marked,
					{ id: 'equalRankings', name: 'Equal rankings', kind: 'boolean' },
					{ id: 'scale', name: 'Scale', kind: 'range' },
					{ id: 'grades', name: 'Grades', kind: 'labels' },
				),
			],
		],
		[
			'two ballot types that take the same parameter',
			[ballotType('multi-choice', marked), ballotType('scored', marked)],
		],
		['an identifier with digits', [ballotType('ranked-2')]],
		['a one-letter name', [{ id: 'ranked', name: 'R', parameters: [] }]],
	])('accepts %s', (_, ballotTypes) => {
		expect(ballotTypesFileErrors({ ballotTypes })).toEqual([]);
	});

	it.each([
		['nothing', null, 'file must be object'],
		['no list', {}, "file must have required property 'ballotTypes'"],
		['an empty list', { ballotTypes: [] }, 'file/ballotTypes must NOT have fewer than 1 items'],
		[
			'a field the file doesn’t have',
			{ ballotTypes: [ballotType('ranked')], version: 1 },
			'file must NOT have additional properties',
		],
		[
			'a field a ballot type doesn’t have',
			{ ballotTypes: [{ ...ballotType('ranked'), aliases: ['preferential'] }] },
			'file/ballotTypes/0 must NOT have additional properties',
		],
		[
			'a field a parameter doesn’t have',
			{ ballotTypes: [ballotType('ranked', { ...marked, description: 'How many.' })] },
			'file/ballotTypes/0/parameters/0 must NOT have additional properties',
		],
		[
			'a ballot type without parameters',
			{ ballotTypes: [{ id: 'ranked', name: 'Ranked' }] },
			"file/ballotTypes/0 must have required property 'parameters'",
		],
		[
			'a kind the format doesn’t have',
			{ ballotTypes: [ballotType('scored', { ...marked, kind: 'number' })] },
			'file/ballotTypes/0/parameters/0/kind must be equal to one of the allowed values',
		],
	])('rejects %s', (_, file, error) => {
		expect(ballotTypesFileErrors(file)).toEqual([error]);
	});

	it.each([
		'Ranked',
		'multi_choice',
		'multiChoice',
		'-ranked',
		'ranked-',
		'multi--choice',
		'2-round',
		'',
	])('rejects the ballot type identifier "%s"', (id) => {
		expect(ballotTypesFileErrors({ ballotTypes: [ballotType(id)] })).toEqual([
			'file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"',
		]);
	});

	it.each(['Marked', 'equal-rankings', 'equal_rankings', '2marked', ''])(
		'rejects the parameter identifier "%s"',
		(id) => {
			expect(
				ballotTypesFileErrors({ ballotTypes: [ballotType('ranked', { ...marked, id })] }),
			).toEqual([
				'file/ballotTypes/0/parameters/0/id must match pattern "^[a-z][a-zA-Z0-9]*$"',
			]);
		},
	);

	it.each(['', ' ', ' Ranked', 'Ranked '])('rejects the name "%s"', (name) => {
		expect(
			ballotTypesFileErrors({ ballotTypes: [{ id: 'ranked', name, parameters: [] }] }),
		).toEqual([String.raw`file/ballotTypes/0/name must match pattern "^\S(?:.*\S)?$"`]);
	});

	it('reports every problem at once', () => {
		expect(
			ballotTypesFileErrors({
				ballotTypes: [
					{ id: 'Ranked', name: ' ', parameters: [{ ...marked, kind: 'number' }] },
				],
			}),
		).toHaveLength(3);
	});

	it('rejects a repeated ballot type identifier, after its first appearance', () => {
		expect(
			ballotTypesFileErrors({
				ballotTypes: [ballotType('ranked'), ballotType('scored'), ballotType('ranked')],
			}),
		).toEqual(['file/ballotTypes/2/id repeats "ranked", from file/ballotTypes/0.']);
	});

	it.each([
		['name', { ...marked, name: 'Marked' }],
		['kind', { ...marked, kind: 'range' }],
	])('rejects a parameter whose %s differs in another ballot type', (_, other) => {
		expect(
			ballotTypesFileErrors({
				ballotTypes: [
					ballotType('multi-choice', marked),
					ballotType('ranked', marked),
					ballotType('scored', other),
				],
			}),
		).toEqual([
			'file/ballotTypes/2/parameters/0 differs from file/ballotTypes/0/parameters/0, which has the same id, "marked". A parameter has one name and kind wherever it appears.',
		]);
	});

	it('rejects a parameter identifier repeated within a ballot type', () => {
		expect(
			ballotTypesFileErrors({
				ballotTypes: [ballotType('single-choice'), ballotType('scored', marked, marked)],
			}),
		).toEqual([
			'file/ballotTypes/1/parameters/1/id repeats "marked", from file/ballotTypes/1/parameters/0.',
		]);
	});
});
