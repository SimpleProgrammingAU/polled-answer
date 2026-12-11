// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import type { Heading, Nodes, RootContent } from 'mdast';

import { parseMarkdown, writtenText } from './markdown.ts';
import {
	compareVersions,
	exactVersion,
	releaseVersion,
	unreleased,
	type Version,
} from './versions.ts';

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

// A package that has never been released, whose changelog the check doesn't require.
const neverReleased: Version = [0, 0, 0];

// Whether a node holds a change: a list item with something in it.
function hasChange(node: Nodes): boolean {
	return (
		(node.type === 'listItem' && node.children.length > 0) ||
		('children' in node && node.children.some((child) => hasChange(child)))
	);
}

/**
Reads a changelog's `##` sections. A heading's text is read as written, so a version in a code span or a link doesn't read as a version.
@param changelog - The changelog's text, without a byte-order mark, as `readText` (scripts/lib/workspace.ts) reads it.
@returns Each `##` heading's section, in order.
@throws An {@link AssertionError} when the Markdown parser fails, or gives a heading no position.
*/
function sectionsOf(changelog: string): Section[] {
	const sections: { heading: Heading; body: RootContent[] }[] = [];
	let body: RootContent[] | undefined;
	for (const node of parseMarkdown(changelog, 'CHANGELOG.md').children) {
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
@param changelog - Its `CHANGELOG.md`, without a byte-order mark, as `packageChangelog` (scripts/lib/workspace.ts) reads it, or nothing when it has none.
@returns A message for each way the changelog falls short, or none.
@throws An {@link AssertionError} when the Markdown parser fails, or gives a heading no position.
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
		const isUnreleased = section.text === unreleased;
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

/**
Tells whether a package's changelog has an `## Unreleased` section, which lists the changes waiting
for its next package release. The heading is read as written, as `changelogViolations` reads it.
Lint's config calls it as it loads, so it never throws: a changelog the Markdown parser can't read
counts as having the section, and lint reports the changelog itself instead.
@param changelog - The changelog's text, without a byte-order mark, as `packageChangelog`
(scripts/lib/workspace.ts) reads it, or nothing when the package has none.
@returns Whether a `##` heading is `Unreleased`, or `true` when the parser fails on the changelog or
doesn't place a heading's text, or the text starts with a byte-order mark.
@example
```ts
hasUnreleased('# Changelog\n\n## Unreleased\n\n- A change.\n'); // true
```
*/
export function hasUnreleased(changelog: string | undefined): boolean {
	if (changelog === undefined) {
		return false;
	}
	try {
		return sectionsOf(changelog).some((section) => section.text === unreleased);
	} catch {
		return true;
	}
}
