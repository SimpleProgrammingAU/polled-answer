// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import { slug } from 'github-slugger';
import type { Heading, Nodes, RootContent } from 'mdast';

import {
	ballotTypesFileErrors,
	catalogueEntryErrors,
	familyFileErrors,
	fixedParameterErrors,
	identifierPattern,
	isBallotTypesFile,
	isCatalogueEntry,
	isFamilyFile,
	isReferencesFile,
	isSpecVersionFile,
	referencesFileErrors,
	specVersionFileErrors,
	type BallotType,
	type BallotTypesFile,
	type CatalogueEntry,
	type ParameterKind,
	type SpecVersionFile,
} from '../../packages/api/src/method-files.ts';
import { isAt, linkTarget } from './links.ts';
import {
	comparableBlocks,
	customHeadingId,
	headingsByNode,
	parseMarkdown,
	sectionsIn,
	textOf,
	writtenText,
} from './markdown.ts';
import { headingIds, referencesPage, repeatedCitations } from './references.ts';
import {
	unchangedViolations,
	versionedDirectoryCheck,
	versionFileName,
	type DirectoryEntry,
	type JsonOf,
	type VersionedDirectory,
	type VersionedLayout,
	type VersionFiles,
	type VersionJson,
} from './versioned-pages.ts';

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
@example
```ts
const isNamed = (value: unknown): value is { name: string } => value !== null;
checkedFile('docs/methods/families/stv.json', '{ "name": "STV" }', () => [], isNamed); // { name: 'STV' }
```
*/
export function checkedFile<Value extends object>(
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
Checks a version of the ballot types (docs/methods/README.md, "What each file holds"): its JSON, `<n>.json`, is JSON that {@link ballotTypesFileErrors} accepts, and its page, `<n>.md`, has a `##` heading for each ballot type, whose text is exactly the ballot type's name, in the order the JSON lists them.
@param directory - The ballot types' directory, from the repository's root: `docs/methods/ballot-types`.
@param version - The version's number.
@param json - The text of `<n>.json`.
@param page - The text of `<n>.md`.
@returns A message for each problem, and what the JSON holds, or nothing in its place when it has problems.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@example
```ts
const { violations } = ballotTypesViolations('docs/methods/ballot-types', 1, '{ "parameters": [], "ballotTypes": [{ "id": "ranked", "name": "Ranked", "parameters": [] }] }', '# Ballot types, version 1\n\n## Ranking'); // ['docs/methods/ballot-types/1.md has no ## heading for ranked, whose name is "Ranked". Each ballot type\'s heading is its name.']
```
*/
export function ballotTypesViolations(
	directory: string,
	version: number,
	json: string,
	page: string,
): { readonly violations: string[]; readonly parsed: BallotTypesFile | undefined } {
	const file = `${directory}/${String(version)}.json`;
	const checked = checkedFile(file, json, ballotTypesFileErrors, isBallotTypesFile);
	return Array.isArray(checked)
		? { violations: checked, parsed: undefined }
		: {
				violations: headingViolations(
					file,
					`${directory}/${String(version)}.md`,
					page,
					checked.ballotTypes,
				),
				parsed: checked,
			};
}

/** The repository where the branch left the main branch, which the check compares merged versions with. */
export interface BaseFiles {
	/** The path of every file in docs/ there, from the repository's root. */
	readonly files: readonly string[];
	/**
	Reads a file there.
	@param file - Its path from the repository's root, such as `docs/methods/ballot-types/1.md`.
	@returns Its text, without a byte-order mark (`withoutByteOrderMark` in scripts/lib/workspace.ts), or nothing when there's no such file.
	*/
	read(file: string): string | undefined;
}

/** What the check reads: the files in docs/methods/, the pages in docs/ that may link to the reference list, and the files where the branch left the main branch. */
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
	@returns Its text, without a byte-order mark (`readText` in scripts/lib/workspace.ts), or nothing when there's no such file.
	*/
	read(file: string): string | undefined;
	/** The path of every Markdown page in docs/, from the repository's root, with `/` between its parts. */
	readonly pages: readonly string[];
	/** The repository's root, an absolute path, which the pages' links resolve against. */
	readonly root: string;
	/** The files where the branch left the main branch, or, when they can't be read, why not, as a sentence for the message. */
	readonly base: BaseFiles | string;
}

const methodsDirectory = 'docs/methods';
/** Where the ballot types' versions are, from the repository's root. */
export const ballotTypesDirectory = `${methodsDirectory}/ballot-types`;
const tieBreaksDirectory = `${methodsDirectory}/tie-breaks`;
/** Where the families' pages and JSON are, from the repository's root. */
export const familiesDirectory = `${methodsDirectory}/families`;
/** Where each voting method's directory is, from the repository's root. */
export const specsDirectory = `${methodsDirectory}/specs`;
/** Where the scenarios are, from the repository's root. */
export const scenariosDirectory = `${methodsDirectory}/scenarios`;
const templatesDirectory = `${methodsDirectory}/templates`;
/** The voting criteria's page, from the repository's root. */
export const criteriaFile = `${methodsDirectory}/criteria.md`;
/** The golden datasets' page, from the repository's root. */
export const datasetsFile = `${methodsDirectory}/datasets.md`;
/** The reference list, from the repository's root. */
export const referencesFile = `${methodsDirectory}/references.json`;
const referencesPageFile = `${methodsDirectory}/references.md`;

// The versions of the ballot types: each one's page, and its JSON listing its ballot types.
const ballotTypesLayout: VersionedLayout<true> = {
	directory: ballotTypesDirectory,
	kind: 'version of the ballot types',
	hasJson: true,
	others: [],
	title: (version) => `Ballot types, version ${String(version)}`,
};

// The versions of the tie-break framework: each one's page, with no JSON until a version needs one.
const tieBreaksLayout: VersionedLayout<false> = {
	directory: tieBreaksDirectory,
	kind: 'version of the tie-break framework',
	hasJson: false,
	others: [],
	title: (version) => `Tie-break framework, version ${String(version)}`,
};

// The templates, which are all their directory holds.
const templates = ['family-page.md', 'spec-version.md'];

// The heading of the section in which a spec version defines its tie-break points (docs/methods/tie-breaks/1.md, "Tie-break points").
const tieBreakPointsHeading = 'Tie-break points';

// The label, in bold, that starts each part of a golden dataset's section, in the order docs/methods/datasets.md gives them.
const datasetPartLabels = [
	'Source.',
	'Terms of use.',
	'Files.',
	'Ballots.',
	'Conversion.',
	'Expected result.',
	'Notes.',
];

// The parts of a golden dataset that never change once a spec version names it (docs/methods/datasets.md).
const frozenPartLabels = ['Files.', 'Conversion.', 'Expected result.'];

// A lowercase kebab-case identifier, as the schemas' identifiers are.
const kebabCase = new RegExp(identifierPattern, 'v');

// A family's file: its identifier, then `.json` or `.md`.
const familyFile = /^(?<id>.+)\.(?<extension>json|md)$/v;

// A voting criterion's first paragraph, set in emphasis, when it's only for voting methods that elect one, or only for those that elect several (docs/methods/README.md, "A catalogue entry").
const appliesTo = /^For voting methods that elect (?<elects>one|several)\.$/v;

// Ballot types, by identifier, each with the parameters it takes.
type BallotTypeParameters = ReadonlyMap<string, ReadonlySet<string>>;

// One version's ballot types, by identifier, each with the parameters it takes, by identifier, with their kinds.
type BallotTypeParameterKinds = ReadonlyMap<string, ReadonlyMap<string, ParameterKind>>;

/** What exists, for checking what the catalogue entries name. */
interface Existing {
	/** The families, by identifier, each with the path of its JSON file. */
	readonly families: ReadonlyMap<string, string>;
	/** The ballot types that a version of the ballot types lists, by identifier, each with the parameters it takes in any version. */
	readonly ballotTypes: BallotTypeParameters;
	/** Each version of the ballot types that has both its files, by number: its ballot types, each with the parameters it takes and their kinds, or nothing when its JSON has problems. */
	readonly ballotTypeVersions: ReadonlyMap<number, BallotTypeParameterKinds | undefined>;
	/** The versions of the tie-break framework that have a page. */
	readonly tieBreakVersions: ReadonlySet<number>;
	/** The voting criteria that criteria.md defines, by identifier, each with `one` or `several` when it's only for voting methods that elect that many. */
	readonly criteria: ReadonlyMap<string, string | undefined>;
	/** The references that references.json lists, none when there's no such file, or nothing when it has problems of its own, so that citations aren't checked against it. */
	readonly references: ReadonlySet<string> | undefined;
}

