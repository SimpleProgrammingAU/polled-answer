// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What never changes in docs/methods/ once it's merged (docs/methods/README.md, "What never changes"), checked by comparing the files where the branch left the main branch with what's there now. scripts/lib/methods.ts and scripts/lib/scenarios.ts check the files as they are today. A file from the main branch is read without today's schemas, so that one an older schema accepted can still be compared.

import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Heading, RootContent } from 'mdast';

import { readCatalogueEntry, type CatalogueEntry } from '../../packages/api/src/method-files.ts';
import { fieldsIn, fieldsOf, itemsIn, parsed } from './json.ts';
import { fragmentsLinkedFromSections, linkedFragments } from './links.ts';
import {
	comparableBlocks,
	comparableSection,
	headingsByNode,
	parseMarkdown,
	sectionsIn,
	textOf,
	writtenText,
} from './markdown.ts';
import {
	ballotTypesDirectory,
	datasetsFile,
	methodsDirectory,
	quoted,
	referencesFile,
	referencesPageFile,
	scenariosDirectory,
	specsDirectory,
	tieBreaksDirectory,
	type MethodsFiles,
} from './methods.ts';
import { citationsOf, referencesCitedBy, sameYearStem } from './references.ts';
import { versionFileName } from './versioned-pages.ts';

/** The repository where the branch left the main branch, which the check compares merged versions with. */
export interface BaseFiles {
	/** The path of every file in docs/ there, from the repository's root. */
	readonly files: readonly string[];
	/**
	Reads a file there.
	@param file - Its path from the repository's root, such as `docs/methods/ballot-types/1.md`.
	@returns Its text, without a byte-order mark (`withoutByteOrderMark` in scripts/lib/workspace.ts), or nothing when there's no such file.
	@throws An {@link Error} with what Git says when it can't read the file.
	*/
	read(file: string): string | undefined;
}

/** What the check reads: the repository's files, and the files where the branch left the main branch. */
export interface BranchFiles extends MethodsFiles {
	/** The files where the branch left the main branch, or, when they can't be read, why not, as a sentence for the message. */
	readonly base: BaseFiles | string;
}

// Where docs/methods/README.md says what never changes.
const neverChanges = 'docs/methods/README.md, "What never changes"';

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

// The parts of a ballot set that never change once it's merged, with what each is called in a message.
const frozenBallotSetParts = {
	options: 'options',
	lotOrder: 'lot order',
	ballots: 'ballots',
} as const;

// Why a merged scenario's ballots never change, which ends each message about one.
const scenarioStays =
	'A merged scenario stays, with the same ballot sets, since lessons link to it and quote its numbers: other ballots make another scenario (docs/methods/README.md, "A scenario")';

