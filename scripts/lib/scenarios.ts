// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The scenarios in docs/methods/scenarios/ (docs/methods/README.md, "A scenario"): the rules `pnpm check:methods` holds them to, and the list the API serves. Whether each shows what it says it shows is for scripts/scenarios.spec.ts, which counts them.

import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import {
	identifierPattern,
	isScenarioFile,
	scenarioFileErrors,
	type ScenarioBallotSet,
	type ScenarioFile,
} from '../../packages/api/src/method-files.ts';
import type { StoredScenario } from '../../packages/api/src/scenario.ts';
import { generatedFileViolations, jsonIn, sourceWriter } from './catalogue.ts';
import { headingsIn, parseMarkdown } from './markdown.ts';
import {
	checkedFile,
	datasetsFile,
	fieldsIn,
	fieldsOf,
	itemsIn,
	referencesFile,
	scenariosDirectory,
	specsDirectory,
	type MethodsFiles,
} from './methods.ts';

/** Where the scenarios that the API serves are, from the repository's root. */
export const scenariosFile = 'packages/api/scenarios.json';

// A scenario's file: its identifier, in lowercase kebab-case, then `.json`.
const scenarioFileName = new RegExp(String.raw`${identifierPattern.slice(0, -1)}\.json$`, 'v');

// The parts of a ballot set that never change once it's merged, with what each is called in a message.
const frozenParts = {
	options: 'options',
	lotOrder: 'lot order',
	ballots: 'ballots',
} as const;

const neverChanges =
	'A merged scenario stays, with the same ballot sets, since lessons link to it and quote its numbers: other ballots make another scenario (docs/methods/README.md, "A scenario")';

/** What exists, for checking what the scenarios name. */
interface Existing {
	/** The references that references.json lists. */
	readonly references: ReadonlySet<unknown>;
	/** The golden datasets that datasets.md describes. */
	readonly datasets: ReadonlySet<string>;
}

/**
Checks the rules a ballot set is counted under: each names a spec version that exists, and they all count the same ballot type, as `POST /compare` requires.
@param files - The files the check reads.
@param at - Where the ballot set is, for the messages: its file, then a JSON Pointer to it.
@param ballotSet - What the scenario holds there.
@returns A message for each problem, or none.
*/
function rulesViolations(files: MethodsFiles, at: string, ballotSet: ScenarioBallotSet): string[] {
	const violations: string[] = [];
	const ballotTypes = new Set<unknown>();
	for (const [index, { rules }] of ballotSet.counts.entries()) {
		const { method, specVersion } = rules;
		const directory = `${specsDirectory}/${method}`;
		if (files.read(`${directory}/${String(specVersion)}.json`) === undefined) {
			violations.push(
				`${at}/counts/${String(index)}/rules names spec version ${String(specVersion)} of "${method}", which isn't in ${specsDirectory}.`,
			);
			continue;
		}
		const entry = files.read(`${directory}/method.json`);
		// A voting method with no catalogue entry is for methodsViolations to report.
		if (entry !== undefined) {
			ballotTypes.add(fieldsOf(entry).ballotType);
		}
	}
	return ballotTypes.size > 1
		? [
				...violations,
				`${at}/counts has voting methods that count different ballot types: ${[...ballotTypes].join(', ')}. One ballot set's ballots have one ballot type.`,
			]
		: violations;
}

/**
Checks what a scenario names: its references, its golden dataset, and the rules its ballot sets are counted under.
@param files - The files the check reads.
@param file - The scenario's path from the repository's root, for the messages.
@param scenario - What the file holds, which has its shape.
@param existing - What exists.
@returns A message for each problem, or none.
*/
function namedViolations(
	files: MethodsFiles,
	file: string,
	scenario: ScenarioFile,
	existing: Existing,
): string[] {
	const { sources, dataset, ballotSets } = scenario;
	const golden = dataset?.goldenDataset;
	return [
		...sources.flatMap(({ reference }, index) => {
			return existing.references.has(reference)
				? []
				: [
						`${file}: file/sources/${String(index)}/reference names "${reference}", which isn't in ${referencesFile}.`,
					];
		}),
		...(golden === undefined || existing.datasets.has(golden)
			? []
			: [
					`${file}: file/dataset/goldenDataset names "${golden}", which has no ## heading in ${datasetsFile}.`,
				]),
		...ballotSets.flatMap((ballotSet, index) =>
			rulesViolations(files, `${file}: file/ballotSets/${String(index)}`, ballotSet),
		),
	];
}

/**
Reads a scenario's ballot sets without its schema, so that one from the main branch that an older schema accepted can still be compared.
@param json - The scenario's text.
@returns Each ballot set's fields, by its identifier.
*/
function ballotSetsIn(json: string): ReadonlyMap<unknown, Readonly<Record<string, unknown>>> {
	return new Map(
		itemsIn(fieldsOf(json).ballotSets).map((each) => {
			const ballotSet = fieldsIn(each);
			return [ballotSet.id, ballotSet];
		}),
	);
}

/**
Checks that a merged scenario still has each of its ballot sets, with the same options, lot order and ballots.
@param file - The scenario's path from the repository's root, for the messages.
@param before - Its text where the branch left the main branch.
@param after - Its text now, or nothing when it's gone.
@returns A message for each change, or none.
*/
function changedViolations(file: string, before: string, after: string | undefined): string[] {
	if (after === undefined) {
		return [`${file} is gone, though it was merged. ${neverChanges}.`];
	}
	const now = ballotSetsIn(after);
	return [...ballotSetsIn(before)].flatMap(([id, was]) => {
		const is = now.get(id);
		if (is === undefined) {
			return [
				`${file} no longer has the ballot set "${String(id)}", which it had when it was merged. ${neverChanges}.`,
			];
		}
		return Object.entries(frozenParts)
			.filter(([part]) => !isDeepStrictEqual(was[part], is[part]))
			.map(
				([, called]) =>
					`${file}'s ballot set "${String(id)}" has changed its ${called} since it was merged. ${neverChanges}.`,
			);
	});
}