/**
Checks a directory of versioned pages, as `versionedDirectoryCheck` does, reading what's in it.
@typeParam HasJson - Whether each version has its JSON beside its page.
@param files - The files the check reads.
@param layout - How the directory is laid out.
@returns A message for each problem, and the versions that have every file they need, with their text.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function directoryCheck<HasJson extends boolean>(
	files: MethodsFiles,
	layout: VersionedLayout<HasJson>,
): VersionedDirectory<JsonOf<HasJson>> {
	const { directory } = layout;
	const read = (name: string): string | undefined => files.read(`${directory}/${name}`);
	return versionedDirectoryCheck(layout, files.list(directory), read);
}

/**
Checks the ballot types' directory, as `versionedDirectoryCheck` does, and each version, as {@link ballotTypesViolations} does, in order.
@param files - The files the check reads.
@returns A message for each problem, every ballot type that a version defines without problems, with the parameters it takes in any of them, and each version's ballot types, with the parameters each takes there and their kinds.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function ballotTypesCheck(files: MethodsFiles): {
	readonly violations: string[];
	readonly ballotTypes: BallotTypeParameters;
	readonly versions: ReadonlyMap<number, BallotTypeParameterKinds | undefined>;
} {
	const directory = directoryCheck(files, ballotTypesLayout);
	const violations = [...directory.violations];
	const listed = new Map<string, Set<string>>();
	const versions = new Map<number, BallotTypeParameterKinds | undefined>();
	for (const { version, page, json } of directory.versions) {
		const checked = ballotTypesViolations(ballotTypesDirectory, version, json.text, page);
		violations.push(...checked.violations);
		if (checked.parsed === undefined) {
			versions.set(version, undefined);
			continue;
		}
		const { parameters: defined, ballotTypes } = checked.parsed;
		for (const { id, parameters } of ballotTypes) {
			listed.set(id, (listed.get(id) ?? new Set()).union(new Set(parameters)));
		}
		const kinds = ballotTypes.map(({ id, parameters }) => {
			const taken = defined.filter((parameter) => parameters.includes(parameter.id));
			return [id, new Map(taken.map((parameter) => [parameter.id, parameter.kind]))] as const;
		});
		versions.set(version, new Map(kinds));
	}
	return { violations, ballotTypes: listed, versions };
}

/**
Checks the tie-break framework's directory, as `versionedDirectoryCheck` does: it holds only each version's page, the versions run from 1 with no gaps, and each page starts with its title.
@param files - The files the check reads.
@returns A message for each problem, and the versions that have a page.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function tieBreaksCheck(files: MethodsFiles): {
	readonly violations: string[];
	readonly versions: ReadonlySet<number>;
} {
	const directory = directoryCheck(files, tieBreaksLayout);
	return {
		violations: directory.violations,
		versions: new Set(directory.versions.map(({ version }) => version)),
	};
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
Checks a page whose `##` headings each give an identifier, such as criteria.md (docs/methods/README.md, "Identifiers"). Each `##` heading on the page is one section's, and the id GitHub gives it is the section's identifier, so it gives itself no `{#id}`, which GitHub doesn't honour. Each identifier is lowercase kebab-case, and is the id of its heading's own words: when an earlier heading's words give the same id, GitHub adds a number to the later one's, so which section has the identifier would depend on their order.
@param files - The files the check reads.
@param file - The page's path from the repository's root, such as `docs/methods/criteria.md`.
@param kind - What each section is, for the messages, such as `voting criterion`.
@returns A message for each problem, and each section's identifier, with its first block after its heading other than a comment.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function identifiedSectionsCheck(
	files: MethodsFiles,
	file: string,
	kind: string,
): {
	readonly violations: string[];
	readonly sections: ReadonlyMap<string, RootContent | undefined>;
} {
	const violations: string[] = [];
	const sections = new Map<string, RootContent | undefined>();
	const page = files.read(file);
	if (page === undefined) {
		return { violations, sections };
	}
	const tree = parseMarkdown(page, file);
	for (const [heading, { text, id }] of headingsByNode(tree)) {
		const at = tree.children.indexOf(heading);
		if (at === -1 || heading.depth !== 2) {
			continue;
		}
		const own = slug(text);
		if (customHeadingId(heading) !== undefined) {
			violations.push(
				`${file} has the ## heading "${text}", which gives itself an id with {#…}. GitHub doesn't honour that, so a ${kind}'s identifier is the id GitHub gives its heading's words.`,
			);
		} else if (id !== own) {
			violations.push(
				`${file} has the ## heading "${text}", whose words give the id "${own}", as an earlier heading's do, so GitHub gives it "${id}". Each ${kind} has one section, whose heading's words give an id that no other heading's do.`,
			);
		} else if (kebabCase.test(id)) {
			sections.set(
				id,
				tree.children
					.slice(at + 1)
					.find(
						(block) =>
							block.type !== 'html' || !block.value.trimStart().startsWith('<!--'),
					),
			);
		} else {
			violations.push(
				`${file} has the ## heading "${text}", whose id, "${id}", isn't lowercase kebab-case. A ${kind}'s identifier is the id GitHub gives its heading, so word the heading to give one.`,
			);
		}
	}
	return { violations, sections };
}

/**
Checks the voting criteria's page, criteria.md (docs/methods/README.md, "Identifiers"), as `identifiedSectionsCheck` does. A criterion's first paragraph may keep it for voting methods that elect one, or several.
@param files - The files the check reads.
@returns A message for each problem, and the voting criteria, by identifier, each with `one` or `several` when it's only for voting methods that elect that many.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function criteriaCheck(files: MethodsFiles): {
	readonly violations: string[];
	readonly criteria: ReadonlyMap<string, string | undefined>;
} {
	const { violations, sections } = identifiedSectionsCheck(
		files,
		criteriaFile,
		'voting criterion',
	);
	const criteria = new Map(
		[...sections].map(([id, first]): [string, string | undefined] => [id, limitOf(first)]),
	);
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

/** A reference that a JSON file in docs/methods/ cites, a catalogue entry or a scenario, with a JSON Pointer to the citation. */
interface SourceCitation {
	/** Where the citation is in the file, such as `file/criteria/0/sources/1/reference`. */
	readonly pointer: string;
	/** The reference's identifier. */
	readonly reference: string;
}

/**
Lists the references in a list of sources, read as `citationsOf` reads them.
@param sources - The list, as parsed, whatever its type.
@param pointer - A JSON Pointer to the list, such as `file/proportional/sources`.
@returns Each source's reference that's a string, with a JSON Pointer to it, in the list's order.
*/
function sourceCitations(sources: unknown, pointer: string): SourceCitation[] {
	return itemsIn(sources).flatMap((source, index) => {
		const { reference } = fieldsIn(source);
		return typeof reference === 'string'
			? [{ pointer: `${pointer}/${String(index)}/reference`, reference }]
			: [];
	});
}

