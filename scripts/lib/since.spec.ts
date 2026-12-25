// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { sinceViolations } from './since.ts';
import { temporaryDirectory, temporaryRepo, type TemporaryRepo } from './temporary-repo.ts';

const directory = 'packages/api';
const manifestFile = `${directory}/package.json`;
const port = `${directory}/src/port.ts`;
const pages = `${directory}/src/pages.ts`;
const rule = '(CONTRIBUTING.md, "Versions").';
const fetchTags =
	'git fetch --tags https://github.com/SimpleProgrammingAU/polled-answer.git (CONTRIBUTING.md, "Getting set up")';

// The API's package.json at a version.
function manifest(version: string): string {
	return `${JSON.stringify({ name: '@polledanswer/api', version })}\n`;
}

// Some code with a doc comment, whose `@since`, if it has one, is on its third line.
function documented(since: string | undefined, code: string): string {
	return ['/**', 'Something.', ...(since === undefined ? [] : [`@since ${since}`]), '*/', code]
		.join('\n')
		.concat('\n');
}

// An export of a constant.
function constant(name: string, since?: string): string {
	return documented(since, `export const ${name} = 1;`);
}

// An export of an interface with these members, each on lines of its own.
function box(since: string, ...members: string[]): string {
	return documented(since, `export interface Box {\n${members.join('')}}`);
}

function member(name: string, since?: string): string {
	return documented(since, `readonly ${name}: number;`);
}

// A member of the interface, which holds these.
function size(...members: string[]): string {
	return documented(undefined, `readonly size: {\n${members.join('')}};`);
}

// A schema that isn't exported, with these properties.
function schema(...properties: string[]): string {
	return `import { Type } from 'typebox';\nconst Page = Type.Object({\n${properties.join('')}});\n`;
}

// A repository whose API has released these files, by default as 0.1.0.
function released(files: Readonly<Record<string, string>>, version = '0.1.0'): TemporaryRepo {
	const repo = temporaryRepo();
	repo.commit({ [manifestFile]: manifest(version), ...files });
	repo.git('tag', '-a', `@polledanswer/api@${version}`, '-m', version);
	return repo;
}

function violations({ root }: TemporaryRepo): string[] {
	return sinceViolations(root, directory);
}

// The last message about a package whose version has no tag.
function untagged(version: string): string {
	return `packages/api is at ${version}, which has no tag here, so its new \`@since\` tags name it. If it has been released, fetch its tag with ${fetchTags}.`;
}

