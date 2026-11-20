// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { ballotTypesFileErrors, isBallotTypesFile, type Parameter } from './method-files.ts';

const marked: Parameter = { id: 'marked', name: 'Options marked', kind: 'count' };
const equalRankings: Parameter = { id: 'equalRankings', name: 'Equal rankings', kind: 'boolean' };

// A ballot type, named after its identifier, that takes these parameters.
function ballotType(id: string, ...parameters: string[]) {
	return { id, name: id, parameters };
}

describe('isBallotTypesFile', () => {
	it('accepts a file with the shape, and rejects one without it', () => {
		expect(isBallotTypesFile({ parameters: [], ballotTypes: [ballotType('ranked')] })).toBe(
			true,
		);
		expect(isBallotTypesFile({ parameters: [], ballotTypes: [] })).toBe(false);
	});
});

describe('ballotTypesFileErrors', () => {
	it.each([
		['one ballot type without parameters', [], [ballotType('single-choice')]],
		[
			'every kind of parameter',
			[
				marked,
				equalRankings,
				{ id: 'scale', name: 'Scale', kind: 'range' },
				{ id: 'grades', name: 'Grades', kind: 'labels' },
			],
			[ballotType('ranked', 'marked', 'equalRankings', 'scale', 'grades')],
		],
		[
			'two ballot types that take the same parameter',
			[marked],
			[ballotType('multi-choice', 'marked'), ballotType('scored', 'marked')],
		],
		['an identifier with digits', [], [ballotType('ranked-2')]],
		['a one-letter name', [], [{ id: 'ranked', name: 'R', parameters: [] }]],
	])('accepts %s', (_, parameters, ballotTypes) => {
		expect(ballotTypesFileErrors({ parameters, ballotTypes })).toEqual([]);
	});

	it.each([
		['nothing', null, ['file must be object']],
		['no lists', {}, ['file/parameters is missing.', 'file/ballotTypes is missing.']],
		[
			'no ballot types',
			{ parameters: [], ballotTypes: [] },
			['file/ballotTypes must NOT have fewer than 1 items'],
		],
		[
			'a field the file doesn’t have',
			{ parameters: [], ballotTypes: [ballotType('ranked')], version: 1 },
			["file/version isn't a field the schema allows."],
		],
		[
			'a field whose name a pointer escapes',
			{ parameters: [], ballotTypes: [ballotType('ranked')], 'a/b~c': 1 },
			["file/a~1b~0c isn't a field the schema allows."],
		],
		[
			'a field a ballot type doesn’t have',
			{
				parameters: [],
				ballotTypes: [{ ...ballotType('ranked'), aliases: ['preferential'] }],
			},
			["file/ballotTypes/0/aliases isn't a field the schema allows."],
		],
		[
			'a field a parameter doesn’t have',
			{
				parameters: [{ ...marked, description: 'How many.' }],
				ballotTypes: [ballotType('ranked', 'marked')],
			},
			["file/parameters/0/description isn't a field the schema allows."],
		],
		[
			'a ballot type without parameters',
			{ parameters: [], ballotTypes: [{ id: 'ranked', name: 'Ranked' }] },
			['file/ballotTypes/0/parameters is missing.'],
		],
		[
			'a kind the format doesn’t have',
			{
				parameters: [{ ...marked, kind: 'number' }],
				ballotTypes: [ballotType('scored', 'marked')],
			},
			['file/parameters/0/kind must be equal to one of the allowed values'],
		],
		[
			'a parameter defined in a ballot type, rather than named',
			{
				parameters: [marked],
				ballotTypes: [{ ...ballotType('ranked'), parameters: [marked] }],
			},
			['file/ballotTypes/0/parameters/0 must be string'],
		],
	])('rejects %s', (_, file, errors) => {
		expect(ballotTypesFileErrors(file)).toEqual(errors);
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
		expect(ballotTypesFileErrors({ parameters: [], ballotTypes: [ballotType(id)] })).toContain(
			'file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"',
		);
	});

	it.each(['Marked', 'equal-rankings', 'equal_rankings', '2marked', ''])(
		'rejects the parameter identifier "%s", where it’s defined and where it’s named',
		(id) => {
			expect(
				ballotTypesFileErrors({
					parameters: [{ ...marked, id }],
					ballotTypes: [ballotType('ranked', id)],
				}),
			).toEqual([
				'file/parameters/0/id must match pattern "^[a-z][a-zA-Z0-9]*$"',
				'file/ballotTypes/0/parameters/0 must match pattern "^[a-z][a-zA-Z0-9]*$"',
			]);
		},
	);

	it.each(['', ' ', ' Ranked', 'Ranked '])('rejects the name "%s"', (name) => {
		expect(
			ballotTypesFileErrors({
				parameters: [],
				ballotTypes: [{ id: 'ranked', name, parameters: [] }],
			}),
		).toEqual([String.raw`file/ballotTypes/0/name must match pattern "^\S(?:.*\S)?$"`]);
	});

	it('reports every problem with the shape at once', () => {
		expect(
			ballotTypesFileErrors({
				parameters: [{ ...marked, kind: 'number' }],
				ballotTypes: [{ id: 'Ranked', name: ' ', parameters: ['marked'] }],
			}),
		).toHaveLength(3);
	});

	it.each([
		[
			'ballot type identifier',
			{
				parameters: [],
				ballotTypes: [
					ballotType('ranked'),
					ballotType('scored'),
					{ ...ballotType('ranked'), name: 'Ranked again' },
				],
			},
			'file/ballotTypes/2/id repeats "ranked", from file/ballotTypes/0/id.',
		],
		[
			'ballot type name',
			{
				parameters: [],
				ballotTypes: [
					{ id: 'ranked', name: 'Ranked', parameters: [] },
					{ id: 'ranked-full', name: 'Ranked', parameters: [] },
				],
			},
			'file/ballotTypes/1/name repeats "Ranked", from file/ballotTypes/0/name.',
		],
		[
			'parameter identifier',
			{
				parameters: [marked, { ...marked, kind: 'range' }],
				ballotTypes: [ballotType('scored', 'marked')],
			},
			'file/parameters/1/id repeats "marked", from file/parameters/0/id.',
		],
		[
			'parameter in a ballot type',
			{ parameters: [marked], ballotTypes: [ballotType('scored', 'marked', 'marked')] },
			'file/ballotTypes/0/parameters/1 repeats "marked", from file/ballotTypes/0/parameters/0.',
		],
	])('rejects a repeated %s, after its first appearance', (_, file, error) => {
		expect(ballotTypesFileErrors(file)).toEqual([error]);
	});

	it('rejects a parameter that a ballot type takes but the file doesn’t define', () => {
		expect(
			ballotTypesFileErrors({
				parameters: [marked],
				ballotTypes: [
					ballotType('single-choice'),
					ballotType('ranked', 'marked', 'equalRankings'),
				],
			}),
		).toEqual([
			'file/ballotTypes/1/parameters/1 names "equalRankings", which file/parameters doesn\'t define.',
		]);
	});

	it('rejects a parameter that the file defines but no ballot type takes', () => {
		expect(
			ballotTypesFileErrors({
				parameters: [marked, equalRankings],
				ballotTypes: [ballotType('multi-choice', 'marked')],
			}),
		).toEqual(['file/parameters/1 defines "equalRankings", which no ballot type takes.']);
	});
});
