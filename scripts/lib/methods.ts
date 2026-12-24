// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { isDeepStrictEqual } from 'node:util';

import { slug } from 'github-slugger';
import type { Heading, RootContent } from 'mdast';

import {
	fixedParameterErrors,
	identifierPattern,
	readBallotTypesFile,
	readCatalogueEntry,
	readFamilyFile,
	readReferencesFile,
	readSpecVersionFile,
	type BallotType,
	type BallotTypesFile,
	type CatalogueEntry,
	type FileReading,
	type SpecVersionFile,
} from '../../packages/api/src/method-files.ts';
import type { ParameterKind } from '../../packages/api/src/parameter-format.ts';
import { fieldsOf } from './json.ts';
import { fragmentsLinkedFromSections, linkedFragments } from './links.ts';
import {
	customHeadingId,
	headingsByNode,
	nodesIn,
	parseMarkdown,
	sectionsIn,
	textOf,
	writtenText,
} from './markdown.ts';
import {
	citationsOf,
	headingIds,
	referencesCitedBy,
	referencesPage,
	repeatedCitations,
} from './references.ts';
import {
	versionedDirectoryCheck,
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
@example
```ts
quoted(['Ranked', 'Scored']); // '"Ranked", "Scored"'
```
*/
export function quoted(names: readonly string[]): string {
	return names.map((name) => `"${name}"`).join(', ');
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
Checks a version of the ballot types (docs/methods/README.md, "What each file holds"): its JSON, `<n>.json`, is one that `readBallotTypesFile` finds nothing wrong with, and its page, `<n>.md`, has a `##` heading for each ballot type, whose text is exactly the ballot type's name, in the order the JSON lists them.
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
	const { contents, problems } = readBallotTypesFile(file, json);
	return problems === undefined
		? {
				violations: headingViolations(
					file,
					`${directory}/${String(version)}.md`,
					page,
					contents.ballotTypes,
				),
				parsed: contents,
			}
		: { violations: problems, parsed: undefined };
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
	@returns Its text, without a byte-order mark (`readText` in scripts/lib/workspace.ts), or nothing when there's no such file.
	*/
	read(file: string): string | undefined;
	/** The path of every Markdown page in docs/, from the repository's root, with `/` between its parts. */
	readonly pages: readonly string[];
	/** The repository's root, an absolute path, which the pages' links resolve against. */
	readonly root: string;
}

/** Where the method specs are, and everything they share, from the repository's root. */
export const methodsDirectory = 'docs/methods';
/** Where the ballot types' versions are, from the repository's root. */
export const ballotTypesDirectory = `${methodsDirectory}/ballot-types`;
/** Where the tie-break framework's versions are, from the repository's root. */
export const tieBreaksDirectory = `${methodsDirectory}/tie-breaks`;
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
/** The reference list's page, from the repository's root. */
export const referencesPageFile = `${methodsDirectory}/references.md`;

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
Checks the families' directory (docs/methods/README.md, "A family page"). Each file in it is a family's `<family>.json` or its page, `<family>.md`, where `<family>` is the family's identifier in lowercase kebab-case, and every family has both. The JSON is one that `readFamilyFile` finds nothing wrong with, and the page's title is the name it gives. No two families share a name.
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
		const { contents: family, problems } = readFamilyFile(file, json);
		if (problems !== undefined) {
			violations.push(...problems);
			continue;
		}
		if (page !== undefined) {
			violations.push(...titleViolations(file, pageFile, page, family.name));
		}
		named.push([file, family.name]);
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
Checks the reference list (docs/methods/README.md, "References"): `references.json` is a reference list that `readReferencesFile` finds nothing wrong with, no two of its references share a heading, and each one's identifier is the id GitHub gives its heading. `references.md` is exactly the page that `pnpm gen:references` writes from it.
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
	const { contents: list, problems } = readReferencesFile(referencesFile, json);
	if (problems !== undefined) {
		return { violations: problems, references: undefined };
	}
	const expected = referencesPage(list);
	const repeated = repeatedCitations(list).map(
		([citation, ids]) =>
			`${referencesFile} has ${quoted(ids)}, which a heading would each cite as "${citation}". APA tells different authors apart with initials or more of their names, which pnpm gen:references doesn't write yet: add that to scripts/lib/references.ts first.`,
	);
	const ids = headingIds(list);
	const misnamed = list.references.flatMap(({ id }, index) => {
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
		references: new Set(list.references.map(({ id }) => id)),
	};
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
Checks a spec version (docs/methods/README.md, "A spec version"): its JSON is one that `readSpecVersionFile` finds nothing wrong with, the versions it names exist, its tie-break points each have their heading, and its normative sections cite no footnote. Its title is checked with its directory, by `versionedDirectoryCheck`.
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
	const { contents: declared, problems } = readSpecVersionFile(jsonFile, text);
	return [
		...(problems ?? [
			...namedVersionViolations(entry, jsonFile, declared, existing),
			...tieBreakPointViolations(spec, declared),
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
Checks the catalogue: each entry in docs/methods/specs/ is a voting method's directory, named for its identifier in lowercase kebab-case, holding its catalogue entry, `method.json`, and its spec versions, numbered from 1 with no gaps. Each entry is one that `readCatalogueEntry` finds nothing wrong with, what it names exists, and each spec version passes {@link specVersionViolations}. No two voting methods share a name.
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
		const { contents: entry, problems }: FileReading<CatalogueEntry> =
			json === undefined
				? {
						problems: [
							`${file} is missing. Each voting method's directory holds its catalogue entry.`,
						],
					}
				: readCatalogueEntry(file, json);
		const versioned = directoryCheck(files, specsLayout(directory, entry?.name));
		violations.push(...versioned.violations);
		if (problems !== undefined) {
			violations.push(...problems);
			isComplete = false;
			continue;
		}
		namedFamilies.add(entry.family);
		for (const { reference } of citationsOf(entry)) {
			citedReferences.add(reference);
		}
		violations.push(
			...unknownNameViolations(file, entry, existing),
			...expectedParameterViolations(file, entry, existing, versioned.present.length > 0),
			...versioned.versions.flatMap((spec) => specVersionViolations(entry, spec, existing)),
			...criteriaLinkViolations(files.root, entry, versioned.versions.at(-1)),
		);
		named.push([file, entry.name]);
	}
	return {
		violations: [...violations, ...sharedNameViolations(named, 'voting methods')],
		namedFamilies,
		citedReferences,
		isComplete,
	};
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
	return fragmentsLinkedFromSections(root, pageFile, page, datasetsFile, 'normative');
}

/**
Checks the files in docs/methods/ (docs/methods/README.md, "What each file holds"): the ballot types and the tie-break framework, whose versions run from 1 with no gaps, the templates, the families, the voting criteria, the golden datasets, the reference list and the catalogue, with each voting method's spec versions. Every family has a voting method, and every reference is cited by a catalogue entry or a scenario, or linked from a page in docs/. Those two are checked only once every catalogue entry can be read, so that a problem in an entry isn't reported again as a family or a reference that nothing uses. The scenarios' own rules are in scripts/lib/scenarios.ts, and what never changes once it's merged is in scripts/lib/merged.ts.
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
	];
}