describe('sinceViolations between package releases', () => {
	it('accepts what the last release has, as it has it', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		expect(violations(repo)).toEqual([]);
	});

	it('accepts a new export that says Unreleased', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [pages]: constant('page', 'Unreleased') });
		expect(violations(repo)).toEqual([]);
	});

	it.each([
		['the version the package is at', '0.1.0', 3, ', not `@since 0.1.0`'],
		['a version to come', '0.2.0', 3, ', not `@since 0.2.0`'],
		['no version', undefined, 4, ''],
	])('rejects a new export that says %s', (_, since, line, not) => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [pages]: constant('page', since) });
		expect(violations(repo)).toEqual([
			`${pages}:${String(line)}: page isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\`${not} ${rule}`,
		]);
	});

	it.each([
		['Unreleased', 'Unreleased', 3, ', not `@since Unreleased`'],
		['another version', '0.0.1', 3, ', not `@since 0.0.1`'],
		['nothing', undefined, 4, ''],
	])('rejects an export of the last release’s that now says %s', (_, since, line, not) => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.git('tag', '@polledanswer/api@0.0.1');
		repo.write({ [port]: constant('port', since) });
		expect(violations(repo)).toEqual([
			`${port}:${String(line)}: port has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that${not} ${rule}`,
		]);
	});

	it('compares with the newest release that isn’t newer than the package', () => {
		const repo = released({ [port]: constant('port', '0.9.0') }, '0.9.0');
		const both = constant('port', '0.9.0') + constant('page', '0.10.0');
		repo.commit({ [manifestFile]: manifest('0.10.0'), [port]: both });
		repo.git('tag', '@polledanswer/api@0.10.0');
		repo.git('tag', '@polledanswer/api@0.10.0-rc.1', 'HEAD~1');
		expect(violations(repo)).toEqual([]);
		// As on a branch that left the main branch before 0.10.0.
		repo.write({
			[manifestFile]: manifest('0.9.0'),
			[port]: constant('port', '0.9.0') + constant('page', 'Unreleased'),
		});
		expect(violations(repo)).toEqual([]);
	});

	it('leaves out specs, and what isn’t in the package’s sources or scripts', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({
			[`${directory}/src/port.spec.ts`]: constant('fixture'),
			[`${directory}/test/fixture.ts`]: constant('fixture'),
			[`${directory}/src/notes.md`]: 'Notes.\n',
		});
		expect(violations(repo)).toEqual([]);
		const script = `${directory}/scripts/generate.ts`;
		repo.write({ [script]: constant('generate') });
		expect(violations(repo)).toEqual([
			`${script}:4: generate isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
	});
});

describe('sinceViolations on what moves or changes its name', () => {
	it('keeps the @since of an export that moves to another module', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [port]: undefined, [pages]: constant('port', '0.1.0') });
		expect(violations(repo)).toEqual([]);
		repo.write({ [pages]: constant('port', 'Unreleased') });
		expect(violations(repo)).toEqual([
			`${pages}:3: port has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it('takes an export for new when another module still has its name', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [pages]: constant('port', 'Unreleased') });
		expect(violations(repo)).toEqual([]);
	});

	it('takes a renamed export for new', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [port]: constant('listeningPort', '0.1.0') });
		expect(violations(repo)).toEqual([
			`${port}:3: listeningPort isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\`, not \`@since 0.1.0\` ${rule}`,
		]);
	});

	it('tells a type from a value with its name', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		const type = documented('0.1.0', 'export type port = number;');
		repo.write({ [port]: constant('port', '0.1.0') + type });
		expect(violations(repo)).toEqual([
			`${port}:8: port isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\`, not \`@since 0.1.0\` ${rule}`,
		]);
	});

	it('takes something exported since for new, with its members', () => {
		const inner = `interface Box {\n${member('width')}}\n`;
		const repo = released({ [port]: `import 'node:path';\n${inner}` });
		repo.write({ [port]: box('Unreleased', member('width')) });
		expect(violations(repo)).toEqual([]);
	});

	it('goes by an overloaded function’s first signature', () => {
		const first = documented('0.1.0', 'export function twice(value: number): number;');
		const body = 'export function twice(value: unknown): unknown {\n\treturn value;\n}\n';
		const repo = released({ [port]: first + body });
		const second = documented('Unreleased', 'export function twice(value: string): string;');
		repo.write({ [port]: first + second + body });
		expect(violations(repo)).toEqual([]);
	});
});

describe('sinceViolations on members', () => {
	it.each([
		['its own @since Unreleased', 'Unreleased', []],
		[
			'no @since',
			undefined,
			[
				`${port}:13: Box.height isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
			],
		],
		[
			'the version the package is at',
			'0.1.0',
			[
				`${port}:12: Box.height isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\`, not \`@since 0.1.0\` ${rule}`,
			],
		],
	])('checks a member added to an export, with %s', (_, since, expected) => {
		const repo = released({ [port]: box('0.1.0', member('width')) });
		repo.write({ [port]: box('0.1.0', member('width'), member('height', since)) });
		expect(violations(repo)).toEqual(expected);
	});

	it('leaves the members of a new export to go by it', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [pages]: box('Unreleased', member('width')) });
		expect(violations(repo)).toEqual([]);
	});

	it('goes by an overloaded method’s first signature', () => {
		const area = documented(undefined, 'area(): number;');
		const repo = released({ [port]: box('0.1.0', area) });
		const inUnits = documented('Unreleased', 'area(unit: string): string;');
		repo.write({ [port]: box('0.1.0', area, inUnits) });
		expect(violations(repo)).toEqual([]);
	});

	it('leaves what a new member holds to go by that member', () => {
		const repo = released({ [port]: box('0.1.0', member('width')) });
		const size = documented('Unreleased', `readonly size: {\n${member('height')}};`);
		repo.write({ [port]: box('0.1.0', member('width'), size) });
		expect(violations(repo)).toEqual([]);
	});

	it('checks a member added to one that the last release has', () => {
		const width = member('width');
		const repo = released({ [port]: box('0.1.0', size(width)) });
		const both = size(width, member('height'));
		repo.write({ [port]: box('0.1.0', both) });
		expect(violations(repo)).toEqual([
			`${port}:17: Box.size.height isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
	});

	it('checks a property added to a schema that isn’t exported', () => {
		const limit = documented(undefined, 'limit: Type.String(),');
		const cursor = documented(undefined, 'cursor: Type.String(),');
		const repo = released({ [port]: schema(limit) });
		repo.write({ [port]: schema(limit, cursor) });
		expect(violations(repo)).toEqual([
			`${port}:10: Page.cursor isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
	});

	it('keeps a member’s own @since', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.commit({
			[manifestFile]: manifest('0.2.0'),
			[port]: box('0.1.0', member('width', '0.2.0')),
		});
		repo.git('tag', '@polledanswer/api@0.2.0');
		repo.write({ [port]: box('0.1.0', member('width')) });
		expect(violations(repo)).toEqual([
			`${port}:9: Box.width has \`@since 0.2.0\` in @polledanswer/api 0.2.0, so it keeps that ${rule}`,
		]);
	});
});

