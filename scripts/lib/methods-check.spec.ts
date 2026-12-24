// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { checkMethods } from './methods-check.ts';
import { baseFrom, filesFrom, linkedPages, treeWith, type FileTexts } from './methods-tree.ts';

// What the check gives for the valid tree with these files changed.
function checked(files: FileTexts) {
	return checkMethods(filesFrom(treeWith(files), linkedPages));
}

const scenarioFile = 'docs/methods/scenarios/one-option.json';
const scenario = {
	name: 'One option',
	shows: 'It wins.',
	explanation: 'It always wins.',
	sources: [{ reference: 'black-1958' }],
	ballotSets: [
		{
			id: 'ranked',
			description: 'One ballot.',
			options: ['Museum'],
			lotOrder: ['Museum'],
			ballots: [{ count: 1, ballot: 'Museum' }],
			counts: [
				{
					rules: { method: 'plurality', specVersion: 1, parameters: {} },
					elected: ['Museum'],
				},
			],
		},
	],
};

// Plurality's spec version 1, which the scenario counts under, and the scenario.
const withScenario = {
	'docs/methods/specs/plurality/1.json': JSON.stringify({
		ballotTypesVersion: 1,
		tieBreaksVersion: 1,
		parameters: [],
		tieBreakPoints: [],
	}),
	'docs/methods/specs/plurality/1.md':
		'# Plurality, spec version 1\n\n## Counting\n\nIt fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion).\n\n## Tie-break points\n',
	'docs/methods/specs/plurality/method.json': JSON.stringify({
		name: 'Plurality',
		family: 'plurality',
		ballotType: 'single-choice',
		elects: 'one',
		criteria: [
			{
				criterion: 'condorcet-winner-criterion',
				passes: false,
				sources: [{ reference: 'felsenthal-2012' }],
			},
		],
	}),
	'docs/methods/tie-breaks/1.md': '# Tie-break framework, version 1\n\n## About tie-breaks',
	[scenarioFile]: JSON.stringify(scenario),
};

describe('checkMethods', () => {
	it('makes both files when nothing breaks the rules', () => {
		const { made, violations } = checked(withScenario);
		expect(violations).toBeUndefined();
		expect(made?.catalogue.map(({ id, specVersions }) => [id, specVersions.length])).toEqual([
			['au-stv-senate', 0],
			['plurality', 1],
		]);
		expect(made?.scenarios.map(({ id }) => id)).toEqual(['one-option']);
	});

	it.each([
		[
			'the methods, whose catalogue could still be made',
			{ 'docs/methods/families/notes.txt': 'Notes.' },
			[/^docs\/methods\/families\/notes\.txt isn't /v],
		],
		[
			'the methods, with a file that nothing can be made from',
			{ 'docs/methods/families/stv.json': '{}' },
			[/^docs\/methods\/families\/stv\.json: file\/name is missing\.$/v],
		],
		[
			'the scenarios, though the catalogue has nothing wrong with it',
			{ [scenarioFile]: JSON.stringify({ ...scenario, shows: undefined }) },
			[/^docs\/methods\/scenarios\/one-option\.json: file\/shows is missing\.$/v],
		],
		[
			'both',
			{ 'docs/methods/families/stv.json': '{}', [scenarioFile]: '{' },
			[/families\/stv\.json: file\/name is missing/v, /one-option\.json isn't valid JSON/v],
		],
	])('makes nothing when a check finds something in %s', (_, files, messages) => {
		const { made, violations } = checked({ ...withScenario, ...files });
		expect(made).toBeUndefined();
		expect(violations).toHaveLength(messages.length);
		for (const [index, message] of messages.entries()) {
			expect(violations?.[index]).toMatch(message);
		}
	});

	it('makes nothing when something merged has changed, though it breaks no rule of today’s', () => {
		const files = treeWith(withScenario);
		const file = 'docs/methods/tie-breaks/1.md';
		const base = baseFrom({ ...files, [file]: `${String(files[file])}\n\nTies happen.` });
		const { made, violations } = checkMethods(filesFrom(files, linkedPages, base));
		expect(made).toBeUndefined();
		expect(violations).toEqual([
			`${file}'s normative section "About tie-breaks" has changed since it was merged. A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").`,
		]);
	});
});
