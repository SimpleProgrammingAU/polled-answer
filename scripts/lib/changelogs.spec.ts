// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { changelogViolations, hasUnreleased } from './changelogs.ts';

const file = 'packages/api/CHANGELOG.md';

// A changelog with a title and an introduction, whose first section's heading is on line 5.
function changelog(...sections: string[]): string {
	return ['# Changelog', '', 'Changes to the package, by version.', '', ...sections].join('\n');
}

// A version's section, which takes four lines with one change.
function section(heading: string, ...body: string[]): string {
	return [`## ${heading}`, '', ...body, ''].join('\n');
}

// The violations in packages/api, at a version, with a changelog of these sections.
function violations(version: string, ...sections: string[]): string[] {
	return changelogViolations('packages/api', version, changelog(...sections));
}

describe('changelogViolations', () => {
	it.each([
		['a package at 0.0.0 without a changelog', '0.0.0', undefined],
		['a package at 0.0.0 with a changelog of no versions yet', '0.0.0', changelog()],
		[
			'a section for the package’s version',
			'0.1.0',
			changelog(section('0.1.0', '- A change.')),
		],
		[
			'versions newest first, with ### subsections',
			'1.1.0',
			changelog(
				section('1.1.0', '### Added', '', '- A route.', '', '### Fixed', '', '- A bug.'),
				section('1.0.0', '- The first stable version.'),
				section('0.1.0', '- A change.'),
			),
		],
		[
			'a ## inside a code block',
			'0.1.0',
			changelog(section('0.1.0', '- A change.', '', '```md', '## Unreleased', '```')),
		],
		[
			'a heading underlined with dashes',
			'0.1.0',
			changelog('0.1.0', '-----', '', '- A change.'),
		],
		[
			'a prerelease, whose changes go under the version it leads to',
			'1.1.0-rc.1',
			changelog(section('1.1.0', '- A change.'), section('1.0.0', '- Another.')),
		],
		[
			'an Unreleased section above the package’s version',
			'0.1.0',
			changelog(section('Unreleased', '- A change.'), section('0.1.0', '- Another.')),
		],
		[
			'a package at 0.0.0 with only an Unreleased section',
			'0.0.0',
			changelog(section('Unreleased', '- A change.')),
		],
	])('accepts %s', (_, version, text) => {
		expect(changelogViolations('packages/api', version, text)).toEqual([]);
	});

	it('rejects a package past 0.0.0 without a changelog', () => {
		expect(changelogViolations('packages/engine', '0.1.0', undefined)).toEqual([
			'packages/engine/CHANGELOG.md is missing, and the package is at 0.1.0. Add one with a section for that version.',
		]);
	});

	it.each([
		['0.2.0', changelog(section('0.1.0', '- A change.')), '0.2.0'],
		['1.1.0-rc.1', changelog(section('1.0.0', '- A change.')), '1.1.0'],
		['0.1.0', changelog(), '0.1.0'],
	])('rejects a package at %s without its section', (version, text, release) => {
		expect(changelogViolations('packages/api', version, text)).toEqual([
			`${file} has no section for ${release}, the package's version.`,
		]);
	});

	it.each([
		'unreleased',
		'[Unreleased]',
		'Unreleased changes',
		'v0.1.0',
		'0.1',
		'01.0.0',
		'1.0.0-rc.1',
		'`0.1.0`',
		'[0.1.0](https://example.com/0.1.0)',
		'0.1.0 - 2026-10-31',
		'',
	])('rejects the heading "## %s"', (heading) => {
		expect(
			violations('0.1.0', section(heading, '- A change.'), section('0.1.0', '- Another.')),
		).toEqual([
			`${file}:5: "${heading}" isn't a version. Each ## heading names one, such as ## 0.1.0, or is ## Unreleased.`,
		]);
	});

	it('rejects an Unreleased section below a version', () => {
		expect(
			violations(
				'0.1.0',
				section('0.1.0', '- A change.'),
				section('Unreleased', '- Another.'),
			),
		).toEqual([`${file}:9: Unreleased is below 0.1.0, on line 5. Put it first.`]);
	});

	it('rejects a second Unreleased section', () => {
		expect(
			violations(
				'0.1.0',
				section('Unreleased', '- A change.'),
				section('0.1.0', '- Another.'),
				section('Unreleased', '- A third.'),
			),
		).toEqual([`${file}:13: Unreleased already has a section, on line 5. Keep one.`]);
	});

	it('rejects an empty Unreleased section', () => {
		expect(
			violations(
				'0.1.0',
				section('Unreleased', 'Nothing yet.'),
				section('0.1.0', '- A change.'),
			),
		).toEqual([
			`${file}:5: Unreleased lists no changes. List each one as a list item, or delete the section.`,
		]);
	});

	it('rejects versions out of order', () => {
		expect(
			violations('0.2.0', section('0.1.0', '- A change.'), section('0.2.0', '- Another.')),
		).toEqual([`${file}:9: 0.2.0 is newer than 0.1.0, on line 5. List versions newest first.`]);
	});

	it('orders versions around a heading that isn’t one', () => {
		expect(
			violations(
				'0.2.0',
				section('0.1.0', '- A change.'),
				section('Notes', '- Another.'),
				section('0.2.0', '- A third.'),
			),
		).toEqual([
			`${file}:9: "Notes" isn't a version. Each ## heading names one, such as ## 0.1.0, or is ## Unreleased.`,
			`${file}:13: 0.2.0 is newer than 0.1.0, on line 5. List versions newest first.`,
		]);
	});

	it('rejects a version with two sections', () => {
		expect(
			violations('0.1.0', section('0.1.0', '- A change.'), section('0.1.0', '- Another.')),
		).toEqual([`${file}:9: 0.1.0 already has a section, on line 5. Give each version one.`]);
	});

	it.each([
		['0.1.0', changelog(section('0.2.0', '- A change.'), section('0.1.0', '- Another.'))],
		['0.0.0', changelog(section('0.2.0', '- A change.'))],
	])('rejects a version newer than a package at %s', (version, text) => {
		expect(changelogViolations('packages/api', version, text)).toEqual([
			`${file}:5: 0.2.0 is newer than the package, which is at ${version}.`,
		]);
	});

	it.each([
		['nothing', []],
		['only prose', ['Nothing much changed.']],
		['an empty list item', ['-']],
		['a list only after a # heading', ['# Notes', '', '- Not a change.']],
	])('rejects a section with %s', (_, body) => {
		expect(violations('0.1.0', section('0.1.0', ...body))).toEqual([
			`${file}:5: 0.1.0 lists no changes. List each one as a list item.`,
		]);
	});

	it.each(['', '1.0', 'latest'])('rejects a package version of %j', (version) => {
		expect(changelogViolations('packages/api', version, undefined)).toEqual([
			`packages/api/package.json's version, ${JSON.stringify(version)}, isn't written X.Y.Z.`,
		]);
	});

	it('checks the changelog of a package whose version it can’t read', () => {
		expect(
			violations('1.0', section('0.1.0', '- A change.'), section('0.2.0', '- Another.')),
		).toEqual([
			`packages/api/package.json's version, "1.0", isn't written X.Y.Z.`,
			`${file}:9: 0.2.0 is newer than 0.1.0, on line 5. List versions newest first.`,
		]);
	});
});

describe('hasUnreleased', () => {
	it('finds an Unreleased section', () => {
		const text = changelog(
			section('Unreleased', '- A change.'),
			section('0.1.0', '- Another.'),
		);
		expect(hasUnreleased(text)).toBe(true);
	});

	it.each([
		['no changelog', undefined],
		['a changelog of versions only', changelog(section('0.1.0', '- A change.'))],
		['a heading in a code span', changelog(section('`Unreleased`', '- A change.'))],
		['a heading in another case', changelog(section('unreleased', '- A change.'))],
		['a ### heading', changelog(section('0.1.0', '### Unreleased', '', '- A change.'))],
	])('finds none in %s', (_, text) => {
		expect(hasUnreleased(text)).toBe(false);
	});

	// Lint's config reads each changelog as it loads, so a throw would stop lint for every file.
	it('counts a heading the parser doesn’t place as an Unreleased section, rather than throwing', () => {
		const text = changelog(section('0.1.0 a/www.example.invalid', '- A change.'));
		expect(() => changelogViolations('packages/api', '0.1.0', text)).toThrow(/didn't place/v);
		expect(hasUnreleased(text)).toBe(true);
	});
});
