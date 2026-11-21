// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Heading, Nodes, RootContent } from 'mdast';

import {
	ballotTypesFileErrors,
	catalogueEntryErrors,
	familyFileErrors,
	identifierPattern,
	isBallotTypesFile,
	isCatalogueEntry,
	isFamilyFile,
	isReferencesFile,
	referencesFileErrors,
	type BallotType,
	type CatalogueEntry,
} from '../../packages/api/src/method-files.ts';
import { isAt, linkTarget } from './links.ts';
import { customHeadingId, headingsIn, parseMarkdown, textOf, writtenText } from './markdown.ts';
import { headingIds, referencesPage, repeatedCitations } from './references.ts';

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
Reads a JSON file and checks what it holds against its schema in packages/api/src/method-files.ts.
@typeParam Value - What the file holds when nothing is wrong with it: an object, never an array.
@param file - The file's path from the repository's root, for the messages.
@param json - The file's text.
@param errorsOf - The schema's function that says what's wrong with a file's contents.
@param hasShape - The schema's function that says whether contents have the file's shape.
@returns The file's contents, when nothing is wrong with them, or a message for each problem.
*/
function checkedFile<Value extends object>(
	file: string,
	json: string,
	errorsOf: (value: unknown) => string[],
	hasShape: (value: unknown) => value is Value,
): Value | string[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch (error) {
		return [`${file} isn't valid JSON: ${String(error)}`];
	}
	const errors = errorsOf(parsed);
	return errors.length === 0 && hasShape(parsed)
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
			: checkedFile(file, json, ballotTypesFileErrors, isBallotTypesFile);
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

/** What the check reads: the files in docs/methods/, and the pages in docs/ that may link to the reference list. */
export interface MethodsFiles {
	/**
	Lists what's in a directory.
	@param directory - Its path from the repository's root, such as `docs/methods/families`.
	@returns Its entries, or none when there's no such directory.
	*/
	list(directory: string): readonly DirectoryEntry[];
	/**
	Reads a file.
	@param file - Its path from the repository's root, such as `docs/methods/criteria.md`.
	@returns Its text, or nothing when there's no such file.
	*/
	read(file: string): string | undefined;
	/** The path of every Markdown page in docs/, from the repository's root, with `/` between its parts. */
	readonly pages: readonly string[];
	/** The repository's root, an absolute path, which the pages' links resolve against. */
	readonly root: string;
}

const methodsDirectory = 'docs/methods';
const ballotTypesDirectory = `${methodsDirectory}/ballot-types`;
const familiesDirectory = `${methodsDirectory}/families`;
const specsDirectory = `${methodsDirectory}/specs`;
const criteriaFile = `${methodsDirectory}/criteria.md`;
const referencesFile = `${methodsDirectory}/references.json`;
const referencesPageFile = `${methodsDirectory}/references.md`;

// A lowercase kebab-case identifier, as the schemas' identifiers are.
const kebabCase = new RegExp(identifierPattern, 'v');

// A family's file: its identifier, then `.json` or `.md`.
const familyFile = /^(?<id>.+)\.(?<extension>json|md)$/v;

// A voting criterion's first paragraph, set in emphasis, when it's only for voting methods that elect one, or only for those that elect several (docs/methods/README.md, "A catalogue entry").
const appliesTo = /^For voting methods that elect (?<elects>one|several)\.$/v;

/** What exists, for checking what the catalogue entries name. */
interface Existing {
	/** The families, by identifier, each with the path of its JSON file. */
	readonly families: ReadonlyMap<string, string>;
	/** The ballot types that a version of the ballot types lists, by identifier, each with the parameters it takes there. */
	readonly ballotTypes: ReadonlyMap<string, ReadonlySet<string>>;
	/** The voting criteria that criteria.md defines, by identifier, each with `one` or `several` when it's only for voting methods that elect that many. */
	readonly criteria: ReadonlyMap<string, string | undefined>;
	/** The references that references.json lists, none when there's no such file, or nothing when it has problems of its own, so that citations aren't checked against it. */
	readonly references: ReadonlySet<string> | undefined;
}

/**
Lists every ballot type that a version of the ballot types defines without problems, with the parameters it takes in any of them.
@param files - The files the check reads.
@returns The parameters, by the ballot type's identifier.
*/
function listedBallotTypes(files: MethodsFiles): ReadonlyMap<string, ReadonlySet<string>> {
	const listed = new Map<string, Set<string>>();
	for (const entry of files.list(ballotTypesDirectory)) {
		const json =
			entry.name.endsWith('.json') && versionFile.test(entry.name)
				? files.read(`${ballotTypesDirectory}/${entry.name}`)
				: undefined;
		const checked =
			json === undefined
				? []
				: checkedFile(entry.name, json, ballotTypesFileErrors, isBallotTypesFile);
		const ballotTypes = Array.isArray(checked) ? [] : checked.ballotTypes;
		for (const { id, parameters } of ballotTypes) {
			listed.set(id, (listed.get(id) ?? new Set()).union(new Set(parameters)));
		}
	}
	return listed;
}

/**
Checks that a page's title, its first heading, is a `#` heading whose text is exactly the name its JSON file gives.
@param file - The JSON file's path from the repository's root, for the messages.
@param pageFile - The page's path from the repository's root.
@param page - The page's text.
@param name - The name the JSON file gives.
@returns A message when the title is missing or differs, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function titleViolations(file: string, pageFile: string, page: string, name: string): string[] {
	const first = parseMarkdown(page, pageFile).children.find(
		(node): node is Heading => node.type === 'heading',
	);
	if (first?.depth !== 1) {
		return [
			`${pageFile} has no # title. Its first heading is a # heading whose text is the name ${file} gives, "${name}".`,
		];
	}
	const title = writtenText(first, page);
	return title === name
		? []
		: [
				`${pageFile}'s title is "${title}", but ${file} gives the name "${name}". The title is the name.`,
			];
}

/**
Finds the files that give a name an earlier file gave.
@param named - Each file's path from the repository's root, with the name it gives, in the order they were read.
@param kind - What the files name, in the plural, such as `families`, for the messages.
@returns A message for each file whose name an earlier one gave, or none.
*/
function sharedNameViolations(
	named: readonly (readonly [file: string, name: string])[],
	kind: string,
): string[] {
	return named.flatMap(([file, name], index) => {
		const first = named.findIndex(([, other]) => other === name);
		return first === index
			? []
			: [
					`${file} gives the name "${name}", as ${String(named[first]?.[0])} does. No two ${kind} share a name.`,
				];
	});
}

/**
Checks the families' directory (docs/methods/README.md, "A family page"). Each file in it is a family's `<family>.json` or its page, `<family>.md`, where `<family>` is the family's identifier in lowercase kebab-case, and every family has both. The JSON is a family file that `familyFileErrors` accepts, and the page's title is the name it gives. No two families share a name.
@param files - The files the check reads.
@returns A message for each problem, and the families whose JSON file exists, by identifier, each with that file's path.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function familiesCheck(files: MethodsFiles): {
	readonly violations: string[];
	readonly families: ReadonlyMap<string, string>;
} {
	const violations: string[] = [];
	const found = new Map<string, Set<string>>();
	for (const entry of files.list(familiesDirectory)) {
		const groups = entry.isFile() ? familyFile.exec(entry.name)?.groups : undefined;
		if (groups?.id !== undefined && kebabCase.test(groups.id)) {
			found.set(groups.id, (found.get(groups.id) ?? new Set()).add(String(groups.extension)));
		} else {
			violations.push(
				`${familiesDirectory}/${entry.name} isn't a family's page or JSON. Each family is <family>.md and <family>.json, where <family> is its identifier in lowercase kebab-case.`,
			);
		}
	}
	const families = new Map<string, string>();
	const named: [file: string, name: string][] = [];
	const sorted = found
		.entries()
		.toArray()
		.toSorted(([one], [other]) => Number(one > other) - Number(one < other));
	for (const [id, extensions] of sorted) {
		const file = `${familiesDirectory}/${id}.json`;
		const pageFile = `${familiesDirectory}/${id}.md`;
		const page = extensions.has('md') ? files.read(pageFile) : undefined;
		if (page === undefined) {
			violations.push(`${pageFile} is missing. Each family has a page beside its JSON.`);
		}
		const json = extensions.has('json') ? files.read(file) : undefined;
		if (json === undefined) {
			violations.push(`${file} is missing. Each family's name is there, beside its page.`);
			continue;
		}
		families.set(id, file);
		const checked = checkedFile(file, json, familyFileErrors, isFamilyFile);
		if (Array.isArray(checked)) {
			violations.push(...checked);
			continue;
		}
		if (page !== undefined) {
			violations.push(...titleViolations(file, pageFile, page, checked.name));
		}
		named.push([file, checked.name]);
	}
	return { violations: [...violations, ...sharedNameViolations(named, 'families')], families };
}

/**
Lists a Markdown tree's headings, in the order {@link headingsIn} lists them.
@param node - The tree, or a node in it.
@returns The headings.
*/
function headingNodes(node: Nodes): Heading[] {
	if (node.type === 'heading') {
		return [node];
	}
	return 'children' in node ? node.children.flatMap((child) => headingNodes(child)) : [];
}

/**
Says which voting methods a voting criterion is only for, from its section's first paragraph: `_For voting methods that elect one._` or `_For voting methods that elect several._`, in emphasis and nothing else.
@param node - What follows the criterion's heading, if anything.
@returns `one` or `several`, or nothing when the criterion is for every voting method.
*/
function limitOf(node: RootContent | undefined): string | undefined {
	if (node?.type !== 'paragraph' || node.children.length !== 1) {
		return undefined;
	}
	const [only] = node.children;
	return only?.type === 'emphasis' ? appliesTo.exec(textOf(only))?.groups?.elects : undefined;
}

/**
Checks the voting criteria's page, criteria.md (docs/methods/README.md, "Identifiers"). Each `##` heading on the page is a voting criterion's, and the id GitHub gives it is the criterion's identifier, so it gives itself no `{#id}`, which GitHub doesn't honour. Each identifier is lowercase kebab-case, and no two criteria share a heading. A criterion's first paragraph may keep it for voting methods that elect one, or several.
@param page - The page's text, or nothing when there's no such page.
@returns A message for each problem, and the voting criteria, by identifier, each with `one` or `several` when it's only for voting methods that elect that many.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function criteriaCheck(page: string | undefined): {
	readonly violations: string[];
	readonly criteria: ReadonlyMap<string, string | undefined>;
} {
	const violations: string[] = [];
	const criteria = new Map<string, string | undefined>();
	if (page === undefined) {
		return { violations, criteria };
	}
	const tree = parseMarkdown(page, criteriaFile);
	const ids = headingsIn(tree).map(({ id }) => id);
	const texts = new Set<string>();
	for (const [index, heading] of headingNodes(tree).entries()) {
		const at = tree.children.indexOf(heading);
		if (at === -1 || heading.depth !== 2) {
			continue;
		}
		const text = textOf(heading);
		const id = String(ids[index]);
		if (customHeadingId(text) !== undefined) {
			violations.push(
				`${criteriaFile} has the ## heading "${text}", which gives itself an id with {#…}. GitHub doesn't honour that, so a voting criterion's identifier is the id GitHub gives its heading's words.`,
			);
		} else if (!kebabCase.test(id)) {
			violations.push(
				`${criteriaFile} has the ## heading "${text}", whose id, "${id}", isn't lowercase kebab-case. A voting criterion's identifier is the id GitHub gives its heading, so word the heading to give one.`,
			);
		} else if (texts.has(text)) {
			violations.push(
				`${criteriaFile} has the ## heading "${text}" twice. Each voting criterion has one section.`,
			);
		} else {
			criteria.set(id, limitOf(tree.children[at + 1]));
		}
		texts.add(text);
	}
	return { violations, criteria };
}

/**
Checks the reference list (docs/methods/README.md, "References"): `references.json` is a reference list that `referencesFileErrors` accepts, no two of its references share a heading, and each one's identifier is the id GitHub gives its heading. `references.md` is exactly the page that `pnpm gen:references` writes from it.
@param files - The files the check reads.
@returns A message for each problem, and the references' identifiers: none when the list is missing, or nothing in their place when it has problems.
*/
function referencesCheck(files: MethodsFiles): {
	readonly violations: string[];
	readonly references: ReadonlySet<string> | undefined;
} {
	const json = files.read(referencesFile);
	const page = files.read(referencesPageFile);
	if (json === undefined) {
		return {
			violations:
				page === undefined
					? []
					: [
							`${referencesPageFile} has no ${referencesFile} to be written from. pnpm gen:references writes the page from the list.`,
						],
			references: new Set(),
		};
	}
	const checked = checkedFile(referencesFile, json, referencesFileErrors, isReferencesFile);
	if (Array.isArray(checked)) {
		return { violations: checked, references: undefined };
	}
	const expected = referencesPage(checked);
	const repeated = repeatedCitations(checked).map(
		([citation, ids]) =>
			`${referencesFile} has ${quoted(ids)}, which a heading would each cite as "${citation}". APA tells different authors apart with initials or more of their names, which pnpm gen:references doesn't write yet: add that to scripts/lib/references.ts first.`,
	);
	const ids = headingIds(checked);
	const misnamed = checked.references.flatMap(({ id }, index) => {
		const heading = String(ids.get(id));
		return heading === id
			? []
			: [
					`${referencesFile}: file/references/${String(index)}/id is "${id}", but GitHub gives its heading on ${referencesPageFile} the id "${heading}". A reference's identifier is its heading's id, so that a page can link to it: rename it "${heading}", in every citation too.`,
				];
	});
	const stale =
		page === expected
			? []
			: [
					`${referencesPageFile} isn't the page that ${referencesFile} gives. Run pnpm gen:references to write it again, and change the list rather than the page.`,
				];
	const written =
		page === undefined
			? [
					`${referencesPageFile} is missing. Run pnpm gen:references to write it from ${referencesFile}.`,
				]
			: stale;
	return {
		violations: [...repeated, ...(repeated.length === 0 ? misnamed : []), ...written],
		references: new Set(checked.references.map(({ id }) => id)),
	};
}

/**
Lists each reference a catalogue entry cites, with a JSON Pointer to the citation.
@param entry - The catalogue entry, which has its shape.
@returns The citations, in the file's order.
*/
function citationsOf(
	entry: CatalogueEntry,
): { readonly pointer: string; readonly reference: string }[] {
	const proportional = entry.proportional === undefined ? [] : entry.proportional.sources;
	return [
		...proportional.map(({ reference }, index) => {
			const pointer = `file/proportional/sources/${String(index)}/reference`;
			return { pointer, reference };
		}),
		...entry.criteria.flatMap(({ sources }, criterionIndex) => {
			return sources.map(({ reference }, index) => {
				const pointer = `file/criteria/${String(criterionIndex)}/sources/${String(index)}/reference`;
				return { pointer, reference };
			});
		}),
	];
}

/**
Checks what a catalogue entry names against what exists: its family, its ballot type, each voting criterion and each reference it cites.
@param file - The entry's path from the repository's root, for the messages.
@param entry - The entry, which has its shape.
@param existing - What exists.
@returns A message for each name that names nothing, or none.
*/
function unknownNameViolations(file: string, entry: CatalogueEntry, existing: Existing): string[] {
	const violations: string[] = [];
	if (!existing.families.has(entry.family)) {
		violations.push(
			`${file}: file/family names "${entry.family}", which ${familiesDirectory} has no family for.`,
		);
	}
	if (!existing.ballotTypes.has(entry.ballotType)) {
		violations.push(
			`${file}: file/ballotType names "${entry.ballotType}", which no version of the ballot types lists.`,
		);
	}
	for (const [index, { criterion }] of entry.criteria.entries()) {
		const pointer = `file/criteria/${String(index)}/criterion`;
		if (!existing.criteria.has(criterion)) {
			violations.push(
				`${file}: ${pointer} names "${criterion}", which ${criteriaFile} doesn't define.`,
			);
		}
		const limit = existing.criteria.get(criterion);
		if (limit !== undefined && limit !== entry.elects) {
			violations.push(
				`${file}: ${pointer} names "${criterion}", which ${criteriaFile} keeps for voting methods that elect ${limit}, but this one elects ${entry.elects}.`,
			);
		}
	}
	for (const { pointer, reference } of citationsOf(entry)) {
		if (existing.references?.has(reference) === false) {
			violations.push(
				`${file}: ${pointer} names "${reference}", which ${referencesFile} doesn't list.`,
			);
		}
	}
	return violations;
}

/**
Checks a catalogue entry's expected parameters: until its first spec version, it lists the parameters it's expected to add to its ballot type's, and none is one its ballot type already takes.
@param file - The entry's path from the repository's root, for the messages.
@param entry - The entry, which has its shape.
@param existing - What exists, for its ballot type's parameters.
@returns A message for each problem, or none.
*/
function expectedParameterViolations(
	file: string,
	entry: CatalogueEntry,
	existing: Existing,
): string[] {
	if (entry.expectedParameters === undefined) {
		return [
			`${file}: file/expectedParameters is missing. Until its first spec version, a catalogue entry lists the parameters it's expected to add to its ballot type's, even when there are none.`,
		];
	}
	const taken = existing.ballotTypes.get(entry.ballotType);
	return entry.expectedParameters.flatMap(({ id }, index) => {
		return taken?.has(id) === true
			? [
					`${file}: file/expectedParameters/${String(index)}/id is "${id}", which its ballot type, "${entry.ballotType}", takes already. Expected parameters are those it adds to its ballot type's.`,
				]
			: [];
	});
}

/**
Checks the catalogue: each entry in docs/methods/specs/ is a voting method's directory, named for its identifier in lowercase kebab-case, holding only its catalogue entry, `method.json`, for now. Each entry is one that `catalogueEntryErrors` accepts, and what it names exists. No two voting methods share a name.
@param files - The files the check reads.
@param existing - What exists, for what the entries name.
@returns A message for each problem, the families the entries name, the references they cite, and whether every entry could be read, so that what they name and cite is known in full.
*/
function catalogueCheck(
	files: MethodsFiles,
	existing: Existing,
): {
	readonly violations: string[];
	readonly namedFamilies: ReadonlySet<string>;
	readonly citedReferences: ReadonlySet<string>;
	readonly isComplete: boolean;
} {
	let isComplete = true;
	const violations: string[] = [];
	const namedFamilies = new Set<string>();
	const citedReferences = new Set<string>();
	const named: [file: string, name: string][] = [];
	for (const method of files.list(specsDirectory)) {
		const directory = `${specsDirectory}/${method.name}`;
		if (method.isFile() || !kebabCase.test(method.name)) {
			violations.push(
				`${directory} isn't a voting method's directory. Each voting method has a directory in ${specsDirectory}, named for its identifier in lowercase kebab-case.`,
			);
			isComplete = false;
			continue;
		}
		const strays = files.list(directory).filter(({ name }) => name !== 'method.json');
		violations.push(
			...strays.map(
				({ name }) =>
					`${directory}/${name} isn't the voting method's catalogue entry, method.json, which is all its directory holds so far.`,
			),
		);
		const file = `${directory}/method.json`;
		const json = files.read(file);
		const checked =
			json === undefined
				? [`${file} is missing. Each voting method's directory holds its catalogue entry.`]
				: checkedFile(file, json, catalogueEntryErrors, isCatalogueEntry);
		if (Array.isArray(checked)) {
			violations.push(...checked);
			isComplete = false;
			continue;
		}
		namedFamilies.add(checked.family);
		for (const { reference } of citationsOf(checked)) {
			citedReferences.add(reference);
		}
		violations.push(
			...unknownNameViolations(file, checked, existing),
			...expectedParameterViolations(file, checked, existing),
		);
		named.push([file, checked.name]);
	}
	return {
		violations: [...violations, ...sharedNameViolations(named, 'voting methods')],
		namedFamilies,
		citedReferences,
		isComplete,
	};
}

/**
Lists every link and link definition in a Markdown tree.
@param node - The tree, or a node in it.
@returns Each link's target, as written.
*/
function linkTargets(node: Nodes): string[] {
	const own = node.type === 'link' || node.type === 'definition' ? [node.url] : [];
	return 'children' in node
		? [...own, ...node.children.flatMap((child) => linkTargets(child))]
		: own;
}

/**
Finds the references that the pages in docs/ link to, as `references.md#<id>`, worked out as the link rules work out a link (scripts/lib/links.ts).
@param files - The files the check reads.
@returns The references' identifiers.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function linkedReferences(files: MethodsFiles): ReadonlySet<string> {
	const list = path.join(files.root, referencesPageFile);
	const linked = new Set<string>();
	for (const page of files.pages) {
		const text = files.read(page);
		const from = path.join(files.root, page);
		const urls = text === undefined ? [] : linkTargets(parseMarkdown(text, page));
		for (const url of urls) {
			const target = linkTarget(files.root, from, url);
			if (target?.fragment !== undefined && isAt(target, list)) {
				linked.add(target.fragment);
			}
		}
	}
	return linked;
}

/**
Checks the files in docs/methods/ (docs/methods/README.md, "What each file holds"): the ballot types, as {@link ballotTypesDirectoryViolations} does, the families, the voting criteria, the reference list and the catalogue. Every family has a voting method, and every reference is cited by a catalogue entry or linked from a page in docs/. Those two are checked only once every catalogue entry can be read, so that a problem in an entry isn't reported again as a family or a reference that nothing uses.
@param files - The files the check reads.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@example
```ts
const files = new Map([['docs/methods/families/stv.json', '{ "name": "Single transferable vote" }'], ['docs/methods/families/stv.md', '# Single transferable vote']]);
methodsViolations({ list: (directory) => (directory === 'docs/methods/families' ? [{ name: 'stv.json', isFile: () => true }, { name: 'stv.md', isFile: () => true }] : []), read: (file) => files.get(file), pages: [], root: process.cwd() }); // ['docs/methods/families/stv.json is a family with no voting method. Each family has at least one, whose catalogue entry names it.']
```
*/
export function methodsViolations(files: MethodsFiles): string[] {
	const ballotTypes = ballotTypesDirectoryViolations(
		ballotTypesDirectory,
		files.list(ballotTypesDirectory),
		(name) => files.read(`${ballotTypesDirectory}/${name}`),
	);
	const families = familiesCheck(files);
	const criteria = criteriaCheck(files.read(criteriaFile));
	const references = referencesCheck(files);
	const catalogue = catalogueCheck(files, {
		families: families.families,
		ballotTypes: listedBallotTypes(files),
		criteria: criteria.criteria,
		references: references.references,
	});
	const unnamed = [...(catalogue.isComplete ? families.families : [])]
		.filter(([id]) => !catalogue.namedFamilies.has(id))
		.map(
			([, file]) =>
				`${file} is a family with no voting method. Each family has at least one, whose catalogue entry names it.`,
		);
	const listed =
		references.references === undefined || !catalogue.isComplete
			? []
			: [...references.references];
	const linked = listed.length === 0 ? new Set<string>() : linkedReferences(files);
	const uncited = listed
		.filter((id) => !catalogue.citedReferences.has(id) && !linked.has(id))
		.map(
			(id) =>
				`${referencesFile} lists "${id}", which nothing cites. A catalogue entry cites it, or a page in docs/ links to ${referencesPageFile}#${id}.`,
		);
	return [
		...ballotTypes,
		...families.violations,
		...unnamed,
		...criteria.violations,
		...references.violations,
		...uncited,
		...catalogue.violations,
	];
}
