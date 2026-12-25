// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import type { CatalogueMethod, CatalogueSpecVersion } from '../../packages/api/src/catalogue.ts';
import {
	readBallotTypesFile,
	readCatalogueEntry,
	readFamilyFile,
	readSpecVersionFile,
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

/** Something that a page in docs/methods/ is about, or that one of its sections is. */
type Linked = CatalogueMethod['family'];

// Where a person reads this repository's files. It's the main branch, so that a page's corrections reach its readers (docs/methods/README.md, "The catalogue the API serves").
const mainUrl = 'https://github.com/SimpleProgrammingAU/polled-answer/blob/main';

/**
Gives a page's address, once it's sure that the page is there.
@param files - The files in docs/methods/.
@param page - The page's path from the repository's root.
@returns The address, which anyone can open.
@throws An {@link AssertionError} when there's no such page.
*/
function pageUrl(files: SourceFiles, page: string): string {
	textIn(files, page);
	return `${mainUrl}/${page}`;
}

/**
Lists a page's `##` sections.
@param files - The files in docs/methods/.
@param page - The page's path from the repository's root.
@returns Each section's id, its heading's text, and its address, in order.
@throws An {@link AssertionError} when there's no such page, or the Markdown parser fails.
*/
function sectionsOf(files: SourceFiles, page: string): Linked[] {
	const url = pageUrl(files, page);
	return headingsIn(parseMarkdown(textIn(files, page), page))
		.filter(({ depth }) => depth === 2)
		.map(({ id, text }) => ({ id, name: text, url: `${url}#${id}` }));
}

/**
Finds each ballot type's name and section in the newest version that defines it.
@param files - The files in docs/methods/.
@param versions - Each version of the ballot types, the oldest first.
@returns Each ballot type, by its identifier.
@throws An {@link AssertionError} when a version has no page, or its page has no section for one of its ballot types, or when the Markdown parser fails.
*/
function newestBallotTypes(
	files: SourceFiles,
	versions: ReadonlyMap<number, BallotTypesFile>,
): ReadonlyMap<string, Linked> {
	const newest = new Map<string, Linked>();
	for (const [version, { ballotTypes }] of versions) {
		const page = `${ballotTypesDirectory}/${String(version)}.md`;
		const sections = sectionsOf(files, page);
		for (const { id, name } of ballotTypes) {
			const section = sections.find((one) => one.name === name);
			assert.ok(section !== undefined, `${page} has no ## heading "${name}".`);
			newest.set(id, { id, name, url: section.url });
		}
	}
	return newest;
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
			const ballotType = version?.ballotTypes.find(({ id }) => id === ballotTypeId);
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
				url: pageUrl(files, `${specsDirectory}/${method}/${String(specVersion)}.md`),
				parameters: [...left.map((id) => namedBy(defined, id)), ...parameters],
				...(fixedParameters !== undefined && { fixedParameters }),
			};
		},
	);
}

/**
Makes the method catalogue that the API serves, packages/api/catalogue.json, from docs/methods/: each voting method, with its family, ballot type, voting criteria and sources written out, what a poll sets under each of its spec versions, and where to read about each (docs/methods/README.md, "The catalogue the API serves").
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
	const linkedBallotTypes = newestBallotTypes(files, ballotTypes);
	// A voting criterion's identifier and name are its heading's (docs/methods/README.md, "Identifiers").
	const criteria = new Map(sectionsOf(files, criteriaFile).map((one) => [one.id, one]));
	const sourcesOf = sourceWriter(files);
	return files
		.list(specsDirectory)
		.map(({ name }) => name)
		.toSorted((one, other) => Number(one > other) - Number(one < other))
		.map((id) => {
			const file = `${specsDirectory}/${id}/method.json`;
			const entry = jsonIn(files, file, readCatalogueEntry);
			const familyPath = `${familiesDirectory}/${entry.family}`;
			const ballotType = linkedBallotTypes.get(entry.ballotType);
			assert.ok(ballotType !== undefined, `${file} names a ballot type nothing defines.`);
			const { proportional } = entry;
			return {
				id,
				name: entry.name,
				family: {
					id: entry.family,
					name: jsonIn(files, `${familyPath}.json`, readFamilyFile).name,
					url: pageUrl(files, `${familyPath}.md`),
				},
				ballotType,
				elects: entry.elects,
				...(proportional !== undefined && {
					proportional: {
						value: proportional.value,
						sources: sourcesOf(proportional.sources),
					},
				}),
				criteria: entry.criteria.map(({ criterion, passes, sources }) => {
					return {
						criterion: namedBy(criteria, criterion),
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
	indent: '\t',
};
