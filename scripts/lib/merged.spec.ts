// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import type { Reference, ReferencesFile } from '../../packages/api/src/method-files.ts';
import {
	mergedViolations,
	normativeSections,
	unchangedViolations,
	type BaseFiles,
} from './merged.ts';
import { checkMethods } from './methods-check.ts';
import {
	baseFrom,
	emptyBase,
	entryFile,
	felsenthal,
	filesFrom,
	linkedPages,
	plurality,
	ranked,
	referenceList,
	scenario,
	scenarioCiting,
	scenarioFile,
	scenarioTreeWith,
	senate,
	tree,
	treeWith,
	type FileTexts,
} from './methods-tree.ts';
import { methodsViolations } from './methods.ts';
import { referencesPage } from './references.ts';
import { scenariosViolations } from './scenarios.ts';

// The violations in the valid tree, with these files changed, against this main branch: today's, then what's changed since. A file that's `undefined` is left out.
function changed(
	files: FileTexts,
	onPages = linkedPages,
	base: BaseFiles | string = emptyBase,
): string[] {
	const now = filesFrom(treeWith(files), onPages, base);
	return [...methodsViolations(now), ...mergedViolations(now)];
}

// A catalogue entry's sources, citing these references.
function sourcesCiting(ids: readonly string[]): { reference: string }[] {
	return ids.map((reference) => ({ reference }));
}

// Web pages by the Australian Electoral Commission with no date and these titles, in order, each with the letter APA gives it.
function letteredPages(...titles: string[]): Reference[] {
	return titles.map((title, index) => {
		return {
			id: `australian-electoral-commission-nd-${String.fromCodePoint(97 + index)}`,
			type: 'webpage',
			title,
			publisher: 'Australian Electoral Commission',
			url: 'https://www.aec.gov.au/',
		};
	});
}

// A page with this title that links to a reference, by its identifier, from the repository's root.
function linking(title: string, id: string): string {
	return `# ${title}\n\nSee [Felsenthal (2012)](/docs/methods/references.md#${id}).`;
}

