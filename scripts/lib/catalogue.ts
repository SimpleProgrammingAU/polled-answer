// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

import type {
	CatalogueMethod,
	CatalogueSpecVersion,
	Source,
} from '../../packages/api/src/catalogue.ts';
import {
	isBallotTypesFile,
	isCatalogueEntry,
	isFamilyFile,
	isReferencesFile,
	isSpecVersionFile,
	type BallotType,
	type BallotTypesFile,
	type Citation,
} from '../../packages/api/src/method-files.ts';
import { headingsIn, parseMarkdown } from './markdown.ts';
import {
	ballotTypesDirectory,
	criteriaFile,
	familiesDirectory,
	referencesFile,
	specsDirectory,
	type MethodsFiles,
} from './methods.ts';
import { plainReferences, referenceUrl } from './references.ts';
import { parsed, versionFileName } from './versioned-pages.ts';

/** Where the method catalogue that the API serves is, from the repository's root. */
export const catalogueFile = 'packages/api/catalogue.json';

/** What the catalogue is made from: the files in docs/methods/. */
type Files = Pick<MethodsFiles, 'list' | 'read'>;

/**
Reads a file that has to be there.
@param files - The files in docs/methods/.
@param file - Its path from the repository's root.
@returns Its text.
@throws An {@link AssertionError} when there's no such file.
*/
function textIn(files: Files, file: string): string {
	const text = files.read(file);
	assert.ok(text !== undefined, `${file} is missing.`);
	return text;
}

/**
Reads a JSON file that has to have its schema's shape.
@typeParam Value - What the file holds.
@param files - The files in docs/methods/.
@param file - Its path from the repository's root.
@param hasShape - The schema's function that says whether contents have the file's shape.
@returns What it holds.
@throws An {@link AssertionError} when there's no such file, or it doesn't have the shape.
@throws A {@link SyntaxError} when it isn't JSON.
@example
```ts
const isNamed = (value: unknown): value is { name: string } => value !== null;
jsonIn({ list: () => [], read: () => '{ "name": "STV" }' }, 'docs/methods/families/stv.json', isNamed); // { name: 'STV' }
```
*/
export function jsonIn<Value>(
	files: Files,
	file: string,
	hasShape: (value: unknown) => value is Value,
): Value {
	const value: unknown = JSON.parse(textIn(files, file));
	assert.ok(hasShape(value), `${file} doesn't have its schema's shape.`);
	return value;
}

/**
Finds what an identifier names.
@typeParam Value - What's named.
@param known - Everything of its kind, by identifier.
@param id - The identifier.
@returns What it names.
@throws An {@link AssertionError} when it names nothing.
*/
function namedBy<Value>(known: ReadonlyMap<string, Value>, id: string): Value {
	const found = known.get(id);
	assert.ok(found !== undefined, `Nothing in docs/methods/ is named "${id}".`);
	return found;
}

/**
Reads each version's JSON in a directory of versioned pages.
@typeParam Value - What each holds.
@param files - The files in docs/methods/.
@param directory - The directory's path from the repository's root.
@param hasShape - The schema's function that says whether contents have the files' shape.
@returns Each version's number and what its JSON holds, the oldest first.
@throws An {@link AssertionError} when one doesn't have the shape.
@throws A {@link SyntaxError} when one isn't JSON.
*/
function versionsIn<Value>(
	files: Files,
	directory: string,
	hasShape: (value: unknown) => value is Value,
): (readonly [version: number, value: Value])[] {
	return files
		.list(directory)
		.flatMap(({ name }) => {
			const named = versionFileName(name);
			return named?.extension === 'json' ? [named.version] : [];
		})
		.toSorted((one, other) => one - other)
		.map((version) => {
			const file = `${directory}/${String(version)}.json`;
			return [version, jsonIn(files, file, hasShape)] as const;
		});
}

