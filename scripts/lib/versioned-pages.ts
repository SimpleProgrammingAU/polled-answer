// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What docs/methods/'s versioned pages share (docs/methods/README.md, "Spec versions"): the ballot
// types, the tie-break framework and each voting method's spec versions are numbered from 1 with no
// gaps, and each version's page starts with its title, followed directly by its first section.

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

/** How a directory of versioned pages is laid out. */
export interface VersionedLayout {
	/** The directory, from the repository's root, such as `docs/methods/ballot-types`. */
	readonly directory: string;
	/** What one version is called in the messages, such as `version of the ballot types`. */
	readonly what: string;
	/** Whether each version has its JSON, `<n>.json`, beside its page, `<n>.md`. */
	readonly hasJson: boolean;
	/** The other files the directory may hold, such as a voting method's `method.json`. */
	readonly others: readonly string[];
}

/** A version that has every file it needs. */
export interface VersionFiles {
	/** Its number. */
	readonly version: number;
	/** Its page's path from the repository's root. */
	readonly pageFile: string;
	/** Its page's text. */
	readonly page: string;
	/** Its JSON's path from the repository's root. */
	readonly jsonFile: string;
	/** Its JSON's text, or `''` when the layout has no JSON. */
	readonly json: string;
}

/** What {@link versionedDirectoryCheck} finds. */
export interface VersionedDirectory {
	/** A message for each problem. */
	readonly violations: string[];
	/** The versions that have every file they need, in order. */
	readonly versions: readonly VersionFiles[];
}

// A version's file, `<n>.json` or `<n>.md`, where `n` is a whole number from 1 without leading zeros.
const versionFile = /^(?<version>[1-9]\d*)\.(?<extension>json|md)$/v;

/**
Lists numbers as a sentence does, such as `1, 2 or 4`.
@param numbers - The numbers, in order, at least one.
@returns Them, with `or` before the last.
*/
function either(numbers: readonly number[]): string {
	const written = numbers.map(String);
	const last = written.pop();
	return written.length === 0 ? String(last) : `${written.join(', ')} or ${String(last)}`;
}

/**
Checks a directory of versioned pages: it holds only each version's page, `<n>.md`, its JSON, `<n>.json`, when the layout has one, and the layout's other files. Every version has each file it needs, and the versions run from 1 with no gaps.
@param layout - How the directory is laid out.
@param entries - What's in it.
@param read - Gives the text of a file in it by name, or nothing when there's no such file.
@returns A message for each problem, and the versions that have every file they need, with their text.
@example
```ts
const layout = { directory: 'docs/methods/tie-breaks', what: 'version of the tie-break framework', hasJson: false, others: [] };
const { violations } = versionedDirectoryCheck(layout, [{ name: '2.md', isFile: () => true }], () => '# Tie-break framework, version 2'); // ['docs/methods/tie-breaks has no version of the tie-break framework numbered 1, though it has 2. Versions are numbered from 1, with no gaps.']
```
*/
export function versionedDirectoryCheck(
	layout: VersionedLayout,
	entries: readonly DirectoryEntry[],
	read: (name: string) => string | undefined,
): VersionedDirectory {
	const { directory, what, hasJson, others } = layout;
	const pages = new Set<number>();
	const withJson = new Set<number>();
	const strays: string[] = [];
	for (const entry of entries) {
		const groups = entry.isFile() ? versionFile.exec(entry.name)?.groups : undefined;
		if (groups?.extension === 'md') {
			pages.add(Number(groups.version));
		} else if (groups !== undefined && hasJson) {
			withJson.add(Number(groups.version));
		} else if (!entry.isFile() || !others.includes(entry.name)) {
			const kinds = hasJson ? 'page or JSON' : 'page';
			const files = hasJson ? '<n>.md and <n>.json' : '<n>.md';
			const allowed = [...others, `a version's ${kinds}`].join(', or ');
			strays.push(
				`${directory}/${entry.name} isn't ${allowed}. Each ${what} is ${files}, where n is a whole number from 1.`,
			);
		}
	}
	const numbers = [...pages.union(withJson)].toSorted((one, other) => one - other);
	const missing: string[] = [];
	const versions: VersionFiles[] = [];
	for (const version of numbers) {
		const pageFile = `${directory}/${String(version)}.md`;
		const jsonFile = `${directory}/${String(version)}.json`;
		const page = pages.has(version) ? read(`${String(version)}.md`) : undefined;
		let json: string | undefined = '';
		if (hasJson) {
			json = withJson.has(version) ? read(`${String(version)}.json`) : undefined;
		}
		if (page === undefined) {
			missing.push(`${pageFile} is missing. Each ${what} has a page beside its JSON.`);
		}
		if (json === undefined) {
			missing.push(`${jsonFile} is missing. Each ${what} has its JSON beside its page.`);
		}
		if (page !== undefined && json !== undefined) {
			versions.push({ version, pageFile, page, jsonFile, json });
		}
	}
	const highest = numbers.at(-1) ?? 0;
	const gaps = Array.from({ length: highest }, (_, index) => index + 1).filter(
		(version) => !pages.has(version) && !withJson.has(version),
	);
	const gapViolations =
		gaps.length === 0
			? []
			: [
					`${directory} has no ${what} numbered ${either(gaps)}, though it has ${String(highest)}. Versions are numbered from 1, with no gaps.`,
				];
	return { violations: [...strays, ...missing, ...gapViolations], versions };
}

/**
Checks that a versioned page starts with its title, a `#` heading whose text is exactly the title it's given, followed directly by its first `##` section, so that every part of the page is in a section that's normative or explanatory (docs/methods/README.md, "What never changes").
@param pageFile - The page's path from the repository's root, for the messages.
@param page - The page's text.
@param title - The title it has, such as `Ballot types, version 1`.
@param what - What the page is, for the messages, such as `version of the ballot types`.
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
	what: string,
): string[] {
	const [first, second] = parseMarkdown(page, pageFile).children;
	if (first?.type !== 'heading' || first.depth !== 1) {
		return [
			`${pageFile} doesn't start with its title, a # heading. A ${what} starts with its title, "${title}".`,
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
	return [...named, ...sectioned];
}
