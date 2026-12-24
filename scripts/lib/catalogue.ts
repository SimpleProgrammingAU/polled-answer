// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import type { CatalogueMethod, CatalogueSpecVersion } from '../../packages/api/src/catalogue.ts';
import {
	readBallotTypesFile,
	readCatalogueEntry,
	readFamilyFile,
	readSpecVersionFile,
	type BallotType,
	type BallotTypesFile,
	type FileReader,
} from '../../packages/api/src/method-files.ts';
import { headingsIn, parseMarkdown } from './markdown.ts';
import {
	ballotTypesDirectory,
	criteriaFile,
	familiesDirectory,
	specsDirectory,
} from './methods.ts';
import {
	jsonIn,
	namedBy,
	sourceWriter,
	textIn,
	type ServedFile,
	type SourceFiles,
} from './served-files.ts';
import { versionFileName } from './versioned-pages.ts';

/**
Reads each version's JSON in a directory of versioned pages.
@typeParam Contents - What each holds.
@param files - The files in docs/methods/.
@param directory - The directory's path from the repository's root.
@param read - The function that reads the versions' kind of file.
@returns Each version's number and what its JSON holds, the oldest first.
@throws An {@link AssertionError} when one has something wrong with it.
*/
function versionsIn<Contents>(
	files: SourceFiles,
	directory: string,
	read: FileReader<Contents>,
): (readonly [version: number, contents: Contents])[] {
	return files
		.list(directory)
		.flatMap(({ name }) => {
			const named = versionFileName(name);
			return named?.extension === 'json' ? [named.version] : [];
		})
		.toSorted((one, other) => one - other)
		.map((version) => {
			const file = `${directory}/${String(version)}.json`;
			return [version, jsonIn(files, file, read)] as const;
		});
}

/**
Finds a ballot type in a version of the ballot types.
@param version - The version, if there is one.
@param id - The ballot type's identifier.
@returns The ballot type, or nothing when the version doesn't define it.
*/
function ballotTypeIn(version: BallotTypesFile | undefined, id: string): BallotType | undefined {
	return version?.ballotTypes.find((ballotType) => ballotType.id === id);
}

/**
Lists a voting method's spec versions, with what a poll sets under each worked out from its ballot type.
@param files - The files in docs/methods/.
@param method - The voting method's identifier.
@param ballotTypeId - The identifier of the ballot type it counts.
@param ballotTypes - Each version of the ballot types.
@returns Its spec versions, the oldest first, or none.
@throws An {@link AssertionError} when a file is missing or has something wrong with it, or names what doesn't exist.
*/
function specVersionsOf(
	files: SourceFiles,
	method: string,
	ballotTypeId: string,
	ballotTypes: ReadonlyMap<number, BallotTypesFile>,
): CatalogueSpecVersion[] {
	return versionsIn(files, `${specsDirectory}/${method}`, readSpecVersionFile).map(
		([specVersion, { ballotTypesVersion, parameters, fixedParameters }]) => {
			const version = ballotTypes.get(ballotTypesVersion);
			const ballotType = ballotTypeIn(version, ballotTypeId);
			assert.ok(
				version !== undefined && ballotType !== undefined,
				`${method}'s spec version ${String(specVersion)} names version ${String(ballotTypesVersion)} of the ballot types, which doesn't define "${ballotTypeId}".`,
			);
			const defined = new Map(
				version.parameters.map((parameter) => [parameter.id, parameter]),
			);
			const fixed = new Set(Object.keys(fixedParameters ?? {}));
			const left = ballotType.parameters.filter((id) => !fixed.has(id));
			return {
				specVersion,
				parameters: [...left.map((id) => namedBy(defined, id)), ...parameters],
				...(fixedParameters !== undefined && { fixedParameters }),
			};
		},
	);
}

/**
Reads the voting criteria's names from their page, whose `##` headings they are (docs/methods/README.md, "Identifiers").
@param page - The page's text.
@returns Each name, by the voting criterion's identifier.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function criterionNames(page: string): ReadonlyMap<string, string> {
	const headings = headingsIn(parseMarkdown(page, criteriaFile));
	return new Map(headings.filter(({ depth }) => depth === 2).map(({ id, text }) => [id, text]));
}

/**
Makes the method catalogue that the API serves, packages/api/catalogue.json, from docs/methods/: each voting method, with its family, ballot type, voting criteria and sources written out, and what a poll sets under each of its spec versions (docs/methods/README.md, "The catalogue the API serves").
@param files - The files in docs/methods/, which `methodsViolations` finds nothing wrong with.
@returns The voting methods, in order of their identifiers' UTF-16 code units, which is the same on every machine.
@throws An {@link AssertionError} when a file is missing or has something wrong with it, or names what doesn't exist, or when the Markdown parser fails.
@example
```ts
const book = { id: 'black-1958', type: 'book', authors: [{ family: 'Black' }], year: 1958, title: 'Votes', publisher: 'Springer' };
const files = new Map([['docs/methods/references.json', JSON.stringify({ references: [book] })], ['docs/methods/criteria.md', '# Voting criteria']]);
methodCatalogue({ list: () => [], read: (file) => files.get(file) }); // []
```
*/
export function methodCatalogue(files: SourceFiles): CatalogueMethod[] {
	const ballotTypes = new Map(versionsIn(files, ballotTypesDirectory, readBallotTypesFile));
	const criteria = criterionNames(textIn(files, criteriaFile));
	const sourcesOf = sourceWriter(files);
	return files
		.list(specsDirectory)
		.map(({ name }) => name)
		.toSorted((one, other) => Number(one > other) - Number(one < other))
		.map((id) => {
			const file = `${specsDirectory}/${id}/method.json`;
			const entry = jsonIn(files, file, readCatalogueEntry);
			const familyFile = `${familiesDirectory}/${entry.family}.json`;
			// Its name in the newest version that defines it.
			const ballotType = ballotTypes
				.values()
				.map((version) => ballotTypeIn(version, entry.ballotType))
				.toArray()
				.findLast((found) => found !== undefined);
			assert.ok(ballotType !== undefined, `${file} names a ballot type nothing defines.`);
			const { proportional } = entry;
			return {
				id,
				name: entry.name,
				family: { id: entry.family, name: jsonIn(files, familyFile, readFamilyFile).name },
				ballotType: { id: ballotType.id, name: ballotType.name },
				elects: entry.elects,
				...(proportional !== undefined && {
					proportional: {
						value: proportional.value,
						sources: sourcesOf(proportional.sources),
					},
				}),
				criteria: entry.criteria.map(({ criterion, passes, sources }) => {
					return {
						criterion: { id: criterion, name: namedBy(criteria, criterion) },
						passes,
						sources: sourcesOf(sources),
					};
				}),
				specVersions: specVersionsOf(files, id, entry.ballotType, ballotTypes),
			};
		});
}

/** The method catalogue that the API serves. */
export const servedCatalogue: ServedFile = {
	path: 'packages/api/catalogue.json',
	script: 'gen:catalogue',
	make: methodCatalogue,
	indent: '\t',
};
