// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What each golden test counts: a golden dataset, the files it reads, and every spec version that names it and that the engine counts. Each golden test takes its work from here, and golden-tests.spec.ts checks it against the spec versions' pages, so that no spec version the engine counts names a golden dataset without its golden test.

// The AEC's file names.
// cspell:ignore formalpreferences

import type { SpecVersions } from '../../src/spec-versions.ts';

/** A spec version the engine counts, as `<voting method>/<number>`, such as `schulze/1`. */
export type SpecVersionKey = keyof SpecVersions;

/** One golden test: what it counts, and under which spec versions. */
export interface GoldenTest {
	/** The golden dataset's identifier, its section's id in docs/methods/datasets.md. */
	readonly dataset: string;
	/** The files it reads, each named as the golden dataset's Files table names it. */
	readonly files: readonly string[];
	/** Each spec version it's counted under. */
	readonly specVersions: readonly SpecVersionKey[];
}

// The 1b voting methods that each of the four single-seat golden datasets is counted under.
const condorcetAndBorda = ['schulze/1', 'ranked-pairs/1', 'copeland/1', 'borda/1'] as const;

/** Every golden test, by its golden dataset's identifier. */
export const goldenTests = {
	'burlington-mayoral-election-2009': {
		dataset: 'burlington-mayoral-election-2009',
		files: ['00005-00000002.toi'],
		specVersions: ['instant-runoff/1', ...condorcetAndBorda],
	},
	'alaska-special-general-election-2022': {
		dataset: 'alaska-special-general-election-2022',
		files: ['Alaska_20220816_USHouse_Special.csv'],
		specVersions: ['instant-runoff/1', ...condorcetAndBorda],
	},
	'glasgow-city-council-election-govan-2007': {
		dataset: 'glasgow-city-council-election-govan-2007',
		files: ['00008-00000009.soi'],
		specVersions: condorcetAndBorda,
	},
	'debian-project-leader-election-2006': {
		dataset: 'debian-project-leader-election-2006',
		files: ['vote_002_tally.txt'],
		specVersions: condorcetAndBorda,
	},
	'australian-senate-election-2025': {
		dataset: 'australian-senate-election-2025',
		files: [
			'aec-senate-formalpreferences-31496-NSW.zip',
			'aec-senate-formalpreferences-31496-VIC.zip',
			'aec-senate-formalpreferences-31496-QLD.zip',
			'aec-senate-formalpreferences-31496-WA.zip',
			'aec-senate-formalpreferences-31496-SA.zip',
			'aec-senate-formalpreferences-31496-TAS.zip',
			'aec-senate-formalpreferences-31496-ACT.zip',
			'aec-senate-formalpreferences-31496-NT.zip',
			'SenateDopDownload-31496.zip',
			'SenateInformalByStateDownload-31496.csv',
		],
		specVersions: ['au-stv-senate/1'],
	},
} as const satisfies Readonly<Record<string, GoldenTest>>;

/** A golden dataset that a golden test counts, by its identifier. */
export type GoldenDataset = keyof typeof goldenTests;

/**
A spec version that a golden dataset is counted under, or that any of them is.
@typeParam D - The golden dataset.
*/
export type GoldenKey<D extends GoldenDataset = GoldenDataset> =
	(typeof goldenTests)[D]['specVersions'][number];
