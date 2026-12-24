// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// How docs/methods/'s versioned pages are laid out (docs/methods/README.md, "Spec versions"): the
// ballot types, the tie-break framework and each voting method's spec versions are numbered from 1
// with no gaps, and each version's page starts with its title, followed directly by its first
// section. What never changes once a version is merged is in merged.ts.

import type { Heading } from 'mdast';

import { parseMarkdown, textOf, writtenText } from './markdown.ts';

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

/**
How a directory of versioned pages is laid out.
@typeParam HasJson - Whether each version has its JSON beside its page.
*/
export interface VersionedLayout<HasJson extends boolean = boolean> {
	/** The directory, from the repository's root, such as `docs/methods/ballot-types`. */
	readonly directory: string;
	/** What one version is called in the messages, such as `version of the ballot types`. */
	readonly kind: string;
	/** Whether each version has its JSON, `<n>.json`, beside its page, `<n>.md`. */
	readonly hasJson: HasJson;
	/** The other files the directory may hold, such as a voting method's `method.json`. */
	readonly others: readonly string[];
	/**
	Gives a version's title, which its page starts with.
	@param version - The version's number.
	@returns The title, such as `Ballot types, version 1`, or nothing when it isn't known, as when a voting method's catalogue entry has problems of its own.
	*/
	title(version: number): string | undefined;
}

/** A version's JSON, `<n>.json`. */
export interface VersionJson {
	/** Its path from the repository's root. */
	readonly file: string;
	/** Its text. */
	readonly text: string;
}

/**
A version's JSON when its layout has one, and nothing when it doesn't.
@typeParam HasJson - Whether the layout has JSON beside each page.
*/
export type JsonOf<HasJson extends boolean> = HasJson extends true ? VersionJson : undefined;

/**
A version that has every file it needs.
@typeParam File - Its JSON file, when its layout has one, or `undefined`.
*/
export interface VersionFiles<File extends VersionJson | undefined = VersionJson | undefined> {
	/** Its number. */
	readonly version: number;
	/** Its page's path from the repository's root. */
	readonly pageFile: string;
	/** Its page's text. */
	readonly page: string;
	/** Its JSON, when its layout has one. */
	readonly json: File;
}

/**
What {@link versionedDirectoryCheck} finds.
@typeParam File - Each version's JSON file, when its layout has one, or `undefined`.
*/
export interface VersionedDirectory<
	File extends VersionJson | undefined = VersionJson | undefined,
> {
	/** A message for each problem. */
	readonly violations: string[];
	/** The versions that have every file they need, in order. */
	readonly versions: readonly VersionFiles<File>[];
	/** Every version that has a page or JSON, in order, whether or not it has every file it needs. */
	readonly present: readonly number[];
}

/** A version's file, as {@link versionFileName} reads its name. */
export interface VersionFileName {
	/** The version's number. */
	readonly version: number;
	/** Whether it's the version's page or its JSON. */
	readonly extension: 'md' | 'json';
}

// A version's file, `<n>.json` or `<n>.md`, where `n` is a whole number from 1 without leading zeros.
const versionFile = /^(?<version>[1-9]\d*)\.(?<extension>json|md)$/v;

/**
Reads a version's file's name: `<n>.md` or `<n>.json`, where `n` is a whole number from 1 without leading zeros.
@param name - The file's name, without its directory.
@returns Its version and extension, or nothing when it isn't a version's file.
@example
```ts
versionFileName('12.json'); // { version: 12, extension: 'json' }
```
*/
export function versionFileName(name: string): VersionFileName | undefined {
	const groups = versionFile.exec(name)?.groups;
	return groups === undefined
		? undefined
		: { version: Number(groups.version), extension: groups.extension === 'md' ? 'md' : 'json' };
}

/**
Lists items as a sentence does, such as `1, 2 or 4`.
@param items - The items, in order, at least one.
@returns Them, with `or` before the last.
*/
function orList(items: readonly string[]): string {
	const listed = [...items];
	const last = listed.pop();
	return listed.length === 0 ? String(last) : `${listed.join(', ')} or ${String(last)}`;
}

/**
Finds the numbers missing below the highest of some numbers, from 1, without listing every one of a long run.
@param numbers - The numbers, at least 1 each, in order.
@returns Each missing number, or `a to b` for a run of three or more, in order.
*/
function gapsIn(numbers: readonly number[]): string[] {
	const gaps: string[] = [];
	let next = 1;
	for (const number of numbers) {
		const last = number - 1;
		if (last - next >= 2) {
			gaps.push(`${String(next)} to ${String(last)}`);
		} else {
			for (let missing = next; missing <= last; missing += 1) {
				gaps.push(String(missing));
			}
		}
		next = number + 1;
	}
	return gaps;
}

