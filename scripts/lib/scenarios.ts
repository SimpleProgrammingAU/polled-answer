// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The scenarios in docs/methods/scenarios/ (docs/methods/README.md, "A scenario"): the rules `pnpm check:methods` holds them to, and the list the API serves. Whether each shows what it says it shows is for scripts/scenarios.spec.ts, which counts them.

import path from 'node:path';

import {
	identifierPattern,
	readScenarioFile,
	type ScenarioBallotSet,
	type ScenarioFile,
} from '../../packages/api/src/method-files.ts';
import type { StoredScenario } from '../../packages/api/src/scenario.ts';
import { fieldsIn, fieldsOf, itemsIn } from './json.ts';
import { headingsIn, parseMarkdown } from './markdown.ts';
import {
	datasetsFile,
	referencesFile,
	scenariosDirectory,
	specsDirectory,
	type MethodsFiles,
} from './methods.ts';
import { jsonIn, sourceWriter, type ServedFile, type SourceFiles } from './served-files.ts';

// A scenario's file: its identifier, in lowercase kebab-case, then `.json`.
const scenarioFileName = new RegExp(String.raw`${identifierPattern.slice(0, -1)}\.json$`, 'v');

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
Checks the scenarios in docs/methods/scenarios/ (docs/methods/README.md, "A scenario"). The directory holds only each scenario's `<scenario>.json`, named for its identifier in lowercase kebab-case, which `readScenarioFile` finds nothing wrong with. The references, the golden dataset and the spec versions it names exist, and each of its ballot sets is counted under voting methods that count one ballot type. What never changes once a scenario is merged is in scripts/lib/merged.ts.
@param files - The files the check reads.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const none = new Map<string, string>();
const list = () => [{ name: 'Spoiler.json', isFile: () => true }];
const violations = scenariosViolations({ list, read: (file) => none.get(file), pages: [], root: process.cwd() }); // ["docs/methods/scenarios/Spoiler.json isn't a scenario. docs/methods/scenarios holds only each scenario's JSON, named for its identifier in lowercase kebab-case."]
```
*/
export function scenariosViolations(files: MethodsFiles): string[] {
	const { references } = fieldsOf(files.read(referencesFile) ?? '');
	const headings = headingsIn(parseMarkdown(files.read(datasetsFile) ?? '', datasetsFile));
	const existing: Existing = {
		references: new Set(itemsIn(references).map((reference) => fieldsIn(reference).id)),
		datasets: new Set(headings.filter(({ depth }) => depth === 2).map(({ id }) => id)),
	};
	return files.list(scenariosDirectory).flatMap(({ name }) => {
		const file = `${scenariosDirectory}/${name}`;
		const json = files.read(file);
		if (json === undefined || !scenarioFileName.test(name)) {
			return [
				`${file} isn't a scenario. ${scenariosDirectory} holds only each scenario's JSON, named for its identifier in lowercase kebab-case.`,
			];
		}
		const { contents: scenario, problems } = readScenarioFile(file, json);
		return problems ?? namedViolations(files, file, scenario, existing);
	});
}

/**
Makes the list of scenarios that the API serves, packages/api/scenarios.json, from docs/methods/scenarios/: each scenario, with its identifier, and its sources written out (docs/methods/README.md, "The scenarios the API serves"). Each different ballot stays written once, so that a change to the file reads as a change to the scenario, and the API writes them all out (packages/api/src/scenario.ts).
@param files - The files in docs/methods/, which `methodsViolations` and {@link scenariosViolations} find nothing wrong with.
@returns The scenarios, in order of their identifiers' UTF-16 code units, which is the same on every machine.
@throws An {@link AssertionError} when a file is missing or has something wrong with it, or names what doesn't exist, or when the Markdown parser fails.
@example
```ts
const book = { id: 'black-1958', type: 'book', authors: [{ family: 'Black' }], year: 1958, title: 'Votes', publisher: 'Springer' };
storedScenarios({ list: () => [], read: () => JSON.stringify({ references: [book] }) }); // []
```
*/
export function storedScenarios(files: SourceFiles): StoredScenario[] {
	const sourcesOf = sourceWriter(files);
	return files
		.list(scenariosDirectory)
		.map(({ name }) => path.posix.basename(name, '.json'))
		.toSorted((one, other) => Number(one > other) - Number(one < other))
		.map((id) => {
			const file = `${scenariosDirectory}/${id}.json`;
			const scenario = jsonIn(files, file, readScenarioFile);
			return { id, ...scenario, sources: sourcesOf(scenario.sources) };
		});
}

/** The scenarios that the API serves. */
export const servedScenarios: ServedFile = {
	path: 'packages/api/scenarios.json',
	script: 'gen:scenarios',
	// With no indent, so that each ballot keeps to a line of its own.
};