/**
Makes the function that writes out citations from the reference list.
@param files - The files in docs/methods/.
@returns A function that gives each citation its reference in APA 7 style, as plain text, with where to read it, and throws an {@link AssertionError} for a reference that isn't in the list.
@throws An {@link AssertionError} when the list is missing or doesn't have its shape, or when the Markdown parser fails.
@throws A {@link SyntaxError} when the list isn't JSON.
@example
```ts
const book = { id: 'black-1958', type: 'book', authors: [{ family: 'Black' }], year: 1958, title: 'Votes', publisher: 'Springer' };
const sourcesOf = sourceWriter({ list: () => [], read: () => JSON.stringify({ references: [book] }) });
sourcesOf([{ reference: 'black-1958', at: 'p. 57' }]); // [{ id: 'black-1958', citation: 'Black. (1958). Votes. Springer.', at: 'p. 57' }]
```
*/
export function sourceWriter(files: Files): (cited: readonly Citation[]) => Source[] {
	const list = jsonIn(files, referencesFile, isReferencesFile);
	const citations = plainReferences(list);
	const references = new Map(list.references.map((reference) => [reference.id, reference]));
	return (cited) => {
		return cited.map(({ reference: id, at }) => {
			const url = referenceUrl(namedBy(references, id));
			return {
				id,
				citation: namedBy(citations, id),
				...(url !== undefined && { url }),
				...(at !== undefined && { at }),
			};
		});
	};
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
@throws An {@link AssertionError} when a file is missing or doesn't have its shape, or names what doesn't exist.
@throws A {@link SyntaxError} when a file isn't JSON.
*/
function specVersionsOf(
	files: Files,
	method: string,
	ballotTypeId: string,
	ballotTypes: ReadonlyMap<number, BallotTypesFile>,
): CatalogueSpecVersion[] {
	return versionsIn(files, `${specsDirectory}/${method}`, isSpecVersionFile).map(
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
@throws An {@link AssertionError} when a file is missing or doesn't have its shape, or names what doesn't exist, or when the Markdown parser fails.
@throws A {@link SyntaxError} when a file isn't JSON.
@example
```ts
const book = { id: 'black-1958', type: 'book', authors: [{ family: 'Black' }], year: 1958, title: 'Votes', publisher: 'Springer' };
const files = new Map([['docs/methods/references.json', JSON.stringify({ references: [book] })], ['docs/methods/criteria.md', '# Voting criteria']]);
methodCatalogue({ list: () => [], read: (file) => files.get(file) }); // []
```
*/
export function methodCatalogue(files: Files): CatalogueMethod[] {
	const ballotTypes = new Map(versionsIn(files, ballotTypesDirectory, isBallotTypesFile));
	const criteria = criterionNames(textIn(files, criteriaFile));
	const sourcesOf = sourceWriter(files);
	return files
		.list(specsDirectory)
		.map(({ name }) => name)
		.toSorted((one, other) => Number(one > other) - Number(one < other))
		.map((id) => {
			const file = `${specsDirectory}/${id}/method.json`;
			const entry = jsonIn(files, file, isCatalogueEntry);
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
				family: { id: entry.family, name: jsonIn(files, familyFile, isFamilyFile).name },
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

/**
Checks that a JSON file that the API serves holds what's made from docs/methods/.
@param files - The repository's files.
@param file - The generated file's path from the repository's root.
@param made - Makes what it should hold, which is made only when there's a file to compare with it.
@param script - The script in package.json that writes it, such as `gen:catalogue`.
@returns A message when the file is missing or holds anything else, or none.
@throws An {@link Error} of whatever kind making what it should hold does.
@example
```ts
const files = { list: () => [], read: () => '[]' };
generatedFileViolations(files, 'packages/api/catalogue.json', () => [], 'gen:catalogue'); // []
```
*/
export function generatedFileViolations(
	files: Files,
	file: string,
	made: () => unknown,
	script: string,
): string[] {
	const text = files.read(file);
	if (text === undefined) {
		return [`${file} is missing. Run pnpm ${script} to write it from docs/methods/.`];
	}
	return isDeepStrictEqual(parsed(text), made())
		? []
		: [
				`${file} isn't what docs/methods/ gives. Run pnpm ${script} to write it again, and change the files in docs/methods/ rather than it.`,
			];
}

/**
Checks that packages/api/catalogue.json, which the API serves, holds what {@link methodCatalogue} makes from docs/methods/.
@param files - The repository's files, whose docs/methods/ `methodsViolations` finds nothing wrong with.
@returns A message when the file is missing or holds anything else, or none.
@throws An {@link AssertionError} when a file in docs/methods/ is missing or doesn't have its shape, or names what doesn't exist, or when the Markdown parser fails.
@throws A {@link SyntaxError} when a file in docs/methods/ isn't JSON.
@example
```ts
const files = new Map([['docs/methods/criteria.md', '# Voting criteria']]);
catalogueViolations({ list: () => [], read: (file) => files.get(file) }); // ['packages/api/catalogue.json is missing. Run pnpm gen:catalogue to write it from docs/methods/.']
```
*/
export function catalogueViolations(files: Files): string[] {
	return generatedFileViolations(
		files,
		catalogueFile,
		() => methodCatalogue(files),
		'gen:catalogue',
	);
}