/**
Lists each reference that a catalogue entry or a scenario cites, with a JSON Pointer to the citation. It reads the file without today's schema, so that one from where the branch left the main branch, which an older schema accepted, can still be compared, and it leaves out a citation whose reference isn't a string.
@param contents - The catalogue entry or scenario, as parsed, whatever its shape.
@returns The citations, in the file's order.
*/
function citationsOf(contents: unknown): SourceCitation[] {
	const { proportional, criteria, sources } = fieldsIn(contents);
	return [
		...sourceCitations(sources, 'file/sources'),
		...sourceCitations(fieldsIn(proportional).sources, 'file/proportional/sources'),
		...itemsIn(criteria).flatMap((criterion, index) =>
			sourceCitations(fieldsIn(criterion).sources, `file/criteria/${String(index)}/sources`),
		),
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
Checks a catalogue entry's expected parameters: until its first spec version, it lists the parameters it's expected to add to its ballot type's, and none is one its ballot type already takes. Once it has a spec version, it lists none, since they've moved into `1.json`.
@param file - The entry's path from the repository's root, for the messages.
@param entry - The entry, which has its shape.
@param existing - What exists, for its ballot type's parameters.
@param hasSpecVersion - Whether the voting method has a spec version.
@returns A message for each problem, or none.
*/
function expectedParameterViolations(
	file: string,
	entry: CatalogueEntry,
	existing: Existing,
	hasSpecVersion: boolean,
): string[] {
	if (hasSpecVersion) {
		return entry.expectedParameters === undefined
			? []
			: [
					`${file}: file/expectedParameters is still here, though the voting method has a spec version. The change that adds its first spec version moves its expected parameters into 1.json, and removes them here.`,
				];
	}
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
Gives the layout of a voting method's directory: its catalogue entry, and its spec versions' pages and JSON, each titled with its voting method's name and its number.
@param directory - The directory, from the repository's root, such as `docs/methods/specs/plurality`.
@param name - The voting method's name, or nothing when its catalogue entry has problems, so no title is checked.
@returns Its layout.
*/
function specsLayout(directory: string, name: string | undefined): VersionedLayout<true> {
	return {
		directory,
		kind: 'spec version',
		hasJson: true,
		others: ['method.json'],
		title: (version) =>
			name === undefined ? undefined : `${name}, spec version ${String(version)}`,
	};
}

/**
Finds the `###` headings in a spec version's `## Tie-break points` section, each defining one of its tie-break points.
@param pageFile - The page's path from the repository's root, for the parser's messages.
@param page - The page's text.
@returns Each heading's text, the id GitHub gives it, the id it tries to give itself with `{#…}`, if any, and whether its section is explanatory, in order.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function tieBreakHeadings(
	pageFile: string,
	page: string,
): {
	readonly text: string;
	readonly id: string;
	readonly customId: string | undefined;
	readonly isExplanatory: boolean;
}[] {
	const tree = parseMarkdown(page, pageFile);
	const ids = headingsByNode(tree);
	const sections = sectionsIn(tree);
	const start = sections.findIndex(
		({ heading }) => heading.depth === 2 && textOf(heading) === tieBreakPointsHeading,
	);
	if (start === -1) {
		return [];
	}
	const after = sections.slice(start + 1);
	const end = after.findIndex(({ heading }) => heading.depth <= 2);
	const inside = end === -1 ? after : after.slice(0, end);
	return inside
		.filter(({ heading }) => heading.depth === 3)
		.map(({ heading, isExplanatory }) => {
			const id = String(ids.get(heading)?.id);
			return { text: textOf(heading), id, customId: customHeadingId(heading), isExplanatory };
		});
}

/**
Checks that a spec version defines each tie-break point its JSON declares under a `###` heading in its page's normative `## Tie-break points` section, whose id is the tie-break point's identifier, and that each heading there is a tie-break point the JSON declares (docs/methods/tie-breaks/1.md, "Tie-break points"). No heading there gives itself an id with `{#…}`, which GitHub doesn't honour.
@param spec - The spec version's files.
@param declared - Its JSON, which has its shape.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function tieBreakPointViolations(
	spec: VersionFiles<VersionJson>,
	declared: SpecVersionFile,
): string[] {
	const { pageFile, page } = spec;
	const jsonFile = spec.json.file;
	const found = tieBreakHeadings(pageFile, page);
	const headings = found.filter(({ customId }) => customId === undefined);
	const selfNamed = found
		.filter(({ customId }) => customId !== undefined)
		.map(
			({ text }) =>
				`${pageFile} has the ### heading "${text}" under ## ${tieBreakPointsHeading}, which gives itself an id with {#…}. GitHub doesn't honour that, so a tie-break point's identifier is the id GitHub gives its heading's words.`,
		);
	const ids = new Set(declared.tieBreakPoints.map(({ id }) => id));
	const undefinedPoints = declared.tieBreakPoints.flatMap(({ id }, index) => {
		const heading = headings.find((each) => each.id === id);
		if (heading === undefined) {
			return [
				`${jsonFile}: file/tieBreakPoints/${String(index)}/id is "${id}", but ${pageFile} has no ### heading under ## ${tieBreakPointsHeading} whose id is "${id}". Each tie-break point is defined under its own heading.`,
			];
		}
		return heading.isExplanatory
			? [
					`${pageFile} defines the tie-break point "${heading.text}" in an explanatory section. A count depends on its tie-break points, so they're normative.`,
				]
			: [];
	});
	const undeclared = headings
		.filter(({ id }) => !ids.has(id))
		.map(
			({ text, id }) =>
				`${pageFile} has the ### heading "${text}" under ## ${tieBreakPointsHeading}, but ${jsonFile} doesn't declare a tie-break point "${id}". Each heading there defines one that the JSON declares.`,
		);
	return [...selfNamed, ...undefinedPoints, ...undeclared];
}

/**
Checks the parameters a spec version fixes (docs/methods/README.md, "A spec version"): each is one its ballot type takes, in the version of the ballot types it names, and its value suits the parameter's kind in every poll, as `fixedParameterErrors` checks.
@param entry - The voting method's catalogue entry, which has its shape.
@param jsonFile - The spec version's JSON's path from the repository's root, for the messages.
@param declared - Its JSON, which has its shape.
@param taken - The parameters its ballot type takes in that version, with their kinds, or nothing when the version or the ballot type is missing, which is reported already.
@returns A message for each problem, or none.
*/
function fixedParameterViolations(
	entry: CatalogueEntry,
	jsonFile: string,
	declared: SpecVersionFile,
	taken: ReadonlyMap<string, ParameterKind> | undefined,
): string[] {
	if (taken === undefined) {
		return [];
	}
	return Object.entries(declared.fixedParameters ?? {}).flatMap(([id, value]) => {
		const kind = taken.get(id);
		const at = `/fixedParameters/${id}`;
		return kind === undefined
			? [
					`${jsonFile}: file${at} fixes "${id}", which its ballot type, "${entry.ballotType}", doesn't take in version ${String(declared.ballotTypesVersion)} of the ballot types.`,
				]
			: fixedParameterErrors(kind, value, at).map((error) => `${jsonFile}: ${error}`);
	});
}

/**
Checks that the versions of the ballot types and the tie-break framework that a spec version names exist, that the ballot types version defines its voting method's ballot type, that none of the spec version's parameters is one its ballot type takes already, and that it fixes only parameters its ballot type takes, each at a value of its kind.
@param entry - The voting method's catalogue entry, which has its shape.
@param jsonFile - The spec version's JSON's path from the repository's root, for the messages.
@param declared - Its JSON, which has its shape.
@param existing - What exists.
@returns A message for each problem, or none.
*/
function namedVersionViolations(
	entry: CatalogueEntry,
	jsonFile: string,
	declared: SpecVersionFile,
	existing: Existing,
): string[] {
	const violations: string[] = [];
	const ballotTypesVersion = String(declared.ballotTypesVersion);
	if (!existing.ballotTypeVersions.has(declared.ballotTypesVersion)) {
		violations.push(
			`${jsonFile}: file/ballotTypesVersion is ${ballotTypesVersion}, but ${ballotTypesDirectory} has no version ${ballotTypesVersion}.`,
		);
	}
	const ballotTypes = existing.ballotTypeVersions.get(declared.ballotTypesVersion);
	const taken = ballotTypes?.get(entry.ballotType);
	if (ballotTypes !== undefined && taken === undefined) {
		violations.push(
			`${jsonFile}: file/ballotTypesVersion is ${ballotTypesVersion}, which doesn't define "${entry.ballotType}", the ballot type its catalogue entry names.`,
		);
	}
	for (const [index, { id }] of declared.parameters.entries()) {
		if (taken?.has(id) === true) {
			violations.push(
				`${jsonFile}: file/parameters/${String(index)}/id is "${id}", which its ballot type, "${entry.ballotType}", takes already. A spec version's parameters are those it adds to its ballot type's.`,
			);
		}
	}
	violations.push(...fixedParameterViolations(entry, jsonFile, declared, taken));
	if (!existing.tieBreakVersions.has(declared.tieBreaksVersion)) {
		const tieBreaksVersion = String(declared.tieBreaksVersion);
		violations.push(
			`${jsonFile}: file/tieBreaksVersion is ${tieBreaksVersion}, but ${tieBreaksDirectory} has no version ${tieBreaksVersion}.`,
		);
	}
	return violations;
}

/**
Checks a spec version (docs/methods/README.md, "A spec version"): its JSON is one that `specVersionFileErrors` accepts, the versions it names exist, its tie-break points each have their heading, and its normative sections cite no footnote. Its title is checked with its directory, by `versionedDirectoryCheck`.
@param entry - The voting method's catalogue entry, which has its shape.
@param spec - The spec version's files.
@param existing - What exists.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
*/
function specVersionViolations(
	entry: CatalogueEntry,
	spec: VersionFiles<VersionJson>,
	existing: Existing,
): string[] {
	const { file: jsonFile, text } = spec.json;
	const checked = checkedFile(jsonFile, text, specVersionFileErrors, isSpecVersionFile);
	return [
		...(Array.isArray(checked)
			? checked
			: [
					...namedVersionViolations(entry, jsonFile, checked, existing),
					...tieBreakPointViolations(spec, checked),
				]),
		...footnoteViolations(spec),
	];
}

/**
Checks that a spec version's normative sections cite no footnote (docs/methods/README.md, "What never changes"). A footnote's text sits wherever the page defines it, often at its end, outside the section, so neither the check that a normative section never changes nor the checks that its links lead where they did would see it change.
@param spec - The spec version's files.
@returns A message for each normative section that cites a footnote, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function footnoteViolations({ pageFile, page }: VersionFiles<VersionJson>): string[] {
	return sectionsIn(parseMarkdown(page, pageFile))
		.filter(({ isExplanatory, heading, blocks }) => {
			const nodes = [heading, ...blocks].flatMap((node) => nodesIn(node));
			return !isExplanatory && nodes.some((each) => each.type === 'footnoteReference');
		})
		.map(
			({ heading }) =>
				`${pageFile}'s normative section "${textOf(heading)}" cites a footnote. A footnote's text sits outside the section, where nothing checks that it never changes, so a normative section says what it means in its own text.`,
		);
}

/**
Checks that a voting method's newest spec version links, as `criteria.md#<id>`, each voting criterion its catalogue entry lists, since it explains each verdict.
@param root - The repository's root, an absolute path, which the page's links resolve against.
@param entry - The voting method's catalogue entry, which has its shape.
@param newest - The newest spec version's files, or nothing when it has none.
@returns A message for each voting criterion it doesn't link, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function criteriaLinkViolations(
	root: string,
	entry: CatalogueEntry,
	newest: VersionFiles<VersionJson> | undefined,
): string[] {
	if (newest === undefined) {
		return [];
	}
	const linked = linkedFragments(root, newest.pageFile, newest.page, criteriaFile);
	return entry.criteria
		.filter(({ criterion }) => !linked.has(criterion))
		.map(
			({ criterion }) =>
				`${newest.pageFile} doesn't link ${criteriaFile}#${criterion}, though its catalogue entry lists that voting criterion. The newest spec version explains each verdict its catalogue entry records.`,
		);
}

/**
Reads a JSON object's fields, whatever else is wrong with it, so that two fields can be compared even when today's schema rejects the rest.
@param json - The text.
@returns Its fields, or none when it isn't a JSON object.
@example
```ts
const { name } = fieldsOf('{ "name": "Spoiler effect" }'); // 'Spoiler effect'
```
*/
export function fieldsOf(json: string): Readonly<Record<string, unknown>> {
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		return {};
	}
	return fieldsIn(value);
}

/**
Reads a parsed JSON value's fields, whatever their values.
@param value - The value, of any type.
@returns Its fields, or none when it isn't an object.
@example
```ts
fieldsIn('Spoiler effect'); // {}
```
*/
export function fieldsIn(value: unknown): Readonly<Record<string, unknown>> {
	// An object's fields, read by name, whatever their values.
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/**
Reads a parsed JSON value's items, whatever their values.
@param value - The value, of any type.
@returns Its items, or none when it isn't an array.
@example
```ts
itemsIn('Spoiler effect'); // []
```
*/
export function itemsIn(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}

/**
Checks that a voting method's ballot type, and whether it elects one winner or several, are what they were where the branch left the main branch, when it had a spec version there (docs/methods/README.md, "A catalogue entry").
@param file - The catalogue entry's path from the repository's root.
@param entry - The catalogue entry, which has its shape.
@param base - The files where the branch left the main branch, or why they can't be read.
@returns A message for each that changed, or none.
*/
function fixedFieldViolations(
	file: string,
	entry: CatalogueEntry,
	base: BaseFiles | string,
): string[] {
	if (typeof base === 'string') {
		return [];
	}
	const directory = path.posix.dirname(file);
	const wasSpecified = base.files.some((each) => {
		const named = versionFileName(path.posix.basename(each));
		return path.posix.dirname(each) === directory && named?.extension === 'json';
	});
	const text = wasSpecified ? base.read(file) : undefined;
	const was = text === undefined ? {} : fieldsOf(text);
	const violations: string[] = [];
	if (typeof was.ballotType === 'string' && was.ballotType !== entry.ballotType) {
		violations.push(
			`${file}: file/ballotType is "${entry.ballotType}", but was "${was.ballotType}" once the voting method had a spec version. Its ballot type never changes from its first spec version: counting another makes a separate voting method.`,
		);
	}
	if (typeof was.elects === 'string' && was.elects !== entry.elects) {
		violations.push(
			`${file}: file/elects is "${entry.elects}", but was "${was.elects}" once the voting method had a spec version. Whether it elects one or several never changes from its first spec version: the other makes a separate voting method.`,
		);
	}
	return violations;
}

/**
Checks the catalogue: each entry in docs/methods/specs/ is a voting method's directory, named for its identifier in lowercase kebab-case, holding its catalogue entry, `method.json`, and its spec versions, numbered from 1 with no gaps. Each entry is one that `catalogueEntryErrors` accepts, what it names exists, and each spec version passes {@link specVersionViolations}. No two voting methods share a name.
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
		const file = `${directory}/method.json`;
		const json = files.read(file);
		const checked =
			json === undefined
				? [`${file} is missing. Each voting method's directory holds its catalogue entry.`]
				: checkedFile(file, json, catalogueEntryErrors, isCatalogueEntry);
		const layout = specsLayout(directory, Array.isArray(checked) ? undefined : checked.name);
		const versioned = directoryCheck(files, layout);
		violations.push(...versioned.violations);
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
			...expectedParameterViolations(file, checked, existing, versioned.present.length > 0),
			...versioned.versions.flatMap((spec) => specVersionViolations(checked, spec, existing)),
			...criteriaLinkViolations(files.root, checked, versioned.versions.at(-1)),
			...fixedFieldViolations(file, checked, files.base),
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
Lists a node in a Markdown tree and every node within it.
@param node - Where to start, such as a page's tree.
@returns It, then the nodes within it, in the order they're written.
*/
function nodesIn(node: Nodes): Nodes[] {
	return 'children' in node
		? [node, ...node.children.flatMap((child) => nodesIn(child))]
		: [node];
}

/**
Lists every link and link definition in a Markdown tree.
@param node - The tree, or a node in it.
@returns Each link's target, as written.
*/
function linkTargets(node: Nodes): string[] {
	return nodesIn(node).flatMap((each) =>
		each.type === 'link' || each.type === 'definition' ? [each.url] : [],
	);
}

/**
Lists where the links in part of a page lead, as a reader follows them: a link to its own target, and a reference link to its definition's, wherever on the page that is. A definition leads nowhere by itself, and nor does a reference link that the page doesn't define.
@param node - The part of the page.
@param definitions - The targets of the page's link definitions, by their identifiers.
@returns Each target, as written.
*/
function followedLinkTargets(node: Nodes, definitions: ReadonlyMap<string, string>): string[] {
	return nodesIn(node).flatMap((each) => {
		if (each.type === 'link') {
			return [each.url];
		}
		const url = each.type === 'linkReference' ? definitions.get(each.identifier) : undefined;
		return url === undefined ? [] : [url];
	});
}

/**
Finds the fragments that links in a page name in a file, as `references.md#<id>` names a reference, worked out as the link rules work out a link (scripts/lib/links.ts).
@param root - The repository's root, an absolute path.
@param pageFile - The page's path from the repository's root.
@param urls - The links' targets, as written in the page.
@param file - The file the links lead to, from the repository's root.
@returns The fragments, decoded.
*/
function fragmentsIn(
	root: string,
	pageFile: string,
	urls: readonly string[],
	file: string,
): ReadonlySet<string> {
	const from = path.join(root, pageFile);
	const to = path.join(root, file);
	const linked = new Set<string>();
	for (const url of urls) {
		const target = linkTarget(root, from, url);
		if (target?.fragment !== undefined && isAt(target, to)) {
			linked.add(target.fragment);
		}
	}
	return linked;
}

/**
Finds the fragments that a page's links name in a file, as `fragmentsIn` does.
@param root - The repository's root, an absolute path.
@param pageFile - The page's path from the repository's root.
@param page - The page's text.
@param file - The file the links lead to, from the repository's root.
@returns The fragments, decoded.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function linkedFragments(
	root: string,
	pageFile: string,
	page: string,
	file: string,
): ReadonlySet<string> {
	return fragmentsIn(root, pageFile, linkTargets(parseMarkdown(page, pageFile)), file);
}

/**
Finds the references that the pages in docs/ link to, as `references.md#<id>`.
@param files - The files the check reads.
@returns The references' identifiers.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function linkedReferences(files: MethodsFiles): ReadonlySet<string> {
	return new Set(
		files.pages.flatMap((page) => {
			const text = files.read(page);
			return text === undefined
				? []
				: [...linkedFragments(files.root, page, text, referencesPageFile)];
		}),
	);
}

/**
Finds the references that the scenarios cite. It reads each without its schema, which scripts/lib/scenarios.ts checks.
@param files - The files the check reads.
@returns The references' identifiers.
*/
function scenarioReferences(files: MethodsFiles): ReadonlySet<string> {
	return referencesCitedBy(
		files
			.list(scenariosDirectory)
			.flatMap(({ name }) =>
				citationsOf(fieldsOf(files.read(`${scenariosDirectory}/${name}`) ?? '')),
			),
	);
}

/**
Checks the templates' directory: it holds only the family-page and spec-version templates.
@param files - The files the check reads.
@returns A message for each other entry in it, or none.
*/
function templatesCheck(files: MethodsFiles): string[] {
	return files
		.list(templatesDirectory)
		.filter((entry) => !entry.isFile() || !templates.includes(entry.name))
		.map(
			({ name }) =>
				`${templatesDirectory}/${name} isn't a template. The directory holds only ${templates.join(' and ')}.`,
		);
}

/**
Whether a file is a version's page or JSON in one of docs/methods/'s versioned directories: the ballot types', the tie-break framework's, or a voting method's.
@param file - The file's path from the repository's root.
@returns Whether it's a version's file.
*/
function isVersionedFile(file: string): boolean {
	const directory = path.posix.dirname(file);
	const isVersioned =
		[ballotTypesLayout, tieBreaksLayout].some((layout) => layout.directory === directory) ||
		path.posix.dirname(directory) === specsDirectory;
	return isVersioned && versionFileName(path.posix.basename(file)) !== undefined;
}

/**
Checks that no merged version's file has changed, by comparing each one in the files where the branch left the main branch with what's there now, as `unchangedViolations` does.
@param files - The files the check reads.
@returns A message for each version's file that changed, or that can't be read where the branch left the main branch, or one saying why there's nothing to compare with.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function unchangedCheck(files: MethodsFiles): string[] {
	const { base } = files;
	if (typeof base === 'string') {
		return [
			`Nothing checks that a merged version in ${methodsDirectory} hasn't changed, since the files where the branch left the main branch can't be read: ${base}`,
		];
	}
	return base.files
		.filter((file) => isVersionedFile(file))
		.flatMap((file) => {
			const before = base.read(file);
			return before === undefined
				? [
						`${file} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
					]
				: unchangedViolations(file, before, files.read(file));
		});
}

/**
Whether a file is directly in a voting method's directory, `specs/<method>/`.
@param file - The file's path from the repository's root.
@returns Whether it is.
*/
function isVotingMethodFile(file: string): boolean {
	return path.posix.dirname(path.posix.dirname(file)) === specsDirectory;
}

/**
Whether a file is a voting method's spec version's page, `specs/<method>/<n>.md`.
@param file - The file's path from the repository's root.
@returns Whether it is.
*/
function isSpecVersionPage(file: string): boolean {
	return (
		isVotingMethodFile(file) && versionFileName(path.posix.basename(file))?.extension === 'md'
	);
}

/**
Finds the fragments that a spec version's page links to in a file from its normative sections, or from its explanatory ones, whether a link gives its target or refers to a definition elsewhere on the page. Only a normative section's links name what they lead to, as a page names a golden dataset by linking `datasets.md#<id>` from one.
@param root - The repository's root, an absolute path, which the page's links resolve against.
@param pageFile - The page's path from the repository's root.
@param page - The page's text.
@param target - The file the links lead to, from the repository's root.
@param sections - Which of the page's sections to read the links in.
@returns The fragments the links lead to, decoded.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function fragmentsLinkedIn(
	root: string,
	pageFile: string,
	page: string,
	target: string,
	sections: 'normative' | 'explanatory',
): ReadonlySet<string> {
	const tree = parseMarkdown(page, pageFile);
	// A reference link follows the first definition of its identifier, so each later one is set first.
	const definitions = new Map(
		nodesIn(tree)
			.flatMap((node) =>
				node.type === 'definition' ? [[node.identifier, node.url] as const] : [],
			)
			.toReversed(),
	);
	const urls = sectionsIn(tree)
		.filter(({ isExplanatory }) => isExplanatory === (sections === 'explanatory'))
		.flatMap(({ heading, blocks }) => [heading, ...blocks])
		.flatMap((node) => followedLinkTargets(node, definitions));
	return fragmentsIn(root, pageFile, urls, target);
}

/**
Finds the golden datasets that a spec version's page names, by linking `datasets.md#<id>` from its normative sections, as `check:methods` finds them (docs/methods/README.md, "What never changes"). The golden tests check that each spec version the engine counts has one for each.
@param root - The repository's root, an absolute path, which the page's links resolve against.
@param pageFile - The page's path from the repository's root, such as `docs/methods/specs/schulze/1.md`.
@param page - The page's text.
@returns Each golden dataset's identifier, decoded.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const named = goldenDatasetsNamedIn(process.cwd(), 'docs/methods/specs/borda/1.md', '## Golden datasets\n\nThe [Debian Project Leader election, 2006](../../datasets.md#debian-project-leader-election-2006) checks a count.\n'); // new Set(['debian-project-leader-election-2006'])
```
*/
export function goldenDatasetsNamedIn(
	root: string,
	pageFile: string,
	page: string,
): ReadonlySet<string> {
	return fragmentsLinkedIn(root, pageFile, page, datasetsFile, 'normative');
}

/** The fragments a merged spec version's page names in a file, such as the golden datasets it names in docs/methods/datasets.md. */
interface FragmentNaming {
	/** The page's path from the repository's root. */
	readonly pageFile: string;
	/** The fragments it named where the branch left the main branch. */
	readonly was: ReadonlySet<string>;
	/** The fragments it names now, or nothing when the page is gone. */
	readonly is: ReadonlySet<string> | undefined;
}

/**
Finds the fragments each spec version's page where the branch left the main branch names in a file, there and now, by linking them from its normative sections, as `fragmentsLinkedIn` finds them.
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@param target - The file the pages' links lead to, from the repository's root.
@returns Each page's, in the order the main branch lists them, apart from a page there that can't be read, which `unchangedCheck` reports.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function fragmentNamings(files: MethodsFiles, base: BaseFiles, target: string): FragmentNaming[] {
	return base.files
		.filter((file) => isSpecVersionPage(file))
		.flatMap((pageFile) => {
			const before = base.read(pageFile);
			const after = files.read(pageFile);
			return before === undefined
				? []
				: [
						{
							pageFile,
							was: fragmentsLinkedIn(
								files.root,
								pageFile,
								before,
								target,
								'normative',
							),
							is:
								after === undefined
									? undefined
									: fragmentsLinkedIn(
											files.root,
											pageFile,
											after,
											target,
											'normative',
										),
						},
					];
		});
}

/**
Checks that a merged spec version names the golden datasets it named where the branch left the main branch. The check that its normative sections never change compares their text, not where their links lead, so it doesn't see a link to one golden dataset changed to lead to another, which would leave the first free to change.
@param naming - The golden datasets the spec version's page names, there and now.
@returns A message for each golden dataset it no longer names, or names now and didn't, or none. A page that's gone is reported by `unchangedCheck`.
*/
function namingViolations({ pageFile, was, is }: FragmentNaming): string[] {
	if (is === undefined) {
		return [];
	}
	const rule = `The golden datasets a merged spec version names never change (docs/methods/README.md, "What never changes").`;
	return [
		...[...was.difference(is)].map(
			(id) =>
				`${pageFile} no longer names the golden dataset "${id}", which it named when it was merged. ${rule}`,
		),
		...[...is.difference(was)].map(
			(id) =>
				`${pageFile} names the golden dataset "${id}", which it didn't name when it was merged. ${rule}`,
		),
	];
}

/** A golden dataset's section in docs/methods/datasets.md. */
interface DatasetSection {
	/** Its `##` heading. */
	readonly heading: Heading;
	/** Its heading's text as written, Markdown and all. */
	readonly title: string;
	/** Its parts' blocks, by each part's label, such as `Files.`. */
	readonly parts: ReadonlyMap<string, readonly RootContent[]>;
}

/**
Gives the label of the part of a golden dataset that a block starts: a paragraph that starts with the part's label in bold, such as **Files.**.
@param block - A block in the dataset's section.
@returns The label, or nothing when the block doesn't start a part.
*/
function partLabel(block: RootContent): string | undefined {
	const [first] = block.type === 'paragraph' ? block.children : [];
	const text = first?.type === 'strong' ? textOf(first) : undefined;
	return datasetPartLabels.find((label) => label === text);
}

/**
Reads the golden datasets' page into its `##` sections, each split into its parts. A part runs from its label to the next part's, or to the section's end, and a label given twice adds to its part, so that a part's text can't hide behind a later copy of what it was.
@param page - The page's text.
@returns Each section, by the id GitHub gives its heading.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function datasetSections(page: string): ReadonlyMap<string, DatasetSection> {
	const source = page.replaceAll('\r\n', '\n');
	const tree = parseMarkdown(source, datasetsFile);
	const ids = headingsByNode(tree);
	const sections = new Map<string, DatasetSection>();
	let parts: Map<string, RootContent[]> | undefined;
	let part: RootContent[] | undefined;
	for (const node of tree.children) {
		if (node.type === 'heading' && node.depth <= 2) {
			parts = node.depth === 2 ? new Map() : undefined;
			part = undefined;
			if (parts !== undefined) {
				const title = writtenText(node, source);
				sections.set(String(ids.get(node)?.id), { heading: node, title, parts });
			}
			continue;
		}
		const label = partLabel(node);
		if (label !== undefined) {
			part = parts?.get(label) ?? [];
			parts?.set(label, part);
		}
		part?.push(node);
	}
	return sections;
}

/**
Checks that a golden dataset that a merged spec version names holds what it held when the branch left the main branch: its section is still there, under the same heading, and its Files, Conversion and Expected result parts are the same, compared as `comparableBlocks` compares them, so that a file's new URL or a line wrapped differently changes nothing.
@param id - The golden dataset's identifier.
@param pageFile - The spec version's page that names it, for the messages.
@param was - Its section where the branch left the main branch.
@param is - Its section now, or nothing when it's gone.
@returns A message for each change, or none.
*/
function datasetViolations(
	id: string,
	pageFile: string,
	was: DatasetSection,
	is: DatasetSection | undefined,
): string[] {
	const rule = `What a golden dataset holds never changes once a spec version names it: a change is a new golden dataset, with a heading of its own (${datasetsFile}).`;
	if (is === undefined) {
		return [
			`${datasetsFile} no longer has the golden dataset "${id}", which ${pageFile} names. ${rule}`,
		];
	}
	const isSameHeading = isDeepStrictEqual(
		comparableBlocks([was.heading]),
		comparableBlocks([is.heading]),
	);
	const changedParts = frozenPartLabels.filter((label) => {
		const before = comparableBlocks(was.parts.get(label) ?? []);
		return !isDeepStrictEqual(before, comparableBlocks(is.parts.get(label) ?? []));
	});
	return [
		...(isSameHeading
			? []
			: [
					`${datasetsFile}'s golden dataset "${id}", which ${pageFile} names, has the heading "${is.title}", not "${was.title}". ${rule}`,
				]),
		...changedParts.map(
			(label) =>
				`${datasetsFile}'s golden dataset "${id}", which ${pageFile} names, has changed its ${label.slice(0, -1)} part since it was merged. ${rule}`,
		),
	];
}

/**
Checks that each merged spec version still names the golden datasets it did, as `namingViolations` does, and that none of them has changed what it holds, as `datasetViolations` does, comparing docs/methods/datasets.md where the branch left the main branch with what's there now (docs/methods/README.md, "What never changes").
@param files - The files the check reads.
@returns A message for each change, and one when docs/methods/datasets.md is listed where the branch left the main branch but can't be read there, or none. When the main branch's files can't be read at all, `unchangedCheck` says why.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a golden dataset's heading.
*/
function datasetsUnchangedCheck(files: MethodsFiles): string[] {
	const { base } = files;
	if (typeof base === 'string') {
		return [];
	}
	const datasetNamings = fragmentNamings(files, base, datasetsFile);
	const violations = datasetNamings.flatMap((naming) => namingViolations(naming));
	const page = base.read(datasetsFile);
	if (page === undefined && base.files.includes(datasetsFile)) {
		return [
			...violations,
			`${datasetsFile} can't be read where the branch left the main branch, so nothing checks that a golden dataset a merged spec version names hasn't changed since.`,
		];
	}
	// Each golden dataset named, with the last page that names it.
	const named = new Map(
		datasetNamings.flatMap(({ pageFile, was }) =>
			[...was].map((id) => [id, pageFile] as const),
		),
	);
	const before = datasetSections(page ?? '');
	const now = datasetSections(files.read(datasetsFile) ?? '');
	return [
		...violations,
		...[...named].flatMap(([id, pageFile]) => {
			const was = before.get(id);
			return was === undefined ? [] : datasetViolations(id, pageFile, was, now.get(id));
		}),
	];
}

/** A reference's entry in docs/methods/references.json, without its identifier, read whatever today's schema says of it. */
type ReferenceEntry = Readonly<Record<string, unknown>>;

/**
Reads the reference list's entries, each without its identifier, so that a renamed reference's entry matches what it was. It reads them without today's schema, so that a list from the main branch that an older schema accepted can still be compared.
@param json - The reference list's text, or nothing when it's missing.
@returns Each reference's entry by its identifier, or nothing when the text isn't a JSON object whose `references` is a list of objects that each have a string `id`.
*/
function referenceEntries(
	json: string | undefined,
): ReadonlyMap<string, ReferenceEntry> | undefined {
	const { references } = fieldsOf(json ?? '');
	if (!Array.isArray(references)) {
		return undefined;
	}
	const entries = references.map((reference: unknown) => {
		const { id, ...entry } = fieldsIn(reference);
		return typeof id === 'string' ? ([id, entry] as const) : undefined;
	});
	return entries.every((each) => each !== undefined) ? new Map(entries) : undefined;
}

/**
Finds the identifier that a reference a merged spec version's page cited where the branch left the main branch has now (docs/methods/README.md, "References"). It's whichever identifier holds the entry the reference had there, apart from its identifier, as when another work by the same authors in the same year changes the letter after its year. When none does, the reference keeps its identifier, as when it's been corrected in place, unless that identifier is gone, or holds another reference's entry from there.
@param id - The identifier the page cited.
@param before - Each reference's entry where the branch left the main branch, as `referenceEntries` reads them.
@param now - Each reference's entry now, read the same way.
@returns Its identifier now, or nothing when no identifier holds it now.
*/
function followedReference(
	id: string,
	before: ReadonlyMap<string, ReferenceEntry>,
	now: ReadonlyMap<string, ReferenceEntry>,
): string | undefined {
	const entry = before.get(id);
	const renamed = now.keys().find((each) => isDeepStrictEqual(now.get(each), entry));
	if (renamed !== undefined) {
		return renamed;
	}
	const kept = now.get(id);
	const isAnother = before.values().some((each) => isDeepStrictEqual(each, kept));
	return kept === undefined || isAnother ? undefined : id;
}

/**
Checks that a merged spec version's normative sections cite the references they cited where the branch left the main branch, each followed to its identifier now, as `followedReference` follows it. The check that its normative sections never change compares their text, not where their links lead, so it doesn't see a citation changed to lead to another reference.
@param naming - The references the spec version's page cites, there and now.
@param before - Each reference's entry where the branch left the main branch, or nothing when that list can't be read, so that each reference keeps its identifier.
@param now - Each reference's entry now.
@returns A message for each reference it no longer cites, or that no identifier holds now, and each it cites now and didn't, or none. A page that's gone is reported by `unchangedCheck`.
*/
function citationViolations(
	{ pageFile, was, is }: FragmentNaming,
	before: ReadonlyMap<string, ReferenceEntry> | undefined,
	now: ReadonlyMap<string, ReferenceEntry>,
): string[] {
	if (is === undefined) {
		return [];
	}
	const rule = `A merged spec version's normative sections always cite the same references (docs/methods/README.md, "References").`;
	const followed = new Map(
		[...was].map((id) => [id, before === undefined ? id : followedReference(id, before, now)]),
	);
	const cited = new Set([...followed].map(([id, followedId]) => followedId ?? id));
	return [
		...[...followed].flatMap(([id, followedId]) => {
			if (followedId === undefined) {
				const where = now.has(id)
					? `"${id}" now has the entry another reference had then, and no reference has the entry it had.`
					: `${referencesFile} no longer lists "${id}", and no reference there has the entry it had.`;
				return [
					`${pageFile} cited the reference "${id}" when it was merged. ${where} A reference that a merged spec version cites from a normative section keeps its identifier, apart from the letter after its year, which its citation follows only while its entry is unchanged (docs/methods/README.md, "References").`,
				];
			}
			if (is.has(followedId)) {
				return [];
			}
			return [
				followedId === id
					? `${pageFile} no longer cites the reference "${id}", which it cited when it was merged. ${rule}`
					: `${pageFile} doesn't cite the reference "${followedId}", which it cited as "${id}" when it was merged. ${rule}`,
			];
		}),
		...[...is.difference(cited)].map(
			(id) =>
				`${pageFile} cites the reference "${id}", which it didn't cite when it was merged. ${rule}`,
		),
	];
}

/** Each identifier that's passed to another work since the branch left the main branch, with the identifier the work it named then has now, or nothing when no identifier has it. */
type MovedReferences = ReadonlyMap<string, string | undefined>;

// The letter after a reference's year, as in `zwicker-2016a`, or after `n.d.`, as in `aec-nd-a`, which tells it from another work by the same authors in the same year.
const yearLetter = /(?<=\d)[a-z]$|(?<=-nd)-[a-z]$/v;

/**
The part of a reference's identifier that it shares with every other work by the same authors in the same year: all of it but the letter after the year.
@param id - The identifier, such as `zwicker-2016a`.
@returns The part, such as `zwicker-2016`.
*/
function sameYearStem(id: string): string {
	return id.replace(yearLetter, '');
}

/**
Whether a reference list has an entry, under any identifier.
@param entries - Each reference's entry, by its identifier.
@param entry - The entry to look for.
@returns Whether a reference has it.
*/
function hasEntry(entries: ReadonlyMap<string, ReferenceEntry>, entry: ReferenceEntry): boolean {
	return entries.values().some((each) => isDeepStrictEqual(each, entry));
}

/**
Lists the references in a list that share a stem, as `sameYearStem` gives it.
@param entries - Each reference's entry, by its identifier.
@param stem - What their identifiers share, such as `zwicker-2016`.
@returns Each reference with that stem, with its entry.
*/
function sameYearEntries(
	entries: ReadonlyMap<string, ReferenceEntry>,
	stem: string,
): [id: string, entry: ReferenceEntry][] {
	return [...entries].filter(([id]) => sameYearStem(id) === stem);
}

/**
Checks that no reference's entry has changed while the letters after its authors' year moved, as another work by them in that year was added or removed (docs/methods/README.md, "References"). A citation follows a reference by its entry, so it can't follow one whose entry and letter both change, and the reference would seem to have been corrected in place. So the works by the same authors in the same year fail when there are more or fewer of them than where the branch left the main branch, and an entry they had there is in the list nowhere now while one they have now wasn't in it there. That's stricter than it need be when the changed entry's letter didn't move after all, and it can't see a different edition put in place of a work, which reads as a correction.
@param before - Each reference's entry where the branch left the main branch, as `referenceEntries` reads them.
@param now - Each reference's entry now, read the same way.
@returns A message for each such set of works, or none.
*/
function correctedWhileMovedViolations(
	before: ReadonlyMap<string, ReferenceEntry>,
	now: ReadonlyMap<string, ReferenceEntry>,
): string[] {
	const stems = new Set(now.keys().map((id) => sameYearStem(id)));
	return [...stems].flatMap((stem) => {
		const then = sameYearEntries(before, stem);
		const after = sameYearEntries(now, stem);
		const hasChanged =
			then.some(([, entry]) => !hasEntry(now, entry)) &&
			after.some(([, entry]) => !hasEntry(before, entry));
		return !hasChanged || then.length === after.length
			? []
			: [
					`${referencesFile} has changed an entry among ${quoted(after.map(([id]) => id))}, the works by the same authors in the same year, while adding or removing one of them, so their citations can't follow them by their entries. Change a reference's entry in one branch, and add or remove another work by the same authors in the same year in another (docs/methods/README.md, "References").`,
				];
	});
}

/**
Finds the identifiers that have passed to another work since the branch left the main branch: each one listed there and now whose entry there is now under another identifier, or under none, as `followedReference` follows it. Another work by the same authors in the same year moves the letter after a reference's year on, or a removed one moves it back. A reference whose entry changes as its letter moves can't be followed, so it's taken to have been corrected in place, and its identifier isn't found, which `correctedWhileMovedViolations` reports.
@param before - Each reference's entry where the branch left the main branch, as `referenceEntries` reads them.
@param now - Each reference's entry now, read the same way.
@returns Each such identifier, with the identifier the work it named has now, or nothing when no identifier has it.
*/
function movedReferences(
	before: ReadonlyMap<string, ReferenceEntry>,
	now: ReadonlyMap<string, ReferenceEntry>,
): MovedReferences {
	return new Map(
		before
			.keys()
			.filter((id) => now.has(id))
			.map((id) => [id, followedReference(id, before, now)] as const)
			.filter(([id, followedId]) => followedId !== id),
	);
}

/**
Finds the identifiers that a place, a catalogue entry, a scenario or a page in docs/, still cites from where the branch left the main branch, though they've passed to another work since. Its citations are compared as a whole, so a place that also cites the identifier the work has now is taken to cite the new work too. So is one that's followed another of its citations to the identifier: it no longer cites one whose work has the identifier now. So a place cites the new work by an identifier it cited before only once the move has merged.
@param was - The identifiers the place cited where the branch left the main branch.
@param is - The identifiers it cites now.
@param moved - Each identifier that's passed to another work, as `movedReferences` finds them.
@returns Each identifier it still cites for the work it named then, with the identifier that work has now, or nothing when no identifier has it.
*/
function staleCitations(
	was: ReadonlySet<string>,
	is: ReadonlySet<string>,
	moved: MovedReferences,
): [id: string, followedId: string | undefined][] {
	// The identifiers the place has followed its citations to.
	const followedTo = new Set(
		was
			.values()
			.filter((id) => !is.has(id))
			.map((id) => moved.get(id)),
	);
	return [...moved].filter(([id, followedId]) => {
		return (
			was.has(id) &&
			is.has(id) &&
			!followedTo.has(id) &&
			(followedId === undefined || !is.has(followedId))
		);
	});
}

/**
Says what to do about a citation of an identifier that's passed to another work.
@param id - The identifier.
@param followedId - The identifier the work it named has now, or nothing when no identifier has it.
@returns The sentences, which end by citing the rule.
*/
function movedCitationAdvice(id: string, followedId: string | undefined): string {
	const fix =
		followedId === undefined
			? `No reference has the entry it had then, so cite that work by its identifier now, or stop citing it if it's gone.`
			: `That work is "${followedId}" now, since the letter after its year moved, so cite "${followedId}" instead.`;
	return `${fix} To cite the work that's "${id}" now, do it in a later branch, once this one has merged (docs/methods/README.md, "References").`;
}

/**
Says what a JSON file is, when it's one that cites references: a voting method's catalogue entry, `specs/<method>/method.json`, or a scenario, `scenarios/<scenario>.json`.
@param file - The file's path from the repository's root.
@returns What it is, for a message, or nothing when it's neither.
*/
function citingFileKind(file: string): 'catalogue entry' | 'scenario' | undefined {
	if (isVotingMethodFile(file) && path.posix.basename(file) === 'method.json') {
		return 'catalogue entry';
	}
	return path.posix.dirname(file) === scenariosDirectory ? 'scenario' : undefined;
}

/**
Checks that no catalogue entry, scenario or page in docs/ that cited a reference where the branch left the main branch still cites it by an identifier that's passed to another work since, as `staleCitations` finds them (docs/methods/README.md, "References"). A merged spec version's normative sections are left to `citationViolations`. Only what a place cited where the branch left the main branch is compared, so a citation added since, in a new place or one that was there, isn't: one written against the old letters on another branch, which then merges the main branch in, isn't caught.
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@param before - Each reference's entry there, as `referenceEntries` reads them.
@param now - Each reference's entry now.
@returns A message for each citation in a catalogue entry or a scenario, and each page, that still cites such an identifier, or none. A place that's gone, or that can't be read where the branch left the main branch, isn't compared.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function followedCitationsCheck(
	files: MethodsFiles,
	base: BaseFiles,
	before: ReadonlyMap<string, ReferenceEntry>,
	now: ReadonlyMap<string, ReferenceEntry>,
): string[] {
	const moved = movedReferences(before, now);
	if (moved.size === 0) {
		return [];
	}
	return base.files
		.filter((file) => citingFileKind(file) !== undefined || file.endsWith('.md'))
		.flatMap((file) => {
			const was = base.read(file);
			const is = files.read(file);
			if (was === undefined || is === undefined) {
				return [];
			}
			const kind = citingFileKind(file);
			return kind === undefined
				? stalePageCitations(files.root, file, was, is, moved)
				: staleSourceCitations(file, kind, was, is, moved);
		});
}

/**
Lists the references that citations cite.
@param citations - The citations, as `citationsOf` lists them.
@returns The references' identifiers.
*/
function referencesCitedBy(citations: readonly SourceCitation[]): ReadonlySet<string> {
	return new Set(citations.map(({ reference }) => reference));
}

/**
Checks that a catalogue entry or a scenario doesn't still cite a reference by an identifier that's passed to another work since the branch left the main branch, as `staleCitations` finds them.
@param file - The file's path from the repository's root.
@param kind - What the file is, for the messages.
@param was - Its text where the branch left the main branch.
@param is - Its text now.
@param moved - Each identifier that's passed to another work, as `movedReferences` finds them.
@returns A message for each citation of such an identifier, in the file's order, or none.
*/
function staleSourceCitations(
	file: string,
	kind: string,
	was: string,
	is: string,
	moved: MovedReferences,
): string[] {
	const citations = citationsOf(fieldsOf(is));
	const cited = referencesCitedBy(citationsOf(fieldsOf(was)));
	const stale = new Map(staleCitations(cited, referencesCitedBy(citations), moved));
	return citations.flatMap(({ pointer, reference }) => {
		return stale.has(reference)
			? [
					`${file}: ${pointer} cites the reference "${reference}", as the ${kind} did where the branch left the main branch, when "${reference}" named another work. ${movedCitationAdvice(reference, stale.get(reference))}`,
				]
			: [];
	});
}

/**
Checks that a page in docs/ doesn't still link to a reference by an identifier that's passed to another work since the branch left the main branch, as `staleCitations` finds them. A spec version's page is read only in its explanatory sections, since `citationViolations` checks its normative ones.
@param root - The repository's root, an absolute path, which the page's links resolve against.
@param pageFile - The page's path from the repository's root.
@param was - Its text where the branch left the main branch.
@param is - Its text now.
@param moved - Each identifier that's passed to another work, as `movedReferences` finds them.
@returns A message for each such identifier it links to, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function stalePageCitations(
	root: string,
	pageFile: string,
	was: string,
	is: string,
	moved: MovedReferences,
): string[] {
	const cited = (page: string): ReadonlySet<string> => {
		return isSpecVersionPage(pageFile)
			? fragmentsLinkedIn(root, pageFile, page, referencesPageFile, 'explanatory')
			: linkedFragments(root, pageFile, page, referencesPageFile);
	};
	return staleCitations(cited(was), cited(is), moved).map(
		([id, followedId]) =>
			`${pageFile} links to the reference "${id}", as it did where the branch left the main branch, when "${id}" named another work. ${movedCitationAdvice(id, followedId)}`,
	);
}

/**
Checks that each merged spec version's normative sections cite the references they did where the branch left the main branch, as `citationViolations` checks them, and that no other place still cites a reference by an identifier that's passed to another work since, as `followedCitationsCheck` checks them (docs/methods/README.md, "References").
@param files - The files the check reads.
@returns A message for each change, and one when docs/methods/references.json is listed where the branch left the main branch but can't be read there, or none. When the list can't be read now, `referencesCheck` says so, and nothing is compared. When the main branch's files can't be read at all, `unchangedCheck` says why.
@throws An {@link AssertionError} when the Markdown parser fails.
*/
function citationsUnchangedCheck(files: MethodsFiles): string[] {
	const { base } = files;
	if (typeof base === 'string') {
		return [];
	}
	const before = referenceEntries(base.read(referencesFile));
	const now = referenceEntries(files.read(referencesFile));
	return [
		...(now === undefined
			? []
			: fragmentNamings(files, base, referencesPageFile).flatMap((naming) =>
					citationViolations(naming, before, now),
				)),
		...(now === undefined || before === undefined
			? []
			: [
					...correctedWhileMovedViolations(before, now),
					...followedCitationsCheck(files, base, before, now),
				]),
		...(before === undefined && base.files.includes(referencesFile)
			? [
					`${referencesFile} can't be read as a list of references where the branch left the main branch, so a reference whose identifier has passed to another work since can't be told from it.`,
				]
			: []),
	];
}

/**
Checks the files in docs/methods/ (docs/methods/README.md, "What each file holds"): the ballot types and the tie-break framework, whose versions run from 1 with no gaps, the templates, the families, the voting criteria, the golden datasets, the reference list and the catalogue, with each voting method's spec versions. No merged version has changed since the branch left the main branch, nor has what a golden dataset holds once a merged spec version names it, and a merged spec version's normative sections cite the same references. No catalogue entry, scenario or page in docs/ still cites a reference by an identifier that's passed to another work since. Every family has a voting method, and every reference is cited by a catalogue entry or a scenario, or linked from a page in docs/. Those two are checked only once every catalogue entry can be read, so that a problem in an entry isn't reported again as a family or a reference that nothing uses. The scenarios' own rules are in scripts/lib/scenarios.ts.
@param files - The files the check reads.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@example
```ts
const files = new Map([['docs/methods/families/stv.json', '{ "name": "Single transferable vote" }'], ['docs/methods/families/stv.md', '# Single transferable vote']]);
methodsViolations({ list: (directory) => (directory === 'docs/methods/families' ? [{ name: 'stv.json', isFile: () => true }, { name: 'stv.md', isFile: () => true }] : []), read: (file) => files.get(file), pages: [], root: process.cwd(), base: { files: [], read: (file) => files.get(file) } }); // ['docs/methods/families/stv.json is a family with no voting method. Each family has at least one, whose catalogue entry names it.']
```
*/
export function methodsViolations(files: MethodsFiles): string[] {
	const ballotTypes = ballotTypesCheck(files);
	const tieBreaks = tieBreaksCheck(files);
	const families = familiesCheck(files);
	const criteria = criteriaCheck(files);
	const references = referencesCheck(files);
	const catalogue = catalogueCheck(files, {
		families: families.families,
		ballotTypes: ballotTypes.ballotTypes,
		ballotTypeVersions: ballotTypes.versions,
		tieBreakVersions: tieBreaks.versions,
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
	const citedByScenarios = scenarioReferences(files);
	const uncited = listed
		.filter((id) => {
			return (
				!catalogue.citedReferences.has(id) && !citedByScenarios.has(id) && !linked.has(id)
			);
		})
		.map(
			(id) =>
				`${referencesFile} lists "${id}", which nothing cites. A catalogue entry or a scenario cites it, or a page in docs/ links to ${referencesPageFile}#${id}.`,
		);
	return [
		...ballotTypes.violations,
		...tieBreaks.violations,
		...templatesCheck(files),
		...families.violations,
		...unnamed,
		...criteria.violations,
		...identifiedSectionsCheck(files, datasetsFile, 'golden dataset').violations,
		...references.violations,
		...uncited,
		...catalogue.violations,
		...unchangedCheck(files),
		...datasetsUnchangedCheck(files),
		...citationsUnchangedCheck(files),
	];
}