describe('sinceViolations after a release without @since', () => {
	it.each([
		['the release', '0.1.0', []],
		['no version, which lint rejects', undefined, []],
		[
			'Unreleased',
			'Unreleased',
			[
				`${port}:3: port is in @polledanswer/api 0.1.0 already, so its \`@since\` names the release that added it, not \`@since Unreleased\` ${rule}`,
			],
		],
		[
			'a version to come',
			'0.2.0',
			[
				`${port}:3: port is in @polledanswer/api 0.1.0 already, so its \`@since\` names the release that added it, not \`@since 0.2.0\` ${rule}`,
			],
		],
		['what isn’t a version, which lint rejects', 'v1', []],
	])('checks an export it has that now says %s', (_, since, expected) => {
		const repo = released({ [port]: constant('port') });
		repo.write({ [port]: constant('port', since) });
		expect(violations(repo)).toEqual(expected);
	});
});

describe('sinceViolations on a release PR', () => {
	it('accepts what the release adds, with its version', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({
			[manifestFile]: manifest('0.2.0'),
			[pages]: constant('page', '0.2.0'),
		});
		expect(violations(repo)).toEqual([]);
	});

	it('rejects an Unreleased left on a new export', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({
			[manifestFile]: manifest('0.2.0'),
			[pages]: constant('page', 'Unreleased'),
		});
		expect(violations(repo)).toEqual([
			`${pages}:3: page isn't in @polledanswer/api 0.1.0, so it needs \`@since 0.2.0\`, not \`@since Unreleased\` ${rule}`,
			untagged('0.2.0'),
		]);
	});

	it('rejects one left where it compares nothing, such as on a later signature', () => {
		const first = documented('0.1.0', 'export function twice(value: number): number;');
		const body = 'export function twice(value: unknown): unknown {\n\treturn value;\n}\n';
		const repo = released({ [port]: first + body });
		const second = documented('Unreleased', 'export function twice(value: string): string;');
		repo.write({ [manifestFile]: manifest('0.2.0'), [port]: first + second + body });
		expect(violations(repo)).toEqual([
			`${port}:8: write \`@since 0.2.0\`, the version being released ${rule}`,
			untagged('0.2.0'),
		]);
	});

	it('gives every export of a first release its version', () => {
		const repo = temporaryRepo();
		repo.commit({
			[manifestFile]: manifest('0.1.0'),
			[port]: constant('port', '0.1.0'),
			[pages]: constant('page'),
		});
		expect(violations(repo)).toEqual([
			`${pages}:4: page isn't in any release, so it needs \`@since 0.1.0\` ${rule}`,
			untagged('0.1.0'),
		]);
	});
});

describe('sinceViolations with nothing to compare', () => {
	it.each(['0.0.0', '1.0'])('leaves a package at %s alone', (version) => {
		const repo = temporaryRepo();
		repo.commit({ [manifestFile]: manifest(version), [port]: constant('port', '0.1.0') });
		expect(violations(repo)).toEqual([]);
	});

	it('says once that a release it needs has no tag here', () => {
		const repo = temporaryRepo();
		repo.commit({
			[manifestFile]: manifest('0.3.0'),
			[port]: constant('port', '0.1.0') + constant('page', '0.2.0') + constant('a', '0.1.0'),
		});
		expect(violations(repo)).toEqual([
			`packages/api: there's no tag here for 0.1.0 and 0.2.0, which its \`@since\` tags name, so nothing checks them. Fetch the tags with ${fetchTags}, or correct a version that was never released ${rule}`,
		]);
	});

	it('says why when Git can’t read the repository', () => {
		const root = temporaryDirectory();
		mkdirSync(path.join(root, directory), { recursive: true });
		writeFileSync(path.join(root, manifestFile), manifest('0.1.0'));
		expect(sinceViolations(root, directory)).toEqual([
			"packages/api: nothing checks its `@since` tags against its last release. Git can't read the repository here. Check that Git is installed, and that it trusts the directory, as git status shows.",
		]);
	});

	it('checks a file whatever its ESLint comments say', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [pages]: `/* eslint since/reader: "off" */\n${constant('page')}` });
		expect(violations(repo)).toEqual([
			`${pages}:5: page isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
	});

	it('fails on a file that doesn’t parse', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [port]: 'export const = 1;\n' });
		expect(() => violations(repo)).toThrow(`${port}:1: Parsing error`);
	});
});