/**
Checks a directory of versioned pages: it holds only each version's page, `<n>.md`, its JSON, `<n>.json`, when the layout has one, and the layout's other files. Every version has each file it needs, the versions run from 1 with no gaps, and each page starts with its title, as {@link versionTitleViolations} checks, when the layout knows it.
@typeParam HasJson - Whether each version has its JSON beside its page.
@param layout - How the directory is laid out.
@param entries - What's in it.
@param read - Gives the text of a file in it by name, or nothing when there's no such file.
@returns A message for each problem, and the versions that have every file they need, with their text.
@example
```ts
const layout = { directory: 'docs/methods/tie-breaks', kind: 'version of the tie-break framework', hasJson: false, others: [], title: (version: number) => `Tie-break framework, version ${String(version)}` };
const { violations } = versionedDirectoryCheck(layout, [{ name: '2.md', isFile: () => true }], () => '# Tie-break framework, version 2\n\n## About'); // ['docs/methods/tie-breaks has no version of the tie-break framework numbered 1, though it has 2. Versions are numbered from 1, with no gaps.']
```
*/
export function versionedDirectoryCheck<HasJson extends boolean>(
	layout: VersionedLayout<HasJson>,
	entries: readonly DirectoryEntry[],
	read: (name: string) => string | undefined,
): VersionedDirectory<JsonOf<HasJson>> {
	const { directory, kind, hasJson, others } = layout;
	const pages = new Set<number>();
	const withJson = new Set<number>();
	const strays: string[] = [];
	for (const entry of entries) {
		const named = entry.isFile() ? versionFileName(entry.name) : undefined;
		if (named?.extension === 'md') {
			pages.add(named.version);
		} else if (named !== undefined && hasJson) {
			withJson.add(named.version);
		} else if (!entry.isFile() || !others.includes(entry.name)) {
			const kinds = hasJson ? 'page or JSON' : 'page';
			const files = hasJson ? '<n>.md and <n>.json' : '<n>.md';
			const allowed = [...others, `a version's ${kinds}`].join(', or ');
			strays.push(
				`${directory}/${entry.name} isn't ${allowed}. Each ${kind} is ${files}, where n is a whole number from 1.`,
			);
		}
	}
	const numbers = [...pages.union(withJson)].toSorted((one, other) => one - other);
	const missing: string[] = [];
	const versions: VersionFiles[] = [];
	for (const version of numbers) {
		const pageFile = `${directory}/${String(version)}.md`;
		const page = pages.has(version) ? read(`${String(version)}.md`) : undefined;
		if (page === undefined) {
			missing.push(`${pageFile} is missing. Each ${kind} has a page beside its JSON.`);
		}
		const jsonFile = `${directory}/${String(version)}.json`;
		const text = withJson.has(version) ? read(`${String(version)}.json`) : undefined;
		const json = text === undefined ? undefined : { file: jsonFile, text };
		if (hasJson && json === undefined) {
			missing.push(`${jsonFile} is missing. Each ${kind} has its JSON beside its page.`);
		} else if (page !== undefined) {
			versions.push({ version, pageFile, page, json });
		}
	}
	const gaps = gapsIn(numbers);
	const gapViolations =
		gaps.length === 0
			? []
			: [
					`${directory} has no ${kind} numbered ${orList(gaps)}, though it has ${String(numbers.at(-1))}. Versions are numbered from 1, with no gaps.`,
				];
	const titled = versions.flatMap(({ version, pageFile, page }) => {
		const title = layout.title(version);
		return title === undefined ? [] : versionTitleViolations(pageFile, page, title, kind);
	});
	// Each version has its JSON exactly when the layout says so, as the loop above makes sure.
	const found = {
		violations: [...strays, ...missing, ...gapViolations, ...titled],
		versions,
		present: numbers,
	};
	return found as unknown as VersionedDirectory<JsonOf<HasJson>>;
}

/**
Checks that a versioned page starts with its title, a `#` heading whose text is exactly the title it's given, followed directly by its first `##` section, and has no other `#` heading, so that every part of the page is in a section that's normative or explanatory (docs/methods/README.md, "What never changes").
@param pageFile - The page's path from the repository's root, for the messages.
@param page - The page's text, without a byte-order mark, as `readText` (scripts/lib/workspace.ts) reads it.
@param title - The title it has, such as `Ballot types, version 1`.
@param kind - What the page is, for the messages, such as `version of the ballot types`.
@returns A message for each problem, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or doesn't place a heading's text.
@example
```ts
versionTitleViolations('docs/methods/tie-breaks/1.md', '# Tie-break framework, version 1\n\nTies happen.\n\n## About tie-breaks', 'Tie-break framework, version 1', 'version of the tie-break framework'); // ["docs/methods/tie-breaks/1.md's title isn't followed directly by a ## section. Everything after the title is in a section, which is normative unless it says it's explanatory."]
```
*/
export function versionTitleViolations(
	pageFile: string,
	page: string,
	title: string,
	kind: string,
): string[] {
	const [first, second, ...rest] = parseMarkdown(page, pageFile).children;
	if (first?.type !== 'heading' || first.depth !== 1) {
		return [
			`${pageFile} doesn't start with its title, a # heading. A ${kind} starts with its title, "${title}".`,
		];
	}
	const written = writtenText(first, page);
	const named = written === title ? [] : [`${pageFile}'s title is "${written}", not "${title}".`];
	const sectioned =
		second?.type === 'heading' && second.depth === 2
			? []
			: [
					`${pageFile}'s title isn't followed directly by a ## section. Everything after the title is in a section, which is normative unless it says it's explanatory.`,
				];
	const titles = [second, ...rest].filter(
		(node): node is Heading => node?.type === 'heading' && node.depth === 1,
	);
	const retitled = titles.map(
		(node) =>
			`${pageFile} has a # heading, "${textOf(node)}", after its title. A versioned page has one title, and everything after it is in a ## section.`,
	);
	return [...named, ...sectioned, ...retitled];
}
