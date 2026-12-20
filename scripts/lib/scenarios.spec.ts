// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import type { BaseFiles, MethodsFiles } from './methods.ts';
import { scenariosViolations, storedScenarios, storedScenariosViolations } from './scenarios.ts';

const directory = 'docs/methods/scenarios';
const file = `${directory}/spoiler-effect.json`;

const ranked = {
	id: 'ranked',
	description: 'Every ballot.',
	options: ['Museum', 'Zoo'],
	lotOrder: ['Zoo', 'Museum'],
	ballots: [{ count: 2, ballot: ['Zoo', 'Museum'] }],
	counts: [
		{ rules: { method: 'borda', specVersion: 1, parameters: {} }, elected: ['Zoo'] },
		{ rules: { method: 'schulze', specVersion: 1, parameters: {} }, elected: ['Zoo'] },
	],
};
const scenario = {
	name: 'Spoiler effect',
	shows: 'It spoils.',
	explanation: 'One option spoils another.',
	sources: [{ reference: 'black-1958' }],
	ballotSets: [ranked],
};
const dataset = {
	goldenDataset: 'debian-2006',
	source: 'https://example.com/ballots',
	credit: 'Debian',
	licence: { name: 'A licence', url: 'https://example.com/licence' },
	changes: 'None.',
};

const entry = (ballotType: string) => JSON.stringify({ ballotType });

// The files the scenarios name, and these.
function treeWith(
	files: Readonly<Record<string, string | undefined>>,
): Readonly<Record<string, string | undefined>> {
	return {
		'docs/methods/references.json': '{ "references": [{ "id": "black-1958" }] }',
		'docs/methods/datasets.md': '# Golden datasets\n\n## Debian 2006\n\n### A part\n',
		'docs/methods/specs/borda/method.json': entry('ranked'),
		'docs/methods/specs/borda/1.json': '{}',
		'docs/methods/specs/schulze/method.json': entry('ranked'),
		'docs/methods/specs/schulze/1.json': '{}',
		'docs/methods/specs/plurality/method.json': entry('single-choice'),
		'docs/methods/specs/plurality/1.json': '{}',
		...files,
	};
}

// A main branch with no files.
const emptyBase: BaseFiles = { files: [], read: () => expect.fail('Nothing is there.') };

// What lists and reads these files, as the check reads the repository's.
function readerOf(
	files: Readonly<Record<string, string | undefined>>,
): Pick<MethodsFiles, 'list' | 'read'> {
	return {
		list: (listed) => {
			const names = Object.keys(files)
				.filter((each) => each.startsWith(`${listed}/`) && files[each] !== undefined)
				.map((each) => String(each.slice(listed.length + 1).split('/', 1)[0]));
			return names.map((name) => ({ name, isFile: () => name.includes('.') }));
		},
		read: (each) => files[each],
	};
}

// The violations in a repository with these files, in a branch that left the main branch when it had these.
function violations(
	changed: Readonly<Record<string, string | undefined>>,
	base: BaseFiles | string = emptyBase,
): string[] {
	const files = readerOf(treeWith(changed));
	return scenariosViolations({ ...files, pages: [], root: process.cwd(), base });
}

// The violations with this scenario alone.
const violationsOf = (value: unknown) => violations({ [file]: JSON.stringify(value) });

const stays =
	'A merged scenario stays, with the same ballot sets, since lessons link to it and quote its numbers: other ballots make another scenario (docs/methods/README.md, "A scenario").';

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

	describe('once a scenario is merged', () => {
		const base: BaseFiles = {
			files: [file, 'docs/methods/criteria.md', 'docs/methods/scenarios.md'],
			read: (each) => (each === file ? JSON.stringify(scenario) : expect.fail(each)),
		};
		const since = (value: unknown) => violations({ [file]: JSON.stringify(value) }, base);

		it('accepts a correction to anything but its ballot sets’ ballots, and another ballot set', () => {
			const corrected = {
				...ranked,
				description: 'All ballots.',
				counts: [ranked.counts[0]],
			};
			const another = { ...ranked, id: 'another' };
			expect(
				since({ ...scenario, name: 'Spoilers', ballotSets: [another, corrected] }),
			).toEqual([]);
		});

		it('reports one that’s gone', () => {
			expect(violations({}, base)).toEqual([
				`${file} is gone, though it was merged. ${stays}`,
			]);
		});

		it('reports a ballot set that’s gone, or renamed', () => {
			expect(since({ ...scenario, ballotSets: [{ ...ranked, id: 'all-ballots' }] })).toEqual([
				`${file} no longer has the ballot set "ranked", which it had when it was merged. ${stays}`,
			]);
		});

		it.each([
			['options', { options: ['Zoo', 'Museum'] }],
			['lot order', { lotOrder: ['Museum', 'Zoo'] }],
			['ballots', { ballots: [{ count: 3, ballot: ['Zoo', 'Museum'] }] }],
		])('reports a ballot set that’s changed its %s', (part, change) => {
			expect(since({ ...scenario, ballotSets: [{ ...ranked, ...change }] })).toEqual([
				`${file}'s ballot set "ranked" has changed its ${part} since it was merged. ${stays}`,
			]);
		});

		it('reports one it can’t read where the branch left the main branch', () => {
			const none = new Map<string, string>();
			const unreadable = { files: [file], read: (each: string) => none.get(each) };
			expect(violations({ [file]: JSON.stringify(scenario) }, unreadable)).toEqual([
				`${file} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
			]);
		});

		it('leaves it to methodsViolations to say that nothing there can be read', () => {
			expect(violations({}, 'There is no main branch.')).toEqual([]);
		});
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
		expect(storedScenarios(readerOf(files))).toEqual([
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
		const served = 'packages/api/scenarios.json';
		const current = JSON.stringify(storedScenarios(readerOf(files)));
		const violationsWith = (text: string | undefined) =>
			storedScenariosViolations(readerOf({ ...files, [served]: text }));
		expect(violationsWith(current)).toEqual([]);
		expect(violationsWith('[]')).toEqual([
			`${served} isn't what docs/methods/ gives. Run pnpm gen:scenarios to write it again, and change the files in docs/methods/ rather than it.`,
		]);
		expect(violationsWith(undefined)).toEqual([
			`${served} is missing. Run pnpm gen:scenarios to write it from docs/methods/.`,
		]);
	});
});
