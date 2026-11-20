// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { isDeepStrictEqual } from 'node:util';

import type { Heading } from 'mdast';

import {
	ballotTypesFileErrors,
	isBallotTypesFile,
	type BallotType,
	type BallotTypesFile,
} from '../../packages/api/src/method-files.ts';
import { parseMarkdown, writtenText } from './markdown.ts';

/** An entry in a directory, as `readdirSync` gives it with `withFileTypes`. */
export interface DirectoryEntry {
	/** Its name, without the directory's path. */
	readonly name: string;
	/**
	Whether it's a file, rather than a directory or anything else.
	@returns Whether it's a file.
	*/
	isFile(): boolean;
}

// A version's file, `<n>.json` or `<n>.md`, where `n` is a whole number from 1 without leading zeros.
const versionFile = /^(?<version>[1-9]\d*)\.(?:json|md)$/v;

/**
Lists names in quotes, for a message.
@param names - The names, in order.
@returns Each name in double quotes, separated by commas.
*/
function quoted(names: readonly string[]): string {
	return names.map((name) => `"${name}"`).join(', ');
}

/**
Reads a version's JSON file and checks it.
@param file - The file's path from the repository's root, for the messages.
@param json - The file's text.
@returns The file's contents, when nothing is wrong with them, or a message for each problem.
*/
function checkedFile(file: string, json: string): BallotTypesFile | string[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch (error) {
		return [`${file} isn't valid JSON: ${String(error)}`];
	}
	const errors = ballotTypesFileErrors(parsed);
	return errors.length === 0 && isBallotTypesFile(parsed)
		? parsed
		: errors.map((error) => `${file}: ${error}`);
}

/**
Checks that a version's page has a `##` heading for each of its ballot types, whose text is exactly the ballot type's name, in the order the JSON lists them.
@param file - The JSON file's path from the repository's root, for the messages.
@param pageFile - The page's path from the repository's root.
@param page - The page's text.
@param ballotTypes - The ballot types, as the JSON lists them.
@returns A message for each ballot type without a heading, and one when the order differs, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function headingViolations(
	file: string,
	pageFile: string,
	page: string,
	ballotTypes: readonly BallotType[],
): string[] {
	const headings = parseMarkdown(page, pageFile)
		.children.filter((node): node is Heading => node.type === 'heading' && node.depth === 2)
		.map((heading) => writtenText(heading, page));
	const missing = ballotTypes
		.filter(({ name }) => !headings.includes(name))
		.map(
			({ id, name }) =>
				`${pageFile} has no ## heading for ${id}, whose name is "${name}". Each ballot type's heading is its name.`,
		);
	const names = ballotTypes.map(({ name }) => name).filter((name) => headings.includes(name));
	const inPageOrder = headings.filter((heading) => names.includes(heading));
	return isDeepStrictEqual(inPageOrder, names)
		? missing
		: [
				...missing,
				`${pageFile} has the ballot types' headings in the order ${quoted(inPageOrder)}, but ${file} lists them as ${quoted(names)}. The page follows the JSON's order.`,
			];
}

/**
Checks a version of the ballot types (docs/methods/README.md, "What each file holds"). It has both its files: `<n>.json`, which is JSON that {@link ballotTypesFileErrors} accepts, and its page, `<n>.md`. The page has a `##` heading for each ballot type, whose text is exactly the ballot type's name, in the order the JSON lists them.
@param directory - The ballot types' directory, from the repository's root: `docs/methods/ballot-types`.
@param version - The version, as its files are named, such as `1`.
@param json - The text of `<n>.json`, or nothing when there's no such file.
@param page - The text of `<n>.md`, or nothing when there's no such file.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@example
```ts
ballotTypesViolations('docs/methods/ballot-types', '1', '{ "parameters": [], "ballotTypes": [{ "id": "ranked", "name": "Ranked", "parameters": [] }] }', '# Ballot types, version 1\n\n## Ranking'); // ['docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.']
```
*/
export function ballotTypesViolations(
	directory: string,
	version: string,
	json: string | undefined,
	page: string | undefined,
): string[] {
	const file = `${directory}/${version}.json`;
	const pageFile = `${directory}/${version}.md`;
	const checked =
		json === undefined
			? [
					`${file} is missing. Each version of the ballot types lists its ballot types there, beside its page.`,
				]
			: checkedFile(file, json);
	if (page === undefined) {
		return [
			...(Array.isArray(checked) ? checked : []),
			`${pageFile} is missing. Each version of the ballot types has a page beside its JSON.`,
		];
	}
	return Array.isArray(checked)
		? checked
		: headingViolations(file, pageFile, page, checked.ballotTypes);
}

/**
Checks the ballot types' directory: each file in it is a version's `<n>.json` or `<n>.md`, and each version passes {@link ballotTypesViolations}. Versions are checked in order.
@param directory - The directory, from the repository's root: `docs/methods/ballot-types`.
@param entries - What's in it.
@param read - Gives the text of a file in it by name, or nothing when there's no such file.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@example
```ts
const files = new Map([['notes.txt', 'Notes.']]);
ballotTypesDirectoryViolations('docs/methods/ballot-types', [{ name: 'notes.txt', isFile: () => true }], (name) => files.get(name)); // ["docs/methods/ballot-types/notes.txt isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1."]
```
*/
export function ballotTypesDirectoryViolations(
	directory: string,
	entries: readonly DirectoryEntry[],
	read: (name: string) => string | undefined,
): string[] {
	const versions = new Set<number>();
	const strays: string[] = [];
	for (const entry of entries) {
		const version = entry.isFile() ? versionFile.exec(entry.name)?.groups?.version : undefined;
		if (version === undefined) {
			strays.push(
				`${directory}/${entry.name} isn't a version's page or JSON. Each version of the ballot types is <n>.md and <n>.json, where n is a whole number from 1.`,
			);
		} else {
			versions.add(Number(version));
		}
	}
	return [
		...strays,
		...[...versions]
			.toSorted((one, other) => one - other)
			.flatMap((version) => {
				const name = String(version);
				return ballotTypesViolations(
					directory,
					name,
					read(`${name}.json`),
					read(`${name}.md`),
				);
			}),
	];
}
