// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import {
	scenarioFile as file,
	filesFrom,
	ranked,
	scenario,
	scenarioTreeWith,
	type FileTexts,
} from './methods-tree.ts';
import { scenariosViolations, servedScenarios, storedScenarios } from './scenarios.ts';
import { servedFileViolations } from './served-files.ts';

const directory = 'docs/methods/scenarios';

const dataset = {
	goldenDataset: 'debian-2006',
	url: 'https://example.com/ballots',
	credit: 'Debian',
	licence: { name: 'A licence', url: 'https://example.com/licence' },
	changes: 'None.',
};

// The violations in a repository with these files.
function violations(changed: FileTexts): string[] {
	return scenariosViolations(filesFrom(scenarioTreeWith(changed)));
}

// The violations with this scenario alone.
const violationsOf = (value: unknown) => violations({ [file]: JSON.stringify(value) });

describe('scenariosViolations', () => {
	it.each([
		['no scenarios', {}],
		['a scenario', { [file]: JSON.stringify(scenario) }],
		['a golden dataset’s', { [file]: JSON.stringify({ ...scenario, dataset }) }],
	])('accepts %s', (_, files) => {
		expect(violations(files)).toEqual([]);
	});

	it.each([
		['Spoiler.json', 'Spoiler.json'],
		['spoiler_effect.json', 'spoiler_effect.json'],
		['spoiler-effect.md', 'spoiler-effect.md'],
		['spoiler', 'spoiler/effect.json'],
	])('reports %s, which isn’t a scenario', (name, added) => {
		expect(violations({ [`${directory}/${added}`]: '{}' })).toEqual([
			`${directory}/${name} isn't a scenario. ${directory} holds only each scenario's JSON, named for its identifier in lowercase kebab-case.`,
		]);
	});

	it('reports a scenario without its shape', () => {
		expect(violationsOf({ ...scenario, shows: undefined, ballots: [] })).toEqual([
			`${file}: file/shows is missing.`,
			`${file}: file/ballots isn't a field the schema allows.`,
		]);
		expect(violationsOf({ ...scenario, ballotSets: [ranked, ranked] })).toEqual([
			`${file}: file/ballotSets/1/id repeats "ranked", from file/ballotSets/0/id.`,
		]);
	});

	it('reports a reference and a golden dataset that don’t exist', () => {
		const sources = [{ reference: 'black-1958' }, { reference: 'doe-2020' }];
		expect(
			violationsOf({
				...scenario,
				sources,
				dataset: { ...dataset, goldenDataset: 'a-part' },
			}),
		).toEqual([
			`${file}: file/sources/1/reference names "doe-2020", which isn't in docs/methods/references.json.`,
			`${file}: file/dataset/goldenDataset names "a-part", which has no ## heading in docs/methods/datasets.md.`,
		]);
	});

	it('reports every reference and golden dataset when their files are missing', () => {
		const files = {
			[file]: JSON.stringify({ ...scenario, dataset }),
			'docs/methods/references.json': undefined,
			'docs/methods/datasets.md': undefined,
		};
		expect(violations(files)).toHaveLength(2);
	});

	// A scenario whose ballot set is counted under these spec versions.
	const countedUnder = (...named: [method: string, specVersion: number][]) => {
		const counts = named.map(([method, specVersion]) => {
			const rules = { method, specVersion, parameters: {} };
			return { rules, elected: ['Zoo'] };
		});
		return { ...scenario, ballotSets: [{ ...ranked, counts }] };
	};

	it('reports a spec version that doesn’t exist', () => {
		expect(violationsOf(countedUnder(['borda', 1], ['borda', 2], ['star', 1]))).toEqual([
			`${file}: file/ballotSets/0/counts/1/rules names spec version 2 of "borda", which isn't in docs/methods/specs.`,
			`${file}: file/ballotSets/0/counts/2/rules names spec version 1 of "star", which isn't in docs/methods/specs.`,
		]);
	});

	it('leaves a voting method with no catalogue entry to methodsViolations', () => {
		const files = {
			[file]: JSON.stringify(scenario),
			'docs/methods/specs/schulze/method.json': undefined,
		};
		expect(violations(files)).toEqual([]);
	});

	it('reports voting methods that count different ballot types', () => {
		expect(violationsOf(countedUnder(['borda', 1], ['plurality', 1]))).toEqual([
			`${file}: file/ballotSets/0/counts has voting methods that count different ballot types: ranked, single-choice. One ballot set's ballots have one ballot type.`,
		]);
	});
});

describe('the scenarios the API serves', () => {
	const book = {
		id: 'black-1958',
		type: 'book',
		authors: [{ family: 'Black', given: 'Duncan' }],
		year: 1958,
		title: 'The theory of committees and elections',
		publisher: 'Cambridge University Press',
	};
	const sources = [{ reference: 'black-1958', at: 'p. 57' }];
	const files = {
		'docs/methods/references.json': JSON.stringify({ references: [book] }),
		[file]: JSON.stringify({ ...scenario, sources }),
		[`${directory}/centre-squeeze.json`]: JSON.stringify({ ...scenario, dataset }),
	};
	const citation =
		'Black, D. (1958). The theory of committees and elections. Cambridge University Press.';

	it('are each scenario, by identifier, with its sources written out', () => {
		expect(storedScenarios(filesFrom(files))).toEqual([
			{
				...scenario,
				id: 'centre-squeeze',
				sources: [{ id: 'black-1958', citation }],
				dataset,
			},
			{
				...scenario,
				id: 'spoiler-effect',
				sources: [{ id: 'black-1958', citation, at: 'p. 57' }],
			},
		]);
	});

	it('are what packages/api/scenarios.json holds', () => {
		const { path: served } = servedScenarios;
		const made = storedScenarios(filesFrom(files));
		const violationsWith = (text: string) =>
			servedFileViolations(filesFrom({ ...files, [served]: text }), servedScenarios, made);
		expect(violationsWith(JSON.stringify(made))).toEqual([]);
		expect(violationsWith('[]')).toEqual([
			"packages/api/scenarios.json isn't what docs/methods/ gives. Run pnpm gen:scenarios to write it again, and change the files in docs/methods/ rather than it.",
		]);
	});
});