describe('mergedViolations', () => {
	const framework = '# Tie-break framework, version 1\n\n## The seed\n\nIt has 32 bytes.';
	const frameworkFile = 'docs/methods/tie-breaks/1.md';
	const merged = treeWith({ [frameworkFile]: framework });

	// The violations with the merged tree as the main branch, and these files changed since.
	function since(files: Readonly<Record<string, string | undefined>>): string[] {
		return changed({ [frameworkFile]: framework, ...files }, linkedPages, baseFrom(merged));
	}

	const method = 'docs/methods/specs/plurality/method.json';
	const specFile = 'docs/methods/specs/plurality/1.md';

	// The tie-break framework, and Plurality's spec version 1 with this page, as merged.
	function mergedSpec(page: string): Record<string, string> {
		return {
			[frameworkFile]: framework,
			[method]: JSON.stringify({ ...plurality, expectedParameters: undefined }),
			[specFile]: page,
			'docs/methods/specs/plurality/1.json': JSON.stringify({
				ballotTypesVersion: 1,
				tieBreaksVersion: 1,
				parameters: [],
				tieBreakPoints: [],
			}),
		};
	}

	// Catalogue entries citing these references: Plurality's in its one voting criterion, and Australian Senate STV's for being proportional.
	function entries(
		pluralityCites: readonly string[],
		senateCites: readonly string[] = ['tideman-1995'],
	): Record<string, string> {
		const criterion = { ...plurality.criteria[0], sources: sourcesCiting(pluralityCites) };
		return {
			[method]: JSON.stringify({
				...plurality,
				criteria: [criterion],
				expectedParameters: undefined,
			}),
			[entryFile]: JSON.stringify({
				...senate,
				proportional: { value: true, sources: sourcesCiting(senateCites) },
			}),
		};
	}

	it('accepts merged versions that haven’t changed, or changed only where they may', () => {
		const values: unknown = JSON.parse(String(tree['docs/methods/ballot-types/1.json']));
		const reformatted = JSON.stringify(values, undefined, '\t');
		expect(since({})).toEqual([]);
		expect(
			since({
				[frameworkFile]: `${framework}\n\n## About\n\n_This section is explanatory._\n\nNew.`,
				'docs/methods/ballot-types/1.json': reformatted,
				'docs/methods/criteria.md': `${String(tree['docs/methods/criteria.md'])}\n\nMore.`,
			}),
		).toEqual([]);
	});

	it('reports a changed normative section', () => {
		expect(since({ [frameworkFile]: framework.replace('32', '64') })).toEqual([
			'docs/methods/tie-breaks/1.md\'s normative section "The seed" has changed since it was merged. A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").',
		]);
	});

	it('reports changed JSON, and a merged file that’s gone', () => {
		expect(
			since({
				'docs/methods/ballot-types/1.json': JSON.stringify({
					parameters: [],
					ballotTypes: [{ id: 'single-choice', name: 'Single choice', parameters: [] }],
				}),
				'docs/methods/ballot-types/1.md': '# Ballot types, version 1\n\n## Single choice',
				[frameworkFile]: undefined,
			}),
		).toEqual([
			'docs/methods/specs/au-stv-senate/method.json: file/ballotType names "ranked", which no version of the ballot types lists.',
			'docs/methods/ballot-types/1.json has changed since it was merged. A version\'s JSON never changes: a change is a new version (docs/methods/README.md, "What never changes").',
			'docs/methods/ballot-types/1.md no longer has the normative section "Ranked", which it had when it was merged. A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").',
			'docs/methods/tie-breaks/1.md is gone, though it was merged. A version\'s files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").',
		]);
	});

	it('reports a file the main branch lists but can’t read, and skips files that aren’t a version’s', () => {
		const unread = new Map<string, string>();
		const files = [
			frameworkFile,
			'docs/methods/criteria.md',
			'docs/methods/specs/plurality/method.json',
			'docs/methods/templates/1.md',
		];
		const base = { files, read: (file: string) => unread.get(file) };
		expect(changed({}, linkedPages, base)).toEqual([
			`${frameworkFile} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
		]);
	});

	it('says why there’s nothing to compare with, once, whatever’s there', () => {
		const why = "there's no origin/main or main. Fetch origin/main, or create main.";
		const { made, violations: found } = checkMethods(
			filesFrom(treeWith({ [scenarioFile]: '{' }), linkedPages, why),
		);
		expect(made).toBeUndefined();
		expect(found?.filter((message) => message.includes(why))).toHaveLength(1);
		expect(changed({}, linkedPages, why)).toEqual([
			`Nothing checks that a merged version in docs/methods hasn't changed, since the files where the branch left the main branch can't be read: ${why}`,
		]);
	});

	describe('a catalogue entry with a spec version', () => {
		const entry = JSON.stringify({ ...plurality, expectedParameters: undefined });
		const withSpec = {
			[method]: entry,
			'docs/methods/specs/plurality/1.md':
				'# Plurality, spec version 1\n\n## Counting\n\nSee [it](../../criteria.md#condorcet-winner-criterion).',
			'docs/methods/specs/plurality/1.json': JSON.stringify({
				ballotTypesVersion: 1,
				tieBreaksVersion: 1,
				parameters: [],
				tieBreakPoints: [],
			}),
		};
		const ranked = JSON.stringify({
			...plurality,
			ballotType: 'ranked',
			elects: 'several',
			proportional: { value: false, sources: [{ reference: 'felsenthal-2012' }] },
			criteria: [],
			expectedParameters: undefined,
		});

		it('compares the two fields even when today’s schema rejects the main branch’s entry', () => {
			const old = JSON.stringify({ ...JSON.parse(entry), condorcetConsistent: false });
			const base = baseFrom(
				treeWith({ [frameworkFile]: framework, ...withSpec, [method]: old }),
			);
			const now = JSON.stringify({ ...JSON.parse(entry), ballotType: 'ranked' });
			expect(
				changed(
					{ [frameworkFile]: framework, ...withSpec, [method]: now },
					linkedPages,
					base,
				),
			).toEqual([
				`${method}: file/ballotType is "ranked", but was "single-choice" once the voting method had a spec version. Its ballot type never changes from its first spec version: counting another makes a separate voting method.`,
			]);
		});

		it('accepts an entry that hasn’t changed since', () => {
			const base = baseFrom(treeWith({ [frameworkFile]: framework, ...withSpec }));
			expect(changed({ [frameworkFile]: framework, ...withSpec }, linkedPages, base)).toEqual(
				[],
			);
		});

		it('reports a ballot type, or a number elected, that changed since', () => {
			const base = baseFrom(treeWith({ [frameworkFile]: framework, ...withSpec }));
			expect(
				changed(
					{ [frameworkFile]: framework, ...withSpec, [method]: ranked },
					linkedPages,
					base,
				),
			).toEqual([
				`${method}: file/ballotType is "ranked", but was "single-choice" once the voting method had a spec version. Its ballot type never changes from its first spec version: counting another makes a separate voting method.`,
				`${method}: file/elects is "several", but was "one" once the voting method had a spec version. Whether it elects one or several never changes from its first spec version: the other makes a separate voting method.`,
			]);
		});

		it.each([
			['had no spec version', treeWith({ [frameworkFile]: framework })],
			[
				'had an entry with neither field',
				treeWith({ [frameworkFile]: framework, ...withSpec, [method]: '{}' }),
			],
			[
				'had an entry that isn’t JSON',
				treeWith({ [frameworkFile]: framework, ...withSpec, [method]: '{' }),
			],
			[
				'had an entry that’s JSON null',
				treeWith({ [frameworkFile]: framework, ...withSpec, [method]: 'null' }),
			],
			[
				'had an entry that’s a JSON number',
				treeWith({ [frameworkFile]: framework, ...withSpec, [method]: '1' }),
			],
			[
				'had no entry',
				treeWith({ [frameworkFile]: framework, ...withSpec, [method]: undefined }),
			],
		])('says nothing of a voting method that %s on the main branch', (_, base) => {
			expect(
				changed(
					{ [frameworkFile]: framework, ...withSpec, [method]: ranked },
					linkedPages,
					baseFrom(base),
				),
			).toEqual([]);
		});
	});

	describe('a golden dataset that a merged spec version names', () => {
		const datasetsFile = 'docs/methods/datasets.md';
		const datasets = [
			'# Golden datasets',
			'',
			'## Burlington mayoral election, 2009',
			'',
			'Its ballots have a Condorcet winner.',
			'',
			'**Source.** PrefLib.',
			'',
			'**Files.**',
			'',
			'| File | Bytes | SHA-256 |',
			'| --- | --: | --- |',
			'| [`b.toi`](https://example.com/b.toi) | 4,997 | `e229` |',
			'',
			'**Ballots.** 8,976 count.',
			'',
			'**Conversion.** Each line gives ballots,',
			'in order.',
			'',
			'1. A group ends the ballot.',
			'',
			'**Expected result.** Kiss is elected.',
			'',
			'**Notes.** More prefer Montroll.',
			'',
			'## Alaska special general election, 2022',
			'',
			'**Files.** None yet.',
			'',
			'## Glasgow City Council election, Govan, 2007',
			'',
			'**Expected result.** Five are elected.',
			'',
			'## Debian Project Leader election, 2006',
			'',
			'**Expected result.** None.',
		].join('\n');
		// The spec version's page, which names two golden datasets, and a third only in an explanatory section.
		const namingPage = [
			'# Plurality, spec version 1',
			'',
			'## Golden datasets',
			'',
			'[Burlington](../../datasets.md#burlington-mayoral-election-2009) and [Glasgow](../../datasets.md#glasgow-city-council-election-govan-2007) check it.',
			'',
			'## Voting criteria',
			'',
			'_This section is explanatory._',
			'',
			'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion), as [Alaska](../../datasets.md#alaska-special-general-election-2022) shows.',
		].join('\n');
		const merged = { ...mergedSpec(namingPage), [datasetsFile]: datasets };
		const rule = `What a golden dataset holds never changes once a spec version names it: a change is a new golden dataset, with a heading of its own (${datasetsFile}).`;
		const named = `${datasetsFile}'s golden dataset "burlington-mayoral-election-2009", which ${specFile} names,`;
		const mergedBase = baseFrom(treeWith(merged));

		// The violations with the spec version and the golden datasets merged, and the golden datasets' page now this, against this main branch.
		function datasetsNow(page: string | undefined, base: BaseFiles = mergedBase): string[] {
			return changed({ ...merged, [datasetsFile]: page }, linkedPages, base);
		}

		it('accepts a golden dataset that holds what it did, and changes where they may be made', () => {
			const corrected = datasets
				.replace('Its ballots have', 'Its ballots, in PrefLib, have')
				.replace('PrefLib.', 'PrefLib, from the city.')
				.replace('example.com', 'example.org')
				.replace('ballots,\nin order.', 'ballots, in order.')
				.replace('8,976 count.', '8,976 ballots count.')
				.replace('None yet.', 'Two.')
				.replace('None.', 'Unknown.')
				.replace('More prefer', 'More voters prefer');
			expect(datasetsNow(datasets)).toEqual([]);
			expect(datasetsNow(corrected)).toEqual([]);
		});

		it.each([
			['Files', datasets.replace('`e229`', '`e230`')],
			['Conversion', datasets.replace('ends the ballot', 'is skipped')],
			['Expected result', datasets.replace('Kiss is', 'Wright is')],
		])('reports a changed %s part', (part, page) => {
			expect(datasetsNow(page)).toEqual([
				`${named} has changed its ${part} part since it was merged. ${rule}`,
			]);
		});

		it('reports a part given twice, though its last copy is what the part was', () => {
			const files = datasets.slice(
				datasets.indexOf('**Files.**'),
				datasets.indexOf('**Ballots.**'),
			);
			const page = datasets
				.replace('`e229`', '`e230`')
				.replace('**Conversion.**', (label) => `${files}${label}`);
			expect(datasetsNow(page)).toEqual([
				`${named} has changed its Files part since it was merged. ${rule}`,
			]);
		});

		it('reports a heading whose formatting alone has changed, as it’s written', () => {
			expect(datasetsNow(datasets.replace('## Burlington', '## _Burlington_'))).toEqual([
				`${named} has the heading "_Burlington_ mayoral election, 2009", not "Burlington mayoral election, 2009". ${rule}`,
			]);
		});

		it('reports a changed heading, and a part that’s gone, which leaves its text in the part before it', () => {
			const page = datasets
				.replace('mayoral election, 2009', 'Mayoral Election, 2009')
				.replace('**Expected result.** Kiss is elected.', 'Kiss is elected.');
			expect(datasetsNow(page)).toEqual([
				`${named} has the heading "Burlington Mayoral Election, 2009", not "Burlington mayoral election, 2009". ${rule}`,
				`${named} has changed its Conversion part since it was merged. ${rule}`,
				`${named} has changed its Expected result part since it was merged. ${rule}`,
			]);
		});

		// The message for a named golden dataset that's gone.
		const gone = (id: string) =>
			`${datasetsFile} no longer has the golden dataset "${id}", which ${specFile} names. ${rule}`;

		it.each([
			[
				'under a heading whose id differs',
				datasets.replace(', 2009', ' in 2009, Vermont'),
				[gone('burlington-mayoral-election-2009')],
			],
			[
				'with the page it was on',
				undefined,
				[
					gone('burlington-mayoral-election-2009'),
					gone('glasgow-city-council-election-govan-2007'),
				],
			],
		])('reports a golden dataset that’s gone, %s', (_, page, messages) => {
			expect(datasetsNow(page)).toEqual(messages);
		});

		it.each([
			['no spec version', treeWith({ [frameworkFile]: framework, [datasetsFile]: datasets })],
			[
				'no such golden dataset',
				treeWith({
					...merged,
					[datasetsFile]: datasets.replace('## Burlington', '## Boston'),
				}),
			],
			['no golden datasets', treeWith({ ...merged, [datasetsFile]: undefined })],
		])('says nothing of a golden dataset when the main branch had %s', (_, base) => {
			expect(datasetsNow(datasets.replace('Kiss is', 'Wright is'), baseFrom(base))).toEqual(
				[],
			);
		});

		it('reports a golden datasets page the main branch lists but can’t read', () => {
			const files = treeWith(merged);
			const base = {
				files: Object.keys(files),
				read: (file: string) => (file === datasetsFile ? undefined : files[file]),
			};
			expect(datasetsNow(datasets, base)).toEqual([
				`${datasetsFile} can't be read where the branch left the main branch, so nothing checks that a golden dataset a merged spec version names hasn't changed since.`,
			]);
		});

		// The rule a merged spec version breaks when what it names changes.
		const namingRule = `The golden datasets a merged spec version names never change (docs/methods/README.md, "What never changes").`;

		it('reports a merged spec version whose link now leads to another golden dataset', () => {
			const page = namingPage.replace(
				'#burlington-mayoral-election-2009',
				'#debian-project-leader-election-2006',
			);
			expect(changed({ ...merged, [specFile]: page }, linkedPages, mergedBase)).toEqual([
				`${specFile} no longer names the golden dataset "burlington-mayoral-election-2009", which it named when it was merged. ${namingRule}`,
				`${specFile} names the golden dataset "debian-project-leader-election-2006", which it didn't name when it was merged. ${namingRule}`,
			]);
		});

		it('follows a reference link in a normative section to its first definition, wherever that is', () => {
			const page = [
				'# Plurality, spec version 1',
				'',
				'## Golden datasets',
				'',
				'[Burlington] checks it.',
				'',
				'[glasgow]: ../../datasets.md#glasgow-city-council-election-govan-2007',
				'',
				'## Voting criteria',
				'',
				'_This section is explanatory._',
				'',
				'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion), as [Glasgow][glasgow] shows.',
				'',
				'[burlington]: ../../datasets.md#burlington-mayoral-election-2009',
				'[burlington]: ../../datasets.md#debian-project-leader-election-2006',
			].join('\n');
			const withPage = { ...merged, [specFile]: page };
			const base = baseFrom(treeWith(withPage));
			const results = datasets
				.replace('Kiss is', 'Wright is')
				.replace('Five are', 'Four are')
				.replace('None.', 'Towns.');
			expect(changed({ ...withPage, [datasetsFile]: results }, linkedPages, base)).toEqual([
				`${named} has changed its Expected result part since it was merged. ${rule}`,
			]);
		});

		it('says no more than that a merged spec version is gone', () => {
			expect(changed({ ...merged, [specFile]: undefined }, linkedPages, mergedBase)).toEqual([
				`${specFile} is missing. Each spec version has a page beside its JSON.`,
				`${specFile} is gone, though it was merged. A version's files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").`,
			]);
		});

		it('names nothing from a spec version the main branch lists but can’t read', () => {
			const files = treeWith(merged);
			const base = {
				files: Object.keys(files),
				read: (file: string) => (file === specFile ? undefined : files[file]),
			};
			expect(datasetsNow(datasets.replace('Kiss is', 'Wright is'), base)).toEqual([
				`${specFile} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
			]);
		});
	});

	describe('a reference that a merged spec version cites', () => {
		const referencesFile = 'docs/methods/references.json';
		// The spec version's page, which cites Felsenthal (2012) in a normative section, and Tideman (1995) only in an explanatory one.
		const citingPage = [
			'# Plurality, spec version 1',
			'',
			'## Official rules',
			'',
			'It follows [Felsenthal (2012)][rules].',
			'',
			'## Voting criteria',
			'',
			'_This section is explanatory._',
			'',
			'It fails the [Condorcet winner criterion](../../criteria.md#condorcet-winner-criterion) ([Tideman, 1995](../../references.md#tideman-1995)).',
			'',
			'[rules]: ../../references.md#felsenthal-2012',
		].join('\n');
		const merged = mergedSpec(citingPage);
		const mergedBase = baseFrom(treeWith(merged));
		const others = referenceList.references.slice(1);
		// A second work by Felsenthal in 2012, whose title comes after the first's.
		const second = { ...felsenthal, id: 'felsenthal-2012b', title: 'Voting procedures' };
		// The spec version's page with a link that gives its target in place of its reference link.
		const inline = citingPage
			.replace(
				'[Felsenthal (2012)][rules]',
				'[Felsenthal (2012)](../../references.md#felsenthal-2012)',
			)
			.replace('\n\n[rules]: ../../references.md#felsenthal-2012', '');

		// The reference list and its page, with these references.
		function withList(...references: ReferencesFile['references']): Record<string, string> {
			const file = { references };
			return {
				[referencesFile]: JSON.stringify(file),
				'docs/methods/references.md': referencesPage(file),
			};
		}

		// The merged files, with these works by Felsenthal in 2012 in the reference list, each cited by Plurality's catalogue entry, and its spec version's page this.
		function withWorks(works: readonly Reference[], page: string): Record<string, string> {
			return {
				...merged,
				...withList(...works, ...others),
				[method]: JSON.stringify({
					...plurality,
					criteria: [
						{
							...plurality.criteria[0],
							sources: works.map(({ id }) => ({ reference: id })),
						},
					],
					expectedParameters: undefined,
				}),
				[specFile]: page,
			};
		}

		// The merged files, with Felsenthal (2012) renamed `felsenthal-2012a` beside a second work, and its entry this.
		function renamed(entry: typeof felsenthal): Record<string, string> {
			const page = citingPage.replace('#felsenthal-2012', () => `#${entry.id}`);
			return withWorks([entry, second], page);
		}

		// Works by Felsenthal in 2012 with these titles, in order, each with the letter APA gives it.
		function lettered(...titles: string[]): (typeof felsenthal)[] {
			return titles.map((title, index) => {
				return {
					...felsenthal,
					id: `felsenthal-2012${String.fromCodePoint(97 + index)}`,
					title,
				};
			});
		}

		// The spec version's page, citing these references in its normative section by links that give their targets.
		function citing(...ids: string[]): string {
			const links = ids.map((id) => `[Felsenthal (2012)](../../references.md#${id})`);
			return inline.replace('[Felsenthal (2012)](../../references.md#felsenthal-2012)', () =>
				links.join(' and '),
			);
		}

		// The rule a merged spec version breaks when what it cites changes.
		const rule = `A merged spec version's normative sections always cite the same references (docs/methods/README.md, "References").`;
		// The rule a reference breaks when nothing holds what a merged spec version cited.
		const identityRule = `A reference that a merged spec version cites from a normative section keeps its identifier, apart from the letter after its year, which its citation follows only while its entry is unchanged (docs/methods/README.md, "References").`;

		// The messages for a merged spec version that no longer cites one reference, and cites another.
		function recited(was: string, is: string): string[] {
			return [
				`${specFile} no longer cites the reference "${was}", which it cited when it was merged. ${rule}`,
				`${specFile} cites the reference "${is}", which it didn't cite when it was merged. ${rule}`,
			];
		}

		it('accepts a citation that leads where it did, a correction in place, and a changed explanatory citation', () => {
			const corrected = withList({ ...felsenthal, title: 'Paradoxes of voting' }, ...others);
			const explanatory = citingPage.replace('#tideman-1995', '#black-1958');
			expect(changed(merged, linkedPages, mergedBase)).toEqual([]);
			expect(changed({ ...merged, ...corrected }, linkedPages, mergedBase)).toEqual([]);
			expect(
				changed({ ...merged, [specFile]: explanatory }, linkedPages, mergedBase),
			).toEqual([]);
		});

		it('follows a reference renamed beside a second work by the same authors in the same year', () => {
			expect(
				changed(
					renamed({ ...felsenthal, id: 'felsenthal-2012a' }),
					linkedPages,
					mergedBase,
				),
			).toEqual([]);
		});

		it('reports a reference renamed with an entry that changed too, saying why', () => {
			const entry = { ...felsenthal, id: 'felsenthal-2012a', publisher: 'Springer Cham' };
			expect(changed(renamed(entry), linkedPages, mergedBase)).toEqual([
				`${specFile} cited the reference "felsenthal-2012" when it was merged. ${referencesFile} no longer lists "felsenthal-2012", and no reference there has the entry it had. ${identityRule}`,
				`${specFile} cites the reference "felsenthal-2012a", which it didn't cite when it was merged. ${rule}`,
				`${referencesFile} has changed an entry among "felsenthal-2012a", "felsenthal-2012b", the works by the same authors in the same year, while adding or removing one of them, so their citations can't follow them by their entries. Change a reference's entry in one branch, and add or remove another work by the same authors in the same year in another (docs/methods/README.md, "References").`,
			]);
		});

		it('reports a citation whose identifier passed to another work, once a third one moved the letters on', () => {
			const base = treeWith(
				withWorks(lettered('Alpha', 'Charlie'), citing('felsenthal-2012b')),
			);
			const files = withWorks(
				lettered('Alpha', 'Bravo', 'Charlie'),
				citing('felsenthal-2012b'),
			);
			expect(changed(files, linkedPages, baseFrom(base))).toEqual([
				`${specFile} doesn't cite the reference "felsenthal-2012c", which it cited as "felsenthal-2012b" when it was merged. ${rule}`,
				`${specFile} cites the reference "felsenthal-2012b", which it didn't cite when it was merged. ${rule}`,
			]);
		});

		it('follows two citations whose letters both moved on', () => {
			const was = citing('felsenthal-2012a', 'felsenthal-2012b');
			const base = treeWith(withWorks(lettered('Alpha', 'Charlie'), was));
			const is = citing('felsenthal-2012b', 'felsenthal-2012c');
			const files = withWorks(lettered('Aardvark', 'Alpha', 'Charlie'), is);
			expect(changed(files, linkedPages, baseFrom(base))).toEqual([]);
		});

		it('reports a citation whose identifier now has another reference’s entry from then, though the page and the catalogue entry still cite it', () => {
			const base = treeWith(
				withWorks(lettered('Bravo', 'Charlie'), citing('felsenthal-2012a')),
			);
			const files = withWorks(lettered('Charlie', 'Delta'), citing('felsenthal-2012a'));
			expect(changed(files, linkedPages, baseFrom(base))).toEqual([
				`${specFile} cited the reference "felsenthal-2012a" when it was merged. "felsenthal-2012a" now has the entry another reference had then, and no reference has the entry it had. ${identityRule}`,
				`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
			]);
		});

		it.each([
			['its link definition', citingPage],
			['a link that gives its target', inline],
		])('reports a normative citation that now leads to another reference, by %s', (_, page) => {
			const base = baseFrom(treeWith({ ...merged, [specFile]: page }));
			const elsewhere = page.replace('#felsenthal-2012', '#black-1958');
			expect(changed({ ...merged, [specFile]: elsewhere }, linkedPages, base)).toEqual(
				recited('felsenthal-2012', 'black-1958'),
			);
		});

		it('says nothing of a spec version the main branch didn’t have', () => {
			const page = citingPage.replace('#felsenthal-2012', '#black-1958');
			const base = baseFrom(treeWith({ [frameworkFile]: framework }));
			expect(changed({ ...merged, [specFile]: page }, linkedPages, base)).toEqual([]);
		});

		const files = treeWith(merged);

		it('follows a rename against a main-branch list that today’s schema rejects', () => {
			const older = {
				references: [felsenthal, { ...others[0], volume: 9 }, ...others.slice(1)],
			};
			const base = baseFrom({ ...files, [referencesFile]: JSON.stringify(older) });
			expect(
				changed(renamed({ ...felsenthal, id: 'felsenthal-2012a' }), linkedPages, base),
			).toEqual([]);
		});

		it.each([
			[
				'can’t read',
				{
					files: Object.keys(files),
					read: (file: string) => (file === referencesFile ? undefined : files[file]),
				},
			],
			['reads as no list', baseFrom({ ...files, [referencesFile]: '{}' })],
			[
				'reads as a list of things without identifiers',
				baseFrom({ ...files, [referencesFile]: '{ "references": [1] }' }),
			],
		])('reports a reference list the main branch %s, and follows no rename', (_, base) => {
			expect(
				changed(renamed({ ...felsenthal, id: 'felsenthal-2012a' }), linkedPages, base),
			).toEqual([
				...recited('felsenthal-2012', 'felsenthal-2012a'),
				`${referencesFile} can't be read as a list of references where the branch left the main branch, so a reference whose identifier has passed to another work since can't be told from it.`,
			]);
		});

		// The renamed files, with this reference list in place of theirs.
		function renamedWith(json: string): Record<string, string> {
			return {
				...renamed({ ...felsenthal, id: 'felsenthal-2012a' }),
				[referencesFile]: json,
			};
		}

		it.each([
			['that isn’t JSON, comparing nothing', renamedWith('{')],
			[
				'that today’s schema rejects, still following a rename',
				renamedWith(
					JSON.stringify({
						references: [
							{ ...felsenthal, id: 'felsenthal-2012a' },
							{ ...second, pages: '1–9' },
							...others,
						],
					}),
				),
			],
		])('adds nothing to what’s reported of a reference list %s', (_, tree) => {
			const reported = changed(tree, linkedPages, emptyBase);
			expect(reported).not.toEqual([]);
			expect(changed(tree, linkedPages, mergedBase)).toEqual(reported);
		});

		describe('a reference whose identifier passes to another work', () => {
			// Alpha and Charlie, `felsenthal-2012a` and `felsenthal-2012b` on the main branch.
			const alphaAndCharlie = lettered('Alpha', 'Charlie');
			const guide = 'docs/guide.md';

			// The main branch, where Plurality's catalogue entry cites Alpha and Charlie. Its spec version's page cites Alpha from its normative section, and these files are there too.
			function mainWith(files: Readonly<Record<string, string>> = {}): BaseFiles {
				const works = withWorks(alphaAndCharlie, citing('felsenthal-2012a'));
				return baseFrom(
					treeWith({
						...works,
						...entries(['felsenthal-2012a', 'felsenthal-2012b']),
						...files,
					}),
				);
			}

			// The violations once Bravo, added between them, moves Charlie's letter on, so that `felsenthal-2012b` passes from Charlie to Bravo, with Plurality's catalogue entry citing these references and these files changed. Australian Senate STV's entry cites Bravo and Charlie, which are new to it, so that every reference is cited whatever Plurality's entry cites.
			function moved(
				pluralityCites: readonly string[],
				files: Readonly<Record<string, string | undefined>> = {},
				base = mainWith(),
			): string[] {
				const works = withWorks(
					lettered('Alpha', 'Bravo', 'Charlie'),
					citing('felsenthal-2012a'),
				);
				const senateCites = ['tideman-1995', 'felsenthal-2012b', 'felsenthal-2012c'];
				return changed(
					{ ...works, ...entries(pluralityCites, senateCites), ...files },
					linkedPages,
					base,
				);
			}

			// What the check says of a citation still of `felsenthal-2012b`, which named Charlie, now `felsenthal-2012c`.
			const advice = `That work is "felsenthal-2012c" now, since the letter after its year moved, so cite "felsenthal-2012c" instead. To cite the work that's "felsenthal-2012b" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`;

			it('reports a catalogue entry that still cites the identifier, at the citation', () => {
				expect(moved(['felsenthal-2012a', 'felsenthal-2012b'])).toEqual([
					`${method}: file/criteria/0/sources/1/reference cites the reference "felsenthal-2012b", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
				]);
			});

			it('reports a scenario that still cites the identifier, and accepts one that follows the work', () => {
				const file = 'docs/methods/scenarios/spoiler-effect.json';
				const base = mainWith({ [file]: scenarioCiting('felsenthal-2012b') });
				const followed = ['felsenthal-2012a', 'felsenthal-2012c'];
				expect(
					moved(followed, { [file]: scenarioCiting('felsenthal-2012b') }, base),
				).toEqual([
					`${file}: file/sources/0/reference cites the reference "felsenthal-2012b", as the scenario did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
				]);
				expect(
					moved(followed, { [file]: scenarioCiting('felsenthal-2012c') }, base),
				).toEqual([]);
			});

			it('accepts a catalogue entry that follows the work, or that cites the new work as well', () => {
				expect(moved(['felsenthal-2012a', 'felsenthal-2012c'])).toEqual([]);
				expect(moved(['felsenthal-2012a', 'felsenthal-2012b', 'felsenthal-2012c'])).toEqual(
					[],
				);
			});

			it('reports an entry left as it was when a new first work moves every letter on, one identifier at a time', () => {
				// Aardvark comes first, so Alpha is `felsenthal-2012b` and Charlie `felsenthal-2012c`. Australian Senate STV's entry cites all three, which are new to it, so that every reference is cited.
				const works = withWorks(
					lettered('Aardvark', 'Alpha', 'Charlie'),
					citing('felsenthal-2012b'),
				);
				const senateCites = [
					'tideman-1995',
					'felsenthal-2012a',
					'felsenthal-2012b',
					'felsenthal-2012c',
				];
				const citing2012 = (...ids: string[]): string[] =>
					changed({ ...works, ...entries(ids, senateCites) }, linkedPages, mainWith());
				// Left as it was, it reports `felsenthal-2012b`, whose work is Charlie's, since `felsenthal-2012a` seems to cite Aardvark beside Alpha's new identifier.
				expect(citing2012('felsenthal-2012a', 'felsenthal-2012b')).toEqual([
					`${method}: file/criteria/0/sources/1/reference cites the reference "felsenthal-2012b", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
				]);
				// Once Charlie is followed, it reports `felsenthal-2012a`, whose work is Alpha's.
				expect(citing2012('felsenthal-2012a', 'felsenthal-2012c')).toEqual([
					`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. That work is "felsenthal-2012b" now, since the letter after its year moved, so cite "felsenthal-2012b" instead. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
				]);
				expect(citing2012('felsenthal-2012b', 'felsenthal-2012c')).toEqual([]);
			});

			it.each([
				['in docs/', guide, 'Guide'],
				['in docs/methods/', 'docs/methods/families/plurality.md', 'Plurality voting'],
			])('reports a page %s that still links to the identifier', (_, file, title) => {
				const page = linking(title, 'felsenthal-2012b');
				const base = mainWith({ [file]: page });
				expect(
					moved(['felsenthal-2012a', 'felsenthal-2012c'], { [file]: page }, base),
				).toEqual([
					`${file} links to the reference "felsenthal-2012b", as it did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
				]);
				const followed = { [file]: linking(title, 'felsenthal-2012c') };
				expect(moved(['felsenthal-2012a', 'felsenthal-2012c'], followed, base)).toEqual([]);
			});

			it('reports an explanatory section of a merged spec version that still links to the identifier', () => {
				const page = citingPage
					.replace('#felsenthal-2012', '#felsenthal-2012a')
					.replace('#tideman-1995', '#felsenthal-2012b');
				const base = mainWith({ [specFile]: page });
				expect(
					moved(['felsenthal-2012a', 'felsenthal-2012c'], { [specFile]: page }, base),
				).toEqual([
					`${specFile} links to the reference "felsenthal-2012b", as it did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
				]);
			});

			it('accepts a page the main branch didn’t have that links to the identifier, for the new work', () => {
				const files = { [guide]: linking('Guide', 'felsenthal-2012b') };
				expect(moved(['felsenthal-2012a', 'felsenthal-2012c'], files)).toEqual([]);
			});

			it('reads a catalogue entry on the main branch whatever its shape', () => {
				const older = JSON.stringify({
					...plurality,
					proportional: 'none',
					criteria: [
						{ sources: [{ reference: 7 }, { reference: 'felsenthal-2012b' }] },
						'none',
					],
				});
				const base = mainWith({ [method]: older });
				expect(moved(['felsenthal-2012a', 'felsenthal-2012b'], {}, base)).toEqual([
					`${method}: file/criteria/0/sources/1/reference cites the reference "felsenthal-2012b", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012b" named another work. ${advice}`,
				]);
			});

			it('leaves an identifier that’s no longer listed to the check that what an entry cites exists', () => {
				// Charlie is removed, so Alpha needs no letter, and neither identifier is listed.
				const works = withWorks(
					[{ ...felsenthal, title: 'Alpha' }],
					citing('felsenthal-2012'),
				);
				const files = { ...works, ...entries(['felsenthal-2012', 'felsenthal-2012b']) };
				expect(changed(files, linkedPages, mainWith())).toEqual([
					`${method}: file/criteria/0/sources/1/reference names "felsenthal-2012b", which ${referencesFile} doesn't list.`,
				]);
			});

			it('compares no place that’s gone, or that the main branch lists but can’t read', () => {
				const page = linking('Gone', 'felsenthal-2012b');
				const criterion = {
					...plurality.criteria[0],
					sources: sourcesCiting(['felsenthal-2012b']),
				};
				const gone = {
					'docs/gone.md': page,
					'docs/methods/specs/gone/method.json': JSON.stringify({
						...plurality,
						criteria: [criterion],
					}),
				};
				const main = mainWith(gone);
				const unread = ['docs/unread.md', 'docs/methods/specs/unread/method.json'];
				const base = {
					files: [...main.files, ...unread],
					read: (file: string) => main.read(file),
				};
				expect(moved(['felsenthal-2012a', 'felsenthal-2012c'], {}, base)).toEqual([]);
			});

			describe('a reference whose entry changes as the letters move', () => {
				// The URL a corrected work has.
				const correction = { url: 'https://example.invalid/corrected' };
				// What the check says after the works it lists.
				const rule = `the works by the same authors in the same year, while adding or removing one of them, so their citations can't follow them by their entries. Change a reference's entry in one branch, and add or remove another work by the same authors in the same year in another (docs/methods/README.md, "References").`;

				// The violations once works with the titles `after` replace those with the titles `then` on the main branch, each lettered by `works`, with the one titled `corrected` corrected. Plurality's catalogue entry cites each of them, and its spec version's page cites the first from its normative section.
				function replaced(
					works: (...titles: string[]) => readonly Reference[],
					then: readonly string[],
					after: readonly string[],
					corrected?: string,
				): string[] {
					const before = works(...then);
					const now = works(...after).map((work) =>
						work.title === corrected ? { ...work, ...correction } : work,
					);
					const page = citing(String(before[0]?.id));
					const base = treeWith({
						...withWorks(before, page),
						...entries(before.map(({ id }) => id)),
					});
					const files = {
						...withWorks(now, page),
						...entries(now.map(({ id }) => id)),
					};
					return changed(files, linkedPages, baseFrom(base));
				}

				it.each([
					['a year', lettered, 'felsenthal-2012'],
					['no date', letteredPages, 'australian-electoral-commission-nd-'],
				])(
					'reports an entry changed as another work by the same authors with %s is added, and not one or the other alone',
					(_, works, stem) => {
						const three = ['a', 'b', 'c']
							.map((letter) => `"${stem}${letter}"`)
							.join(', ');
						const corrected = replaced(
							works,
							['Alpha', 'Charlie'],
							['Alpha', 'Bravo', 'Charlie'],
							'Charlie',
						);
						expect(corrected).toEqual([
							`${referencesFile} has changed an entry among ${three}, ${rule}`,
						]);
						expect(
							replaced(works, ['Alpha', 'Charlie'], ['Alpha', 'Charlie'], 'Charlie'),
						).toEqual([]);
						expect(
							replaced(works, ['Alpha', 'Charlie'], ['Alpha', 'Bravo', 'Charlie']),
						).toEqual([]);
					},
				);

				it('reports an entry changed as a work is added after it, though its letter stays', () => {
					const three = '"felsenthal-2012a", "felsenthal-2012b", "felsenthal-2012c"';
					expect(
						replaced(
							lettered,
							['Alpha', 'Charlie'],
							['Alpha', 'Charlie', 'Delta'],
							'Alpha',
						),
					).toEqual([`${referencesFile} has changed an entry among ${three}, ${rule}`]);
				});
			});

			describe('once a work is removed, moving the letters back', () => {
				// Alpha, Bravo and Charlie on the main branch, and once Alpha is removed, when Bravo is `felsenthal-2012a` and Charlie `felsenthal-2012b`.
				const then = lettered('Alpha', 'Bravo', 'Charlie');
				const after = lettered('Bravo', 'Charlie');

				// The main branch, with Plurality's catalogue entry citing these references, and its spec version's page citing Charlie from its normative section.
				function mainCiting(...ids: string[]): BaseFiles {
					const works = withWorks(then, citing('felsenthal-2012c'));
					return baseFrom(treeWith({ ...works, ...entries(ids) }));
				}

				// The violations once Alpha is removed, with Plurality's catalogue entry citing these references, and its spec version's page following Charlie.
				function removed(base: BaseFiles, ...ids: string[]): string[] {
					const works = withWorks(after, citing('felsenthal-2012b'));
					const senateCites = ['tideman-1995', 'felsenthal-2012a', 'felsenthal-2012b'];
					return changed({ ...works, ...entries(ids, senateCites) }, linkedPages, base);
				}

				it('reports an entry that still cites the removed work’s identifier, which no reference has the entry of', () => {
					expect(removed(mainCiting('felsenthal-2012a'), 'felsenthal-2012a')).toEqual([
						`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
					]);
				});

				it('accepts an entry whose citation of the identifier follows another work to it', () => {
					const base = mainCiting('felsenthal-2012a', 'felsenthal-2012b');
					expect(removed(base, 'felsenthal-2012a')).toEqual([]);
				});

				it('reports an entry left as it was, at the removed work’s identifier', () => {
					const base = mainCiting('felsenthal-2012a', 'felsenthal-2012b');
					expect(removed(base, 'felsenthal-2012a', 'felsenthal-2012b')).toEqual([
						`${method}: file/criteria/0/sources/0/reference cites the reference "felsenthal-2012a", as the catalogue entry did where the branch left the main branch, when "felsenthal-2012a" named another work. No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone. To cite the work that's "felsenthal-2012a" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`,
					]);
				});
			});
		});
	});
});

describe('normativeSections', () => {
	it('lists the sections that aren’t explanatory, by their headings', () => {
		const page = [
			'# Tie-break framework, version 1',
			'',
			'## About',
			'',
			'_This section is explanatory._',
			'',
			'### History',
			'',
			'## The seed',
			'',
			'### Why',
			'',
			'_This section is explanatory._',
			'',
			'### `Bytes`',
		].join('\n');
		expect(
			normativeSections('docs/methods/tie-breaks/1.md', page).map(({ heading }) => heading),
		).toEqual(['The seed', 'Bytes']);
	});
});

const pageFile = 'docs/methods/tie-breaks/1.md';
const merged =
	'# Tie-break framework, version 1\n\n## The seed\n\n32 bytes.\n\n## The lot order\n\nBy hash.';
const rule =
	'A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").';

describe('unchangedViolations', () => {
	it.each([
		['the same page', merged],
		['a new title', merged.replace('# Tie-break framework', '# Ties')],
		['an explanatory section added', `${merged}\n\n## About\n\n_This section is explanatory._`],
	])('accepts %s', (_, page) => {
		expect(unchangedViolations(pageFile, merged, page)).toEqual([]);
	});

	it.each([
		[
			'a changed section',
			merged.replace('By hash', 'By name'),
			`${pageFile}'s normative section "The lot order" has changed since it was merged.`,
		],
		[
			'a section marked explanatory',
			merged.replace('32 bytes.', '_This section is explanatory._\n\n32 bytes.'),
			`${pageFile} no longer has the normative section "The seed", which it had when it was merged.`,
		],
		[
			'a section removed',
			merged.replace('\n\n## The lot order\n\nBy hash.', ''),
			`${pageFile} no longer has the normative section "The lot order", which it had when it was merged.`,
		],
		[
			'a section added',
			`${merged}\n\n## The engine\n\nIt gets the order.`,
			`${pageFile} has a normative section, "The engine", that it didn't have when it was merged.`,
		],
	])('reports %s, once', (_, page, change) => {
		expect(unchangedViolations(pageFile, merged, page)).toEqual([`${change} ${rule}`]);
	});

	it.each([
		[
			'a section added between two',
			merged.replace(
				'## The lot order',
				'## The engine\n\nIt gets the order.\n\n## The lot order',
			),
			`${pageFile} has a normative section, "The engine", that it didn't have when it was merged.`,
		],
		[
			'the first of two sections removed',
			merged.replace('## The seed\n\n32 bytes.\n\n', ''),
			`${pageFile} no longer has the normative section "The seed", which it had when it was merged.`,
		],
	])('names the right section for %s', (_, page, change) => {
		expect(unchangedViolations(pageFile, merged, page)).toEqual([`${change} ${rule}`]);
	});

	it('reads CRLF line endings as LF, and leaves HTML comments out', () => {
		const coded = `${merged}\n\n\`\`\`text\none\ntwo\n\`\`\``;
		expect(unchangedViolations(pageFile, coded, coded.replaceAll('\n', '\r\n'))).toEqual([]);
		const commented = merged
			.replace('32 bytes.', '<!-- cspell:ignore foo -->\n\n32 bytes.')
			.replace('By hash.', 'By <!-- a note --> hash.');
		expect(unchangedViolations(pageFile, merged, commented)).toEqual([]);
	});

	it('reports a file that’s gone', () => {
		expect(unchangedViolations(pageFile, merged, undefined)).toEqual([
			`${pageFile} is gone, though it was merged. A version's files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").`,
		]);
	});

	it.each([
		['the same values', '{ "a": [1, 2] }', '{\n\t"a": [1, 2]\n}', []],
		['other values', '{ "a": [1, 2] }', '{ "a": [2, 1] }', ['changed']],
		['the same text that isn’t JSON', '{', '{', []],
		['JSON where there wasn’t', '{', '{}', ['changed']],
		['text that isn’t JSON where there was', '{}', '{', ['changed']],
	])('compares JSON by its values: %s', (_, before, after, expected) => {
		expect(unchangedViolations('docs/methods/ballot-types/1.json', before, after)).toEqual(
			expected.map(
				() =>
					'docs/methods/ballot-types/1.json has changed since it was merged. A version\'s JSON never changes: a change is a new version (docs/methods/README.md, "What never changes").',
			),
		);
	});
});

const stays =
	'A merged scenario stays, with the same ballot sets, since lessons link to it and quote its numbers: other ballots make another scenario (docs/methods/README.md, "A scenario").';

describe('once a scenario is merged', () => {
	const file = scenarioFile;
	// The pages that the other checks look for there, neither of which it has.
	const absent = new Set(['docs/methods/datasets.md', 'docs/methods/references.json']);
	const base: BaseFiles = {
		files: [file, 'docs/methods/criteria.md', 'docs/methods/scenarios.md'],
		read: (each) => {
			if (absent.has(each)) {
				return;
			}
			return each === file ? JSON.stringify(scenario) : expect.fail(each);
		},
	};

	// The violations in a repository with these files, against this main branch: today's in the scenarios, then what's changed since.
	function violations(files: FileTexts, before: BaseFiles): string[] {
		const now = filesFrom(scenarioTreeWith(files), [], before);
		return [...scenariosViolations(now), ...mergedViolations(now)];
	}

	const since = (value: unknown) => violations({ [file]: JSON.stringify(value) }, base);

	it('accepts a correction to anything but its ballot sets’ ballots, and another ballot set', () => {
		const corrected = {
			...ranked,
			description: 'All ballots.',
			counts: [ranked.counts[0]],
		};
		const another = { ...ranked, id: 'another' };
		expect(since({ ...scenario, name: 'Spoilers', ballotSets: [another, corrected] })).toEqual(
			[],
		);
	});

	it('reports one that’s gone', () => {
		expect(violations({}, base)).toEqual([`${file} is gone, though it was merged. ${stays}`]);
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
});
