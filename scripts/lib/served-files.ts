// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the JSON files that the API serves from docs/methods/ share, the method catalogue (catalogue.ts) and the scenarios (scenarios.ts): reading what they're made from, writing sources out, and checking that each is current.

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

import type { Source } from '../../packages/api/src/catalogue.ts';
import { isReferencesFile, type Citation } from '../../packages/api/src/method-files.ts';
import { referencesFile, type MethodsFiles } from './methods.ts';
import { plainReferences, referenceUrl } from './references.ts';
import { parsed } from './versioned-pages.ts';

/** What the files that the API serves are made from: the files in docs/methods/. */
export type SourceFiles = Pick<MethodsFiles, 'list' | 'read'>;

/** A JSON file that the API serves, made from docs/methods/. */
export interface ServedFile {
	/** Its path from the repository's root. */
	readonly path: string;
	/** The script in package.json that writes it, such as `gen:catalogue`. */
	readonly script: string;
	/** Makes what it holds, throwing when something in docs/methods/ is missing or breaks its rules. */
	readonly make: (files: SourceFiles) => unknown;
	/** What each level is indented by, so that Prettier keeps each field on a line of its own. Left out to write it on one line, which Prettier breaks only where it's too long. */
	readonly indent?: string;
}

/**
Reads a file that has to be there.
@param files - The files in docs/methods/.
@param file - Its path from the repository's root.
@returns Its text.
@throws An {@link AssertionError} when there's no such file.
@example
```ts
textIn({ list: () => [], read: () => '# Voting criteria' }, 'docs/methods/criteria.md'); // '# Voting criteria'
```
*/
export function textIn(files: SourceFiles, file: string): string {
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
	files: SourceFiles,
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
@example
```ts
namedBy(new Map([['stv', 'Single transferable vote']]), 'stv'); // 'Single transferable vote'
```
*/
export function namedBy<Value>(known: ReadonlyMap<string, Value>, id: string): Value {
	const found = known.get(id);
	assert.ok(found !== undefined, `Nothing in docs/methods/ is named "${id}".`);
	return found;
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
export function sourceWriter(files: SourceFiles): (cited: readonly Citation[]) => Source[] {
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
Checks that a file that the API serves holds what's made from docs/methods/.
@param files - The repository's files, whose docs/methods/ `methodsViolations` and `scenariosViolations` find nothing wrong with.
@param served - The file to check, with what makes it.
@returns A message when the file is missing or holds anything else, or none.
@throws An {@link Error} of whatever kind making what it should hold does. Nothing is made when the file is missing.
@example
```ts
const served = { path: 'packages/api/catalogue.json', script: 'gen:catalogue', make: () => [] };
servedFileViolations({ list: () => [], read: () => '[]' }, served); // []
```
*/
export function servedFileViolations(files: SourceFiles, served: ServedFile): string[] {
	const text = files.read(served.path);
	if (text === undefined) {
		return [
			`${served.path} is missing. Run pnpm ${served.script} to write it from docs/methods/.`,
		];
	}
	return isDeepStrictEqual(parsed(text), served.make(files))
		? []
		: [
				`${served.path} isn't what docs/methods/ gives. Run pnpm ${served.script} to write it again, and change the files in docs/methods/ rather than it.`,
			];
}
