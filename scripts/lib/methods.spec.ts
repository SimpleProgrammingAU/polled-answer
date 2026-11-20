// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { ballotTypesViolations } from './methods.ts';

// The violations in version 1 of the ballot types, with these files.
function violations(jsonText: string | undefined, pageText: string | undefined): string[] {
	return ballotTypesViolations('docs/methods/ballot-types', '1', jsonText, pageText);
}

// The JSON for ballot types with these identifiers and names, without parameters.
function json(...ballotTypes: [id: string, name: string][]): string {
	return JSON.stringify({
		ballotTypes: ballotTypes.map(([id, name]) => ({ id, name, parameters: [] })),
	});
}

// A page with a title, then these lines.
function page(...lines: string[]): string {
	return ['# Ballot types, version 1', '', ...lines].join('\n');
}

describe('ballotTypesViolations', () => {
	it.each([
		['a heading for each ballot type', page('## Ranked', '', '## Scored')],
		[
			'headings in another order, among others',
			page('## About', '', '## Scored', '', '## Ranked'),
		],
		['a heading underlined with dashes', page('Ranked', '------', '', '## Scored')],
	])('accepts %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked'], ['scored', 'Scored']), text)).toEqual([]);
	});

	it('rejects a file that isn’t JSON', () => {
		expect(violations('{ "ballotTypes": [', page())).toEqual([
			expect.stringMatching(
				/^docs\/methods\/ballot-types\/1\.json isn't valid JSON: SyntaxError: /v,
			),
		]);
	});

	it('rejects a file that breaks the schema, naming each problem', () => {
		expect(violations(json(['Ranked', 'Ranked'], ['ranked', 'Ranked']), undefined)).toEqual([
			'docs/methods/ballot-types/1.json: file/ballotTypes/0/id must match pattern "^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$"',
		]);
	});

	it('rejects a repeated identifier', () => {
		expect(
			violations(json(['ranked', 'Ranked'], ['ranked', 'Ranked']), page('## Ranked')),
		).toEqual([
			'docs/methods/ballot-types/1.json: file/ballotTypes/1/id repeats "ranked", from file/ballotTypes/0.',
		]);
	});

	it('rejects a missing JSON file', () => {
		expect(violations(undefined, page('## Ranked'))).toEqual([
			'docs/methods/ballot-types/1.json is missing. Each version of the ballot types lists its ballot types there, beside its page.',
		]);
	});

	it('rejects a missing page', () => {
		expect(violations(json(['ranked', 'Ranked']), undefined)).toEqual([
			'docs/methods/ballot-types/1.md is missing. Each version of the ballot types has a page beside its JSON.',
		]);
	});

	it.each([
		['no heading', page('Ranked ballots are lists.')],
		['a heading in other words', page('## Ranked ballots')],
		['a heading in another case', page('## ranked')],
		['a heading at another level', page('### Ranked')],
		['a heading in a code span', page('## `Ranked`')],
		['a heading inside a code block', page('```md', '## Ranked', '```')],
	])('rejects %s', (_, text) => {
		expect(violations(json(['ranked', 'Ranked']), text)).toEqual([
			'docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.',
		]);
	});

	it('names each ballot type without a heading', () => {
		expect(
			violations(
				json(['ranked', 'Ranked'], ['scored', 'Scored'], ['graded', 'Graded']),
				page('## Scored'),
			),
		).toHaveLength(2);
	});
});