/**
Checks that no merged scenario has gone or changed its ballot sets, by comparing each one where the branch left the main branch with what's there now.
@param files - The files the check reads.
@returns A message for each change, and for each scenario that can't be read where the branch left the main branch, or none. When nothing there can be read, `methodsViolations` says why.
*/
function unchangedViolations(files: MethodsFiles): string[] {
	const { base } = files;
	if (typeof base === 'string') {
		return [];
	}
	return base.files
		.filter((file) => path.posix.dirname(file) === scenariosDirectory)
		.flatMap((file) => {
			const before = base.read(file);
			return before === undefined
				? [
						`${file} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
					]
				: changedViolations(file, before, files.read(file));
		});
}

/**
Checks the scenarios in docs/methods/scenarios/ (docs/methods/README.md, "A scenario"). The directory holds only each scenario's `<scenario>.json`, named for its identifier in lowercase kebab-case, which `scenarioFileErrors` accepts. The references, the golden dataset and the spec versions it names exist, and each of its ballot sets is counted under voting methods that count one ballot type. No merged scenario has gone, or changed a ballot set's options, lot order or ballots, since the branch left the main branch.
@param files - The files the check reads.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const base = { files: ['docs/methods/scenarios/spoiler-effect.json'], read: () => '{}' };
const none = new Map<string, string>();
const violations = scenariosViolations({ list: () => [], read: (file) => none.get(file), pages: [], root: process.cwd(), base });
const [gone] = violations; // 'docs/methods/scenarios/spoiler-effect.json is gone, though it was merged. A merged scenario stays, with the same ballot sets, since lessons link to it and quote its numbers: other ballots make another scenario (docs/methods/README.md, "A scenario").'
```
*/
export function scenariosViolations(files: MethodsFiles): string[] {
	const { references } = fieldsOf(files.read(referencesFile) ?? '');
	const headings = headingsIn(parseMarkdown(files.read(datasetsFile) ?? '', datasetsFile));
	const existing: Existing = {
		references: new Set(itemsIn(references).map((reference) => fieldsIn(reference).id)),
		datasets: new Set(headings.filter(({ depth }) => depth === 2).map(({ id }) => id)),
	};
	return [
		...files.list(scenariosDirectory).flatMap(({ name }) => {
			const file = `${scenariosDirectory}/${name}`;
			const json = files.read(file);
			if (json === undefined || !scenarioFileName.test(name)) {
				return [
					`${file} isn't a scenario. ${scenariosDirectory} holds only each scenario's JSON, named for its identifier in lowercase kebab-case.`,
				];
			}
			const checked = checkedFile(file, json, scenarioFileErrors, isScenarioFile);
			return Array.isArray(checked)
				? checked
				: namedViolations(files, file, checked, existing);
		}),
		...unchangedViolations(files),
	];
}

/**
Makes the list of scenarios that the API serves, packages/api/scenarios.json, from docs/methods/scenarios/: each scenario, with its identifier, and its sources written out (docs/methods/README.md, "The scenarios the API serves"). Each different ballot stays written once, so that a change to the file reads as a change to the scenario, and the API writes them all out (packages/api/src/scenario.ts).
@param files - The files in docs/methods/, which `methodsViolations` and {@link scenariosViolations} find nothing wrong with.
@returns The scenarios, in order of their identifiers' UTF-16 code units, which is the same on every machine.
@throws An {@link AssertionError} when a file is missing or doesn't have its shape, or names what doesn't exist, or when the Markdown parser fails.
@throws A {@link SyntaxError} when a file isn't JSON.
@example
```ts
const book = { id: 'black-1958', type: 'book', authors: [{ family: 'Black' }], year: 1958, title: 'Votes', publisher: 'Springer' };
storedScenarios({ list: () => [], read: () => JSON.stringify({ references: [book] }) }); // []
```
*/
export function storedScenarios(files: Pick<MethodsFiles, 'list' | 'read'>): StoredScenario[] {
	const sourcesOf = sourceWriter(files);
	return files
		.list(scenariosDirectory)
		.map(({ name }) => path.posix.basename(name, '.json'))
		.toSorted((one, other) => Number(one > other) - Number(one < other))
		.map((id) => {
			const file = `${scenariosDirectory}/${id}.json`;
			const scenario = jsonIn(files, file, isScenarioFile);
			return { id, ...scenario, sources: sourcesOf(scenario.sources) };
		});
}

/**
Checks that packages/api/scenarios.json, which the API serves, holds what {@link storedScenarios} makes from docs/methods/scenarios/.
@param files - The repository's files, whose docs/methods/ `methodsViolations` and {@link scenariosViolations} find nothing wrong with.
@returns A message when the file is missing or holds anything else, or none.
@throws An {@link AssertionError} when a file in docs/methods/ is missing or doesn't have its shape, or names what doesn't exist, or when the Markdown parser fails.
@throws A {@link SyntaxError} when a file in docs/methods/ isn't JSON.
@example
```ts
const files = new Map<string, string>();
storedScenariosViolations({ list: () => [], read: (file) => files.get(file) }); // ['packages/api/scenarios.json is missing. Run pnpm gen:scenarios to write it from docs/methods/.']
```
*/
export function storedScenariosViolations(files: Pick<MethodsFiles, 'list' | 'read'>): string[] {
	return generatedFileViolations(
		files,
		scenariosFile,
		() => storedScenarios(files),
		'gen:scenarios',
	);
}
