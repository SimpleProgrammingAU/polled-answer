// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { changelogViolations, hasUnreleased, releasedSectionViolations } from './changelogs.ts';
import { temporaryDirectory, temporaryRepo, type TemporaryRepo } from './temporary-repo.ts';
import { readText } from './workspace.ts';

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

const manifestFile = 'packages/api/package.json';

// The API's package.json at a version.
function manifest(version: string): string {
	return `${JSON.stringify({ name: '@polledanswer/api', version })}\n`;
}

// Tags the commit that's checked out as a package release, as whoever closes a release task does.
function tag(repo: TemporaryRepo, version: string, name = '@polledanswer/api'): void {
	repo.git('tag', '--annotate', `${name}@${version}`, '--message', `${name} ${version}`);
}

// A repository whose main branch has released 0.1.0, and has a change waiting for the next release.
function releasedOnce(): TemporaryRepo {
	const repo = temporaryRepo();
	repo.commit({
		[manifestFile]: manifest('0.1.0'),
		[file]: changelog(section('0.1.0', '- A route.')),
	});
	tag(repo, '0.1.0');
	repo.merge({
		[file]: changelog(section('Unreleased', '- A limit.'), section('0.1.0', '- A route.')),
	});
	return repo;
}

// Merges a release PR for 0.2.0, which renames the Unreleased section, without tagging it.
function release(repo: TemporaryRepo): void {
	repo.merge({
		[manifestFile]: manifest('0.2.0'),
		[file]: changelog(section('0.2.0', '- A limit.'), section('0.1.0', '- A route.')),
	});
}

// The same repository once 0.2.0 is released too.
function releasedTwice(): TemporaryRepo {
	const repo = releasedOnce();
	release(repo);
	tag(repo, '0.2.0');
	return repo;
}

function changed(version: string, line: number): string {
	return `${file}:${String(line)}: ${version}'s section isn't the one that its tag holds. A released version's section never changes: put it back as git show "@polledanswer/api@${version}:${file}" gives it, and list any change under ## Unreleased (CONTRIBUTING.md, "Changelogs").`;
}

// The violations in the released sections of a repository's packages/api.
function check(repo: TemporaryRepo): string[] {
	return releasedSectionViolations(repo.root, 'packages/api');
}

