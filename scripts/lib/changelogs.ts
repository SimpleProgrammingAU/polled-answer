// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import { MarkdownLanguage } from '@eslint/markdown';
import type { Heading, Nodes, RootContent } from 'mdast';

import { compareVersions, exactVersion, releaseVersion, type Version } from './versions.ts';

/** A changelog's `##` heading, and what follows it up to the next `#` or `##` heading. */
interface Section {
	/** The heading's text as written, Markdown and all, such as `0.1.0`. */
	readonly text: string;
	/** The heading's line, counting from 1. */
	readonly line: number;
	/** The version the heading names, or nothing when it doesn't name one. */
	readonly version: Version | undefined;
	/** Whether the section lists a change: a list item with something in it. */
	readonly hasChanges: boolean;
}

// Parses Markdown as eslint.config.js does, so a heading here is a heading there.
const markdown = new MarkdownLanguage({ mode: 'gfm' });
const languageOptions = { frontmatter: 'yaml' } as const;

// A package that has never been released, whose changelog the check doesn't require.
const neverReleased: Version = [0, 0, 0];

// The heading of the section that lists a package's changes since its last package release.
const unreleasedHeading = 'Unreleased';

// Whether a node holds a change: a list item with something in it.
function hasChange(node: Nodes): boolean {
	return (
		(node.type === 'listItem' && node.children.length > 0) ||
		('children' in node && node.children.some((child) => hasChange(child)))
	);
}

// A heading's text as written, so `` ## `0.1.0` `` and `## [0.1.0](…)` don't read as versions.
function writtenText(heading: Heading, changelog: string): string {
	const start = heading.children.at(0)?.position?.start.offset;
	const end = heading.children.at(-1)?.position?.end.offset;
	return start === undefined ? '' : changelog.slice(start, end);
}

/**
Reads a changelog's `##` sections.
@param changelog - The changelog's text.
@returns Each `##` heading's section, in order.
@throws An {@link AssertionError} when the Markdown parser fails, or gives a heading no position.
*/
function sectionsOf(changelog: string): Section[] {
	const result = markdown.parse(
		{ path: 'CHANGELOG.md', physicalPath: 'CHANGELOG.md', body: changelog, bom: false },
		{ languageOptions },
	);
	assert.ok(result.ok, 'The Markdown parser failed on a changelog.');
	const sections: { heading: Heading; body: RootContent[] }[] = [];
	let body: RootContent[] | undefined;
	for (const node of result.ast.children) {
		if (node.type === 'heading' && node.depth <= 2) {
			body = node.depth === 2 ? [] : undefined;
			if (body !== undefined) {
				sections.push({ heading: node, body });
			}
		} else {
			body?.push(node);
		}
	}
	return sections.map(({ heading, body: content }) => {
		assert.ok(heading.position, 'The Markdown parser gave a heading no position.');
		const text = writtenText(heading, changelog);
		return {
			text,
			line: heading.position.start.line,
			version: exactVersion(text),
			hasChanges: content.some((node) => hasChange(node)),
		};
	});
}

/**
Checks that a version comes below the one above it, so versions go newest first.
@param at - Where the version's heading is, as `file:line:`.
@param version - The version its heading names.
@param text - Its heading's text, as written.
@param above - The nearest section above that names a version, if there is one.
@returns A message when the version isn't older than the one above, or none.
*/
function orderViolations(
	at: string,
	version: Version,
	text: string,
	above: Section | undefined,
): string[] {
	if (above?.version === undefined) {
		return [];
	}
	const order = compareVersions(version, above.version);
	if (order === 0) {
		return [
			`${at} ${text} already has a section, on line ${String(above.line)}. Give each version one.`,
		];
	}
	return order > 0
		? [
				`${at} ${text} is newer than ${above.text}, on line ${String(above.line)}. List versions newest first.`,
			]
		: [];
}

/**
Checks that an `## Unreleased` section comes first, and only once.
@param at - Where its heading is, as `file:line:`.
@param first - The changelog's first section, or nothing when this is it.
@param earlierUnreleased - The `## Unreleased` section above this one, if there is one.
@returns A message when another section is above it, or none.
*/
function unreleasedViolations(
	at: string,
	first: Section | undefined,
	earlierUnreleased: Section | undefined,
): string[] {
	if (earlierUnreleased !== undefined) {
		return [
			`${at} Unreleased already has a section, on line ${String(earlierUnreleased.line)}. Keep one.`,
		];
	}
	return first === undefined
		? []
		: [`${at} Unreleased is below ${first.text}, on line ${String(first.line)}. Put it first.`];
}

/**
Checks that a package's changelog covers its version (CONTRIBUTING.md, "Changelogs"). A package at
0.0.0 has never been released, so the check doesn't require a changelog. Otherwise its
`CHANGELOG.md` has a `## X.Y.Z` section for the package's version, ignoring any prerelease or build
suffix. Every `##` heading names a version, written `X.Y.Z`, newest first and none newer than the
package, except an `## Unreleased` section, which lists the changes since the package was last
released and comes first, once. Each section lists at least one change.
@param directory - The package's directory, from the repository's root, such as `packages/api`.
@param version - The version in its package.json, or nothing (`''`) when it has none.
@param changelog - Its `CHANGELOG.md`, or nothing when it has none.
@returns A message for each way the changelog falls short, or none.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
changelogViolations('packages/engine', '0.1.0', undefined); // ['packages/engine/CHANGELOG.md is missing, and the package is at 0.1.0. Add one with a section for that version.']
```
*/
export function changelogViolations(
	directory: string,
	version: string,
	changelog: string | undefined,
): string[] {
	const file = `${directory}/CHANGELOG.md`;
	const release = releaseVersion(version);
	const violations =
		release === undefined
			? [
					`${directory}/package.json's version, ${JSON.stringify(version)}, isn't written X.Y.Z.`,
				]
			: [];
	const isReleased = release !== undefined && compareVersions(release, neverReleased) > 0;
	if (changelog === undefined) {
		if (isReleased) {
			violations.push(
				`${file} is missing, and the package is at ${version}. Add one with a section for that version.`,
			);
		}
		return violations;
	}
	const sections = sectionsOf(changelog);
	let above: Section | undefined;
	const [first] = sections;
	let unreleasedSection: Section | undefined;
	for (const section of sections) {
		const at = `${file}:${String(section.line)}:`;
		const isUnreleased = section.text === unreleasedHeading;
		if (isUnreleased) {
			violations.push(
				...unreleasedViolations(
					at,
					section === first ? undefined : first,
					unreleasedSection,
				),
			);
			unreleasedSection ??= section;
		} else if (section.version === undefined) {
			violations.push(
				`${at} "${section.text}" isn't a version. Each ## heading names one, such as ## 0.1.0, or is ## Unreleased.`,
			);
		} else {
			violations.push(...orderViolations(at, section.version, section.text, above));
			if (release !== undefined && compareVersions(section.version, release) > 0) {
				violations.push(
					`${at} ${section.text} is newer than the package, which is at ${version}.`,
				);
			}
			above = section;
		}
		if (!section.hasChanges) {
			violations.push(
				isUnreleased
					? `${at} Unreleased lists no changes. List each one as a list item, or delete the section.`
					: `${at} ${section.text} lists no changes. List each one as a list item.`,
			);
		}
	}
	if (isReleased && sections.every((section) => section.text !== release.join('.'))) {
		violations.push(`${file} has no section for ${release.join('.')}, the package's version.`);
	}
	return violations;
}
