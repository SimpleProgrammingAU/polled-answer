// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import catalogueFile from '@polledanswer/api/catalogue.json' with { type: 'json' };
import scenariosFile from '@polledanswer/api/scenarios.json' with { type: 'json' };
import type { CatalogueMethod } from '@polledanswer/api/src/catalogue.ts';
import type { StoredScenario } from '@polledanswer/api/src/scenario.ts';
import { describe, expect, it } from 'vitest';

import { myMethods, openingScenario, pageScenarios } from './scenarios.ts';

const catalogue = catalogueFile as readonly CatalogueMethod[];
const stored = scenariosFile as readonly StoredScenario[];
const scenarios = pageScenarios(stored, catalogue);

function withParts(parts: Partial<StoredScenario>): StoredScenario[] {
	return stored
		.filter(({ id }) => id === openingScenario)
		.map((scenario) => ({ ...scenario, ...parts }));
}

describe('pageScenarios', () => {
	it('puts the opening scenario first, then the rest from A to Z', () => {
		const names = scenarios.map(({ name }) => name);
		expect(scenarios[0].id).toBe(openingScenario);
		expect(names).toHaveLength(stored.length);
		expect(names.slice(1)).toEqual(
			names.slice(1).toSorted((a, b) => a.localeCompare(b, 'en-AU')),
		);
	});

	it('puts the voting methods from A to Z, each with the rules that the scenario counts under', () => {
		const [opening] = scenarios;
		const [ranked] = opening.ballotSets;
		expect(ranked?.methods.map(({ name }) => name)).toEqual([
			'Borda count',
			'Copeland',
			'Instant-runoff',
			'Ranked Pairs',
			'Schulze',
		]);
		expect(ranked?.methods[0]).toEqual({
			name: 'Borda count',
			href: 'https://github.com/SimpleProgrammingAU/polled-answer/blob/main/docs/methods/specs/borda/1.md',
			rules: {
				method: 'borda',
				specVersion: 1,
				parameters: { marked: { min: 'all', max: 'all' }, equalRankings: false },
			},
		});
	});

	it("leaves a source's address out of its words, since it's where the link goes", () => {
		const [scenario] = pageScenarios(
			withParts({
				sources: [
					{
						id: 'on-the-web',
						citation: 'Zoo. (2020). https://a.example/',
						url: 'https://a.example/',
						at: 'p. 2',
					},
					{ id: 'a-book', citation: 'Wombat. (1990). A book.' },
				],
			}),
			catalogue,
		);
		expect(scenario.sources).toEqual([
			{ id: 'on-the-web', citation: 'Zoo. (2020).', url: 'https://a.example/', at: 'p. 2' },
			{ id: 'a-book', citation: 'Wombat. (1990). A book.' },
		]);
	});

	it('gives a scene and a dataset only to a scenario that has one', () => {
		const [opening] = scenarios;
		expect(opening).not.toHaveProperty('dataset');
		const [written] = pageScenarios(
			withParts({ scene: 'Nine friends pick a dinner.' }),
			catalogue,
		);
		expect(written.scene).toBe('Nine friends pick a dinner.');
		expect(scenarios.find(({ id }) => id === 'debian-2006')?.dataset?.credit).toBeTruthy();
	});

	it('refuses scenarios without the one that the page opens on', () => {
		expect(() => pageScenarios([], catalogue)).toThrow(`The page opens on ${openingScenario}`);
	});

	it("refuses a voting method that the catalogue doesn't have", () => {
		expect(() => pageScenarios(stored, [])).toThrow('The catalogue has no');
	});
});

describe('myMethods', () => {
	it('gives the newest spec version of each', () => {
		const newer = catalogue.map((method) => {
			const [first] = method.specVersions;
			return first === undefined || method.id !== 'schulze'
				? method
				: { ...method, specVersions: [first, { ...first, specVersion: 2 }] };
		});
		const { ranked, firstChoices } = myMethods(newer);
		const versions = [...ranked, ...firstChoices].map(
			({ rules }) => `${rules.method} ${String(rules.specVersion)}`,
		);
		expect(versions).toEqual([
			'borda 1',
			'copeland 1',
			'instant-runoff 1',
			'ranked-pairs 1',
			'schulze 2',
			'plurality 1',
		]);
	});

	it("refuses a catalogue that's missing one", () => {
		expect(() => myMethods([])).toThrow('The catalogue has no borda 0');
	});
});