describe('releasedSectionViolations', () => {
	it('finds nothing wrong with released sections as they were', () => {
		expect(check(releasedOnce())).toEqual([]);
		expect(check(releasedTwice())).toEqual([]);
	});

	// Git merges this without a conflict, since the release renamed the heading and the branch added a line further down.
	it('rejects a change that a merge moved from Unreleased into the version released meanwhile', () => {
		const repo = releasedOnce();
		repo.git('switch', '--quiet', '--create', 'a-branch');
		repo.commit({
			[file]: changelog(
				section('Unreleased', '- A limit.', '- A header.'),
				section('0.1.0', '- A route.'),
			),
		});
		repo.git('switch', '--quiet', 'main');
		release(repo);
		tag(repo, '0.2.0');
		repo.git('merge', '--quiet', '--no-ff', '--message', 'Merge a branch', 'a-branch');
		expect(readText(path.join(repo.root, file))).toBe(
			changelog(
				section('0.2.0', '- A limit.', '- A header.'),
				section('0.1.0', '- A route.'),
			),
		);
		expect(check(repo)).toEqual([changed('0.2.0', 5)]);
	});

	it.each([
		['a word changed', ['- A path.']],
		['a change added', ['- A route.', '- Another.']],
		['a change removed', ['- Something else.']],
		['prose added', ['Our first.', '', '- A route.']],
		['a subheading added', ['### Added', '', '- A route.']],
		['a word put in a code span', ['- A `route`.']],
		['words between two comments', ['- A route.', '', '<!-- a --> Another. <!-- b -->']],
	])('rejects a released section with %s', (_, body) => {
		const repo = releasedTwice();
		repo.write({
			[file]: changelog(section('0.2.0', '- A limit.'), section('0.1.0', ...body)),
		});
		expect(check(repo)).toEqual([changed('0.1.0', 9)]);
	});

	it('accepts a released section whose links, wrapping or comments change', () => {
		const repo = temporaryRepo();
		repo.commit({
			[manifestFile]: manifest('0.1.0'),
			[file]: changelog(section('0.1.0', '- A route, as [the guide](old.md) says.')),
		});
		tag(repo, '0.1.0');
		const body = [
			'<!-- A note. -->',
			'',
			'- A route, as',
			'  [the guide](../new.md#routes) says. <!-- Another. -->',
		];
		repo.write({ [file]: changelog(section('0.1.0', ...body)) });
		expect(check(repo)).toEqual([]);
		repo.write({ [file]: changelog(section('0.1.0', ...body)).replaceAll('\n', '\r\n') });
		expect(check(repo)).toEqual([]);
	});

	it('reads a released changelog that was saved with a byte-order mark', () => {
		const repo = temporaryRepo();
		const text = section('0.1.0', '- A route.');
		repo.commit({
			[manifestFile]: manifest('0.1.0'),
			[file]: `${String.fromCodePoint(0xfe_ff)}${text}`,
		});
		tag(repo, '0.1.0');
		repo.write({ [file]: text });
		expect(check(repo)).toEqual([]);
	});

	it('compares code blocks whatever their line endings', () => {
		const repo = temporaryRepo();
		const text = changelog(
			section('0.1.0', '- A route:', '', '    ```sh', '    a', '    b', '    ```'),
		);
		repo.commit({ [manifestFile]: manifest('0.1.0'), [file]: text });
		tag(repo, '0.1.0');
		repo.write({ [file]: text.replaceAll('\n', '\r\n') });
		expect(check(repo)).toEqual([]);
		repo.write({ [file]: text.replace('    b', '    c') });
		expect(check(repo)).toEqual([changed('0.1.0', 5)]);
	});

	it('rejects a changelog that has lost a released section', () => {
		const repo = releasedTwice();
		repo.write({ [file]: changelog(section('0.2.0', '- A limit.')) });
		expect(check(repo)).toEqual([
			`${file} has no section for 0.1.0, which has been released. A released version's section never changes: put it back as git show "@polledanswer/api@0.1.0:${file}" gives it (CONTRIBUTING.md, "Changelogs").`,
		]);
	});

	it('lets the version that a release PR gives the package have no tag yet', () => {
		const repo = releasedOnce();
		repo.git('switch', '--quiet', '--create', 'a-release');
		release(repo);
		expect(check(repo)).toEqual([]);
	});

	it('lets a fix go under a version until it’s tagged, and goes by the commit that is', () => {
		const repo = releasedOnce();
		release(repo);
		const fixed = changelog(
			section('0.2.0', '- A limit.', '- A fix.'),
			section('0.1.0', '- A route.'),
		);
		repo.merge({ [file]: fixed });
		expect(check(repo)).toEqual([]);
		tag(repo, '0.2.0');
		expect(check(repo)).toEqual([]);
		release(repo);
		expect(check(repo)).toEqual([changed('0.2.0', 5)]);
	});

	it('accepts a link definition at the end of the file, which is in the oldest section', () => {
		const repo = releasedOnce();
		const text = changelog(
			section('Unreleased', '- A limit, as [the guide] says.'),
			section('0.1.0', '- A route.'),
		);
		repo.write({ [file]: `${text}\n[the guide]: ../../docs/guide.md\n` });
		expect(check(repo)).toEqual([]);
	});

	it('leaves out the package’s own version when the branch left the main branch before its tagged fix', () => {
		const repo = releasedOnce();
		release(repo);
		repo.git('branch', 'a-branch');
		const fixed = section('0.2.0', '- A limit.', '- A fix.');
		repo.merge({ [file]: changelog(fixed, section('0.1.0', '- A route.')) });
		tag(repo, '0.2.0');
		repo.git('switch', '--quiet', 'a-branch');
		expect(check(repo)).toEqual([]);
		repo.write({
			[file]: changelog(section('0.2.0', '- A limit.'), section('0.1.0', '- A path.')),
		});
		expect(check(repo)).toEqual([changed('0.1.0', 9)]);
		repo.git('checkout', '--quiet', '--', '.');
		repo.git('merge', '--quiet', 'main');
		release(repo);
		expect(check(repo)).toEqual([changed('0.2.0', 5)]);
	});

	it('compares an earlier version whose tag the branch doesn’t hold', () => {
		const repo = releasedTwice();
		repo.git('switch', '--quiet', '--create', 'elsewhere', 'HEAD~1');
		repo.commit({ [file]: changelog(section('0.1.0', '- A path.')) });
		repo.git('tag', '--delete', '@polledanswer/api@0.1.0');
		tag(repo, '0.1.0');
		repo.git('switch', '--quiet', 'main');
		expect(check(repo)).toEqual([changed('0.1.0', 9)]);
	});

	it('leaves out a version released since the branch left the main branch', () => {
		const repo = releasedOnce();
		repo.git('branch', 'a-branch');
		release(repo);
		tag(repo, '0.2.0');
		repo.git('switch', '--quiet', 'a-branch');
		expect(check(repo)).toEqual([]);
	});

	it('says how to fetch the tags when a version before the package’s has none', () => {
		const repo = releasedOnce();
		repo.merge({
			[manifestFile]: manifest('0.3.0'),
			[file]: changelog(
				section('0.3.0', '- A header.'),
				section('0.2.0', '- A limit.'),
				section('0.1.0', '- A route.'),
			),
		});
		repo.git('tag', '--delete', '@polledanswer/api@0.1.0');
		expect(check(repo)).toEqual([
			`${file}: there's no tag here for 0.2.0 or 0.1.0, so nothing checks whether its section has changed since it was released. Fetch the tags with git fetch --tags https://github.com/SimpleProgrammingAU/polled-answer.git (CONTRIBUTING.md, "Getting set up").`,
		]);
	});

	it.each([
		['no changelog', undefined],
		['no section for the version', changelog(section('Unreleased', '- A route.'))],
	])('rejects a section whose tag holds %s', (_, text) => {
		const repo = temporaryRepo();
		repo.commit({ [manifestFile]: manifest('0.0.0') });
		if (text !== undefined) {
			repo.commit({ [file]: text });
		}
		tag(repo, '0.1.0');
		repo.commit({
			[manifestFile]: manifest('0.1.0'),
			[file]: changelog(section('0.1.0', '- A route.')),
		});
		expect(check(repo)).toEqual([changed('0.1.0', 5)]);
	});

	it('goes by the package’s own tags, and only those of a version X.Y.Z', () => {
		const repo = releasedOnce();
		repo.commit({ [file]: changelog(section('0.0.9', '- Not a route.')) });
		tag(repo, '0.0.9', '@polledanswer/api-client');
		tag(repo, '0.1.0-rc.1');
		tag(repo, 'latest');
		repo.git('checkout', '--quiet', 'HEAD~1', '--', '.');
		expect(check(repo)).toEqual([]);
	});

	it.each([
		['no changelog', manifest('0.1.0'), undefined],
		['no version it can read', manifest('1.0'), changelog(section('0.1.0', '- Not a route.'))],
	])('leaves a package with %s to the check of its changelog', (_, packageJson, text) => {
		const repo = releasedOnce();
		repo.write({ [manifestFile]: packageJson, [file]: text });
		expect(check(repo)).toEqual([]);
	});

	it('says why nothing is checked outside a repository', () => {
		const root = temporaryDirectory();
		mkdirSync(path.join(root, 'packages/api'), { recursive: true });
		writeFileSync(path.join(root, manifestFile), manifest('0.1.0'));
		writeFileSync(path.join(root, file), changelog(section('0.1.0', '- A route.')));
		expect(releasedSectionViolations(root, 'packages/api')).toEqual([
			`${file}: nothing checks whether a released version's section has changed. Git can't read the repository here. Check that Git is installed, and that it trusts the directory, as git status shows.`,
		]);
	});
});