/**
Whether a file is a version's page or JSON in one of docs/methods/'s versioned directories: the ballot types', the tie-break framework's, or a voting method's.
@param file - The file's path from the repository's root.
@returns Whether it's a version's file.
*/
function isVersionedFile(file: string): boolean {
	const directory = path.posix.dirname(file);
	const isVersioned =
		[ballotTypesDirectory, tieBreaksDirectory].includes(directory) ||
		path.posix.dirname(directory) === specsDirectory;
	return isVersioned && versionFileName(path.posix.basename(file)) !== undefined;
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
Whether a file is a voting method's catalogue entry, `specs/<method>/method.json`.
@param file - The file's path from the repository's root.
@returns Whether it is.
*/
function isCatalogueEntry(file: string): boolean {
	return isVotingMethodFile(file) && path.posix.basename(file) === 'method.json';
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
Whether a file is a scenario's, directly in docs/methods/scenarios/.
@param file - The file's path from the repository's root.
@returns Whether it is.
*/
function isScenario(file: string): boolean {
	return path.posix.dirname(file) === scenariosDirectory;
}

/**
Checks that each of some merged files hasn't changed, by comparing each one where the branch left the main branch with what's there now.
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@param isCompared - Whether to compare a file there, from its path from the repository's root.
@param violationsIn - Says what's changed in a file, from its path, its text there and its text now, or nothing in place of that when it's gone.
@returns A message for each change, and for each file that can't be read where the branch left the main branch, or none.
@throws An {@link AssertionError} when `violationsIn` does.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
*/
function comparedViolations(
	files: MethodsFiles,
	base: BaseFiles,
	isCompared: (file: string) => boolean,
	violationsIn: (file: string, before: string, after: string | undefined) => string[],
): string[] {
	return base.files
		.filter((file) => isCompared(file))
		.flatMap((file) => {
			const before = base.read(file);
			return before === undefined
				? [
						`${file} can't be read where the branch left the main branch, so nothing checks that it hasn't changed since it was merged.`,
					]
				: violationsIn(file, before, files.read(file));
		});
}

/**
Checks that a voting method's ballot type, and whether it elects one winner or several, are what they were where the branch left the main branch, when it had a spec version there (docs/methods/README.md, "A catalogue entry").
@param file - The catalogue entry's path from the repository's root.
@param entry - The catalogue entry, which has its shape.
@param base - The files where the branch left the main branch.
@returns A message for each that changed, or none.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
*/
function fixedFieldViolations(file: string, entry: CatalogueEntry, base: BaseFiles): string[] {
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
Checks each voting method's fixed fields, as `fixedFieldViolations` does. An entry that has something wrong with it today isn't compared, since `methodsViolations` reports it. Nor is one that's gone: `methodsViolations` reports it when its directory is still there, and `comparedViolations` each of its merged versions' files that went with the directory.
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@returns A message for each field that changed, or none.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
*/
function fixedFieldsCheck(files: MethodsFiles, base: BaseFiles): string[] {
	return base.files
		.filter((file) => isCatalogueEntry(file))
		.flatMap((file) => {
			const { contents: entry } = readCatalogueEntry(file, files.read(file) ?? '');
			return entry === undefined ? [] : fixedFieldViolations(file, entry, base);
		});
}

/** A normative section of a versioned page, as {@link normativeSections} gives it. */
export interface NormativeSection {
	/** Its heading's text, for the messages. */
	readonly heading: string;
	/** The section as data to compare, as `comparableSection` gives it. */
	readonly comparable: unknown;
}

/**
Lists a versioned page's normative sections: every section that isn't explanatory, as `sectionsIn` reads them. Lines that end in CRLF are read as ending in LF, as Git checks them out, so a copy saved on Windows compares the same.
@param pageFile - The page's path from the repository's root, for the parser's messages.
@param page - The page's text.
@returns Its normative sections, in order.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const headings = normativeSections('docs/methods/tie-breaks/1.md', '# Tie-break framework, version 1\n\n## About\n\n_This section is explanatory._\n\n## The seed\n\n32 bytes.').map(({ heading }) => heading); // ['The seed']
```
*/
export function normativeSections(pageFile: string, page: string): NormativeSection[] {
	return sectionsIn(parseMarkdown(page.replaceAll('\r\n', '\n'), pageFile))
		.filter(({ isExplanatory }) => !isExplanatory)
		.map((section) => {
			const heading = textOf(section.heading);
			return { heading, comparable: comparableSection(section) };
		});
}

/**
Checks that a merged version's file hasn't changed (docs/methods/README.md, "What never changes"). A page's normative sections are the same, comparing their text rather than where their links lead, and JSON holds the same values. Its title and its explanatory sections may change.
@param file - The file's path from the repository's root: a version's `<n>.md` or `<n>.json`.
@param before - Its text where the branch left the main branch.
@param after - Its text now, or nothing when it's gone.
@returns A message for the first change, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
unchangedViolations('docs/methods/tie-breaks/1.md', '# Tie-break framework, version 1\n\n## The seed\n\n32 bytes.', '# Tie-break framework, version 1\n\n## The seed\n\n64 bytes.'); // ['docs/methods/tie-breaks/1.md\'s normative section "The seed" has changed since it was merged. A normative section never changes: a change is a new version (docs/methods/README.md, "What never changes").']
```
*/
export function unchangedViolations(
	file: string,
	before: string,
	after: string | undefined,
): string[] {
	if (after === undefined) {
		return [
			`${file} is gone, though it was merged. A version's files stay, so that whatever names the version can still be checked against it (docs/methods/README.md, "Spec versions").`,
		];
	}
	if (file.endsWith('.json')) {
		const was = parsed(before);
		const is = parsed(after);
		const isSame =
			was === undefined || is === undefined ? before === after : isDeepStrictEqual(was, is);
		return isSame
			? []
			: [
					`${file} has changed since it was merged. A version's JSON never changes: a change is a new version (${neverChanges}).`,
				];
	}
	const was = normativeSections(file, before);
	const is = normativeSections(file, after);
	const at = Array.from({ length: Math.max(was.length, is.length) }, (_, index) => index).find(
		(index) => !isDeepStrictEqual(was[index]?.comparable, is[index]?.comparable),
	);
	if (at === undefined) {
		return [];
	}
	const old = was[at];
	const now = is[at];
	// A section added before the old one moves it one place later, and a section removed moves the next one into its place.
	const isAdded = old === undefined || isDeepStrictEqual(old.comparable, is[at + 1]?.comparable);
	const isRemoved =
		now === undefined || isDeepStrictEqual(was[at + 1]?.comparable, now.comparable);
	let change = `${file}'s normative section "${String(old?.heading)}" has changed since it was merged.`;
	if (isAdded && now !== undefined) {
		change = `${file} has a normative section, "${now.heading}", that it didn't have when it was merged.`;
	} else if (isRemoved && old !== undefined) {
		change = `${file} no longer has the normative section "${old.heading}", which it had when it was merged.`;
	}
	return [
		`${change} A normative section never changes: a change is a new version (${neverChanges}).`,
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
function scenarioViolations(file: string, before: string, after: string | undefined): string[] {
	if (after === undefined) {
		return [`${file} is gone, though it was merged. ${scenarioStays}.`];
	}
	const now = ballotSetsIn(after);
	return [...ballotSetsIn(before)].flatMap(([id, was]) => {
		const is = now.get(id);
		if (is === undefined) {
			return [
				`${file} no longer has the ballot set "${String(id)}", which it had when it was merged. ${scenarioStays}.`,
			];
		}
		return Object.entries(frozenBallotSetParts)
			.filter(([part]) => !isDeepStrictEqual(was[part], is[part]))
			.map(
				([, called]) =>
					`${file}'s ballot set "${String(id)}" has changed its ${called} since it was merged. ${scenarioStays}.`,
			);
	});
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
Finds the fragments each spec version's page where the branch left the main branch names in a file, there and now, by linking them from its normative sections, as `fragmentsLinkedFromSections` finds them.
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@param target - The file the pages' links lead to, from the repository's root.
@returns Each page's, in the order the main branch lists them, apart from a page there that can't be read, which `comparedViolations` reports.
@throws An {@link AssertionError} when the Markdown parser fails.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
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
							was: fragmentsLinkedFromSections(
								files.root,
								pageFile,
								before,
								target,
								'normative',
							),
							is:
								after === undefined
									? undefined
									: fragmentsLinkedFromSections(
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
@returns A message for each golden dataset it no longer names, or names now and didn't, or none. A page that's gone is reported by `unchangedViolations`.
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
@param base - The files where the branch left the main branch.
@returns A message for each change, and one when docs/methods/datasets.md is listed where the branch left the main branch but can't be read there, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a golden dataset's heading.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
*/
function datasetsUnchangedCheck(files: MethodsFiles, base: BaseFiles): string[] {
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
@returns A message for each reference it no longer cites, or that no identifier holds now, and each it cites now and didn't, or none. A page that's gone is reported by `unchangedViolations`.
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
	if (isCatalogueEntry(file)) {
		return 'catalogue entry';
	}
	return isScenario(file) ? 'scenario' : undefined;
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
			? fragmentsLinkedFromSections(root, pageFile, page, referencesPageFile, 'explanatory')
			: linkedFragments(root, pageFile, page, referencesPageFile);
	};
	return staleCitations(cited(was), cited(is), moved).map(
		([id, followedId]) =>
			`${pageFile} links to the reference "${id}", as it did where the branch left the main branch, when "${id}" named another work. ${movedCitationAdvice(id, followedId)}`,
	);
}

/**
Checks that no catalogue entry, scenario or page in docs/ that cited a reference where the branch left the main branch still cites it by an identifier that's passed to another work since, as `staleCitations` finds them (docs/methods/README.md, "References"). A merged spec version's normative sections are left to `citationViolations`. Only what a place cited where the branch left the main branch is compared, so a citation added since, in a new place or one that was there, isn't: one written against the old letters on another branch, which then merges the main branch in, isn't caught.
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@param before - Each reference's entry there, as `referenceEntries` reads them.
@param now - Each reference's entry now.
@returns A message for each citation in a catalogue entry or a scenario, and each page, that still cites such an identifier, or none. A place that's gone, or that can't be read where the branch left the main branch, isn't compared.
@throws An {@link AssertionError} when the Markdown parser fails.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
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
Checks that each merged spec version's normative sections cite the references they did where the branch left the main branch, as `citationViolations` checks them, and that no other place still cites a reference by an identifier that's passed to another work since, as `followedCitationsCheck` checks them (docs/methods/README.md, "References").
@param files - The files the check reads.
@param base - The files where the branch left the main branch.
@returns A message for each change, and one when docs/methods/references.json is listed where the branch left the main branch but can't be read there, or none. When the list can't be read now, `methodsViolations` says so, and nothing is compared.
@throws An {@link AssertionError} when the Markdown parser fails.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
*/
function citationsUnchangedCheck(files: MethodsFiles, base: BaseFiles): string[] {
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
Checks that nothing merged in docs/methods/ has changed since the branch left the main branch, apart from what may (docs/methods/README.md, "What never changes"). Each version keeps its normative sections and its JSON, each voting method with a spec version its ballot type and whether it elects one or several, each golden dataset that a merged spec version names what it holds, and each scenario its ballot sets. A merged spec version's normative sections name the same golden datasets and cite the same references. No catalogue entry, scenario or page in docs/ still cites a reference by an identifier that's passed to another work since.
@param files - The files the check reads.
@returns A message for each change, or none, or one that says why there's nothing to compare with when the main branch's files can't be read.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a golden dataset's heading.
@throws An {@link Error} with what Git says when it can't read a file where the branch left the main branch.
@example
```ts
const page = '# Tie-break framework, version 1\n\n## The seed\n\n32 bytes.';
const base = { files: ['docs/methods/tie-breaks/1.md'], read: () => page };
mergedViolations({ list: () => [], read: () => page, pages: [], root: process.cwd(), base }); // []
```
*/
export function mergedViolations(files: BranchFiles): string[] {
	const { base } = files;
	if (typeof base === 'string') {
		return [
			`Nothing checks that a merged version in ${methodsDirectory} hasn't changed, since the files where the branch left the main branch can't be read: ${base}`,
		];
	}
	return [
		...fixedFieldsCheck(files, base),
		...comparedViolations(files, base, isVersionedFile, unchangedViolations),
		...datasetsUnchangedCheck(files, base),
		...citationsUnchangedCheck(files, base),
		...comparedViolations(files, base, isScenario, scenarioViolations),
	];
}
