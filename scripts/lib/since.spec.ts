// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { versionTags } from '../../eslint/version-tags.ts';
import { sinceViolations } from './since.ts';
import { temporaryDirectory, temporaryRepo, type TemporaryRepo } from './temporary-repo.ts';

const directory = 'packages/api';
const manifestFile = `${directory}/package.json`;
const port = `${directory}/src/port.ts`;
const pages = `${directory}/src/pages.ts`;
const linter = new Linter();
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

// An export of a union of types, each with these members.
function union(...types: (readonly string[])[]): string {
	const each = types.map((members) => `{\n${members.join('')}}`);
	return documented('0.1.0', `export type Shape = ${each.join(' | ')};`);
}

// An export of a class with one method.
function withMethod(key: string): string {
	const method = documented(undefined, `${key}(): void {}`);
	return documented('0.1.0', `export class Box {\n${method}}`);
}

// A schema's property.
function limit(since?: string): string {
	return documented(since, 'limit: Type.String(),');
}

// A call that's passed a schema with that property.
function route(since?: string): string {
	return `get(Type.Object({\n${limit(since)}}));\n`;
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

// What lint's rule reports for some code in a package at 0.1.0. What the check accepts, lint has to
// accept as well, or nobody could write it.
function lintMessages(text: string): (string | undefined)[] {
	const config: Linter.Config = {
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser },
		plugins: { local: { rules: { 'version-tags': versionTags } } },
		rules: { 'local/version-tags': ['error', { version: '0.1.0' }] },
	};
	return linter.verify(text, [config], port).map(({ messageId }) => messageId);
}

// Lets a repository's API name 0.0.9 as well, as if it had been released then.
function withOlder(repo: TemporaryRepo): TemporaryRepo {
	repo.git('tag', '@polledanswer/api@0.0.9');
	return repo;
}

// The first message about a package whose version has no tag.
function untagged(version: string): string {
	return `packages/api is at ${version}, which has no tag here. If it has been released, the messages below may be wrong: fetch its tag with ${fetchTags}. If not, its new \`@since\` tags name it.`;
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

	it('leaves out what .gitignore ignores, as lint does', () => {
		const repo = released({ '.gitignore': 'coverage/\n', [port]: constant('port', '0.1.0') });
		repo.write({ [`${directory}/src/coverage/report.ts`]: constant('report') });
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

	it('matches each of several that move with the one that says the same', () => {
		const older = constant('port', '0.0.9');
		const newer = constant('port', '0.1.0');
		const repo = withOlder(released({ [port]: newer, [pages]: older }));
		const [first, second] = [`${directory}/src/a.ts`, `${directory}/src/b.ts`];
		repo.write({ [port]: undefined, [pages]: undefined, [first]: newer, [second]: older });
		expect(violations(repo)).toEqual([]);
	});

	it('goes by the module when two have an export with the same name', () => {
		const older = constant('port', '0.0.9');
		const newer = constant('port', '0.1.0');
		const repo = withOlder(released({ [port]: newer, [pages]: older }));
		repo.write({ [port]: older, [pages]: newer });
		expect(violations(repo)).toEqual([
			`${pages}:3: port has \`@since 0.0.9\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since 0.1.0\` ${rule}`,
			`${port}:3: port has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since 0.0.9\` ${rule}`,
		]);
	});

	it('takes an export for the one that moved, before something private where that was', () => {
		const repo = released({ [pages]: constant('port', '0.1.0') });
		repo.write({ [pages]: 'const port = 2;\n', [port]: constant('port', 'Unreleased') });
		expect(violations(repo)).toEqual([
			`${port}:3: port has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it.each(['0.1.0', undefined])(
		'takes one with a moved export’s name for new, after a release that says %s',
		(since) => {
			const repo = released({ [port]: constant('port', since) });
			const [first, second] = [`${directory}/src/a.ts`, `${directory}/src/b.ts`];
			repo.write({
				[port]: undefined,
				[first]: constant('port', 'Unreleased'),
				[second]: constant('port', '0.1.0'),
			});
			expect(violations(repo)).toEqual([]);
		},
	);

	it('takes a default export without a name for new in another module', () => {
		const repo = released({ [port]: documented('0.1.0', 'export default [1];') });
		repo.write({ [port]: documented('Unreleased', 'export default [2];') });
		expect(violations(repo)).toEqual([
			`${port}:3: default has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
		]);
		repo.write({
			[port]: undefined,
			[pages]: documented('Unreleased', 'export default [2];'),
		});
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

	it('keeps the @since of an export that moves to where something private had its name', () => {
		const hidden = 'const port = 2;\n';
		const repo = released({ [port]: constant('port', '0.1.0'), [pages]: hidden });
		repo.write({ [port]: undefined, [pages]: constant('port', '0.1.0') });
		expect(violations(repo)).toEqual([]);
		repo.write({ [port]: hidden, [pages]: constant('port', 'Unreleased') });
		expect(violations(repo)).toEqual([
			`${pages}:3: port has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it('takes an interface that becomes a class for new', () => {
		const repo = released({ [port]: box('0.1.0', member('width')) });
		repo.write({ [port]: documented('Unreleased', 'export class Box {}') });
		expect(violations(repo)).toEqual([]);
	});
});

describe('sinceViolations on overloads', () => {
	const first = documented('0.1.0', 'export function twice(value: number): number;');
	const body = 'export function twice(value: unknown): unknown {\n\treturn value;\n}\n';
	const second = (since?: string): string =>
		documented(since, 'export function twice(value: string): string;');

	it.each([
		['its own @since Unreleased', 'Unreleased', []],
		[
			'no @since',
			undefined,
			[
				`${port}:9: there are more of twice than in @polledanswer/api 0.1.0, so a new one needs \`@since Unreleased\` ${rule}`,
			],
		],
	])('checks a signature added to an overloaded function, with %s', (_, since, expected) => {
		const repo = released({ [port]: first + body });
		repo.write({ [port]: first + second(since) + body });
		expect(violations(repo)).toEqual(expected);
	});

	it('leaves out the implementation when a function becomes overloaded', () => {
		const single = 'export function twice(value: number): number {\n\treturn value;\n}';
		const repo = released({ [port]: documented('0.1.0', single) });
		repo.write({ [port]: first + second('Unreleased') + body });
		expect(violations(repo)).toEqual([]);
	});

	it('accepts a new overloaded function, whose later signatures go by its first', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		const added = documented('Unreleased', 'export function twice(value: number): number;');
		const text = added + second() + body;
		repo.write({ [pages]: text });
		expect(violations(repo)).toEqual([]);
		expect(lintMessages(text)).toEqual([]);
	});

	it('accepts a signature added above one that the release has, which keeps its @since', () => {
		const single = 'export function twice(value: number): number {\n\treturn value;\n}';
		const repo = released({ [port]: documented('0.1.0', single) });
		const text = second('Unreleased') + first + body;
		repo.write({ [port]: text });
		expect(violations(repo)).toEqual([]);
		expect(lintMessages(text)).toEqual([]);
	});

	it('asks a signature that the release has for its @since when a new one goes above it', () => {
		const repo = released({ [port]: first + body });
		const untagged = documented(undefined, 'export function twice(value: number): number;');
		repo.write({ [port]: second('Unreleased') + untagged + body });
		expect(violations(repo)).toEqual([
			`${port}:9: twice has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that ${rule}`,
		]);
	});

	it('names the new signature, not the old one, after a release without @since', () => {
		const untagged = documented(undefined, 'export function twice(value: number): number;');
		const repo = released({ [port]: untagged + body });
		repo.write({ [port]: first + second() + body });
		expect(violations(repo)).toEqual([
			`${port}:9: there are more of twice than in @polledanswer/api 0.1.0, so a new one needs \`@since Unreleased\` ${rule}`,
		]);
	});

	it('names an old signature that goes by a new one after such a release', () => {
		const untagged = documented(undefined, 'export function twice(value: number): number;');
		const repo = released({ [port]: untagged + body });
		repo.write({ [port]: second('Unreleased') + untagged + body });
		expect(violations(repo)).toEqual([
			`${port}:9: twice is in @polledanswer/api 0.1.0 already, so its \`@since\` names the release that added it ${rule}`,
		]);
	});

	it('goes by the first signature of the same function', () => {
		const half = 'export function half(value: number): number;';
		const others = `${half.replace('number', 'string')}\n${body.replace('twice', 'half')}`;
		const repo = withOlder(
			released({ [port]: first + second() + body + documented('0.0.9', half) + others }),
		);
		repo.write({
			[port]:
				first + second() + body + documented('0.0.9', half) + documented('0.1.0', others),
		});
		expect(violations(repo)).toEqual([
			`${port}:20: half goes by \`@since 0.0.9\`, from what it's in, so it needs none of its own, not \`@since 0.1.0\` ${rule}`,
		]);
	});

	it('doesn’t take an interface with a function’s name for its first signature', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		const shape = documented('Unreleased', 'export interface twice {}');
		repo.write({ [pages]: shape + second() + body });
		expect(violations(repo)).toEqual([
			`${pages}:9: twice isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
	});

	it('checks an overloaded method in the same way', () => {
		const area = documented(undefined, 'area(): number;');
		const inUnits = (since?: string): string =>
			documented(since, 'area(unit: string): string;');
		const method = 'area(unit?: string): unknown {\n\treturn unit;\n}\n';
		const shape = (...methods: string[]): string =>
			documented('0.1.0', `export class Shape {\n${methods.join('')}}`);
		const repo = released({ [port]: shape(documented(undefined, method)) });
		repo.write({ [port]: shape(area, inUnits('Unreleased'), method) });
		expect(violations(repo)).toEqual([]);
		repo.write({ [port]: shape(area, inUnits(), method) });
		expect(violations(repo)).toEqual([
			`${port}:13: there are more of Shape.area than in @polledanswer/api 0.1.0, so a new one needs \`@since Unreleased\` ${rule}`,
		]);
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

	it.each([
		['its own @since Unreleased', 'Unreleased', []],
		[
			'no @since',
			undefined,
			[
				`${port}:18: there are more of Shape.width than in @polledanswer/api 0.1.0, so a new one needs \`@since Unreleased\` ${rule}`,
			],
		],
	])('checks a member added to one of a union’s types, with %s', (_, since, expected) => {
		const width = member('width');
		const repo = released({ [port]: union([width], [member('height')]) });
		repo.write({ [port]: union([width], [member('height'), member('width', since)]) });
		expect(violations(repo)).toEqual(expected);
	});

	it('checks one added before another with its name', () => {
		const repo = released({ [port]: union([member('height')], [member('width')]) });
		const added = [member('height'), member('width', 'Unreleased')];
		repo.write({ [port]: union(added, [member('width')]) });
		expect(violations(repo)).toEqual([]);
	});

	it('leaves what a new member holds to go by it, when another has its name', () => {
		const held = size(member('width'));
		const added = documented('Unreleased', `readonly size: {\n${member('width')}};`);
		const repo = released({ [port]: union([member('kind')], [held]) });
		repo.write({ [port]: union([member('kind'), added], [held]) });
		expect(violations(repo)).toEqual([]);
	});

	it('leaves what a new member holds alone, however deep it is', () => {
		const deep = documented(undefined, `readonly outer: {\n${member('width')}};`);
		const added = documented('Unreleased', `readonly size: {\n${deep}};`);
		const repo = released({ [port]: box('0.1.0', member('width')) });
		repo.write({ [port]: box('0.1.0', member('width'), added) });
		expect(violations(repo)).toEqual([]);
	});

	it('rejects an @since on a member that went by its export’s', () => {
		const before = size(member('width'));
		const repo = released({ [port]: box('0.0.1', before) });
		repo.git('tag', '@polledanswer/api@0.0.1');
		const after = size(member('width', '0.1.0'));
		repo.write({ [port]: box('0.0.1', after) });
		expect(violations(repo)).toEqual([
			`${port}:12: Box.size.width goes by \`@since 0.0.1\`, from what it's in, so it needs none of its own, not \`@since 0.1.0\` ${rule}`,
		]);
	});

	it('goes by the nearest thing that a member is in', () => {
		const held = documented('0.1.0', `readonly size: {\n${member('width')}};`);
		const repo = released({ [port]: box('0.0.1', held) });
		repo.git('tag', '@polledanswer/api@0.0.1');
		const after = documented('0.1.0', `readonly size: {\n${member('width', '0.0.1')}};`);
		repo.write({ [port]: box('0.0.1', after) });
		expect(violations(repo)).toEqual([
			`${port}:13: Box.size.width goes by \`@since 0.1.0\`, from what it's in, so it needs none of its own, not \`@since 0.0.1\` ${rule}`,
		]);
	});

	it('knows members with one name apart by their @since when their types swap places', () => {
		const older = [member('width', '0.0.9')];
		const newer = [member('width')];
		const repo = withOlder(released({ [port]: union(older, newer) }));
		repo.write({ [port]: union(newer, older) });
		expect(violations(repo)).toEqual([]);
	});

	it('takes what a new member holds for new, after a release without @since', () => {
		const old = [size(member('width'))];
		const text = union(old);
		const repo = released({ [port]: text.replace('@since 0.1.0\n', '') });
		const added = documented('Unreleased', `readonly size: {\n${member('width')}};`);
		repo.write({ [port]: union([added], old) });
		expect(violations(repo)).toEqual([]);
	});

	it('takes the one that says it’s new for the new one, when another has changed', () => {
		const before = union([member('width', '0.0.9')]);
		const repo = withOlder(released({ [port]: before }));
		repo.write({ [port]: union([member('width', 'Unreleased')], [member('width')]) });
		expect(violations(repo)).toEqual([
			`${port}:15: Shape.width has \`@since 0.0.9\` in @polledanswer/api 0.1.0, so it keeps that ${rule}`,
		]);
	});

	it('reports what’s wrong with an export once, and not again for each member', () => {
		const repo = released({ [port]: box('0.1.0', member('width')) });
		repo.write({ [port]: box('Unreleased', member('width')) });
		expect(violations(repo)).toEqual([
			`${port}:3: Box has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it('reports a member’s own @since even when what it’s in is wrong', () => {
		const repo = released({ [port]: box('0.1.0', member('width')) });
		repo.write({ [port]: box('Unreleased', member('width', 'Unreleased')) });
		expect(violations(repo)).toEqual([
			`${port}:3: Box has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
			`${port}:8: Box.width has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it('leaves what a second block of an interface adds to go by that block', () => {
		const repo = released({ [port]: box('0.1.0', member('width')) });
		const text = box('0.1.0', member('width')) + box('Unreleased', member('height'));
		repo.write({ [port]: text });
		expect(violations(repo)).toEqual([]);
		expect(lintMessages(text)).toEqual([]);
	});

	it('tells members with computed keys apart', () => {
		const repo = released({ [port]: withMethod('[Symbol.dispose]') });
		repo.write({ [port]: withMethod('[Symbol.iterator]') });
		expect(violations(repo)).toEqual([
			`${port}:9: Box.[Symbol.iterator] isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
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
		const cursor = documented(undefined, 'cursor: Type.String(),');
		const repo = released({ [port]: schema(limit()) });
		repo.write({ [port]: schema(limit(), cursor) });
		expect(violations(repo)).toEqual([
			`${port}:10: Page.cursor isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\` ${rule}`,
		]);
	});

	it('asks nothing of a new schema that isn’t exported, but checks what it says', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({ [pages]: schema(limit()) });
		expect(violations(repo)).toEqual([]);
		repo.write({ [pages]: schema(limit('0.1.0')) });
		expect(violations(repo)).toEqual([
			`${pages}:5: Page.limit isn't in @polledanswer/api 0.1.0, so it needs \`@since Unreleased\`, not \`@since 0.1.0\` ${rule}`,
		]);
	});

	it('keeps the @since of a property in a schema that isn’t exported', () => {
		const repo = released({ [port]: schema(limit('0.1.0')) });
		repo.write({ [port]: schema(limit()) });
		expect(violations(repo)).toEqual([
			`${port}:6: Page.limit has \`@since 0.1.0\` in @polledanswer/api 0.1.0, so it keeps that ${rule}`,
		]);
	});

	it('knows the properties of a schema that’s no longer exported', () => {
		const cursor = documented(undefined, 'cursor: Type.String(),');
		const page = `export const Page = Type.Object({\n${limit()}});`;
		const repo = released({ [port]: documented('0.1.0', page) });
		repo.write({ [port]: schema(limit(), cursor) });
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
			untagged('0.2.0'),
			`${pages}:3: page isn't in @polledanswer/api 0.1.0, so it needs \`@since 0.2.0\`, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it('rejects one left on what a new export holds, which goes by that', () => {
		const repo = released({ [port]: constant('port', '0.1.0') });
		repo.write({
			[manifestFile]: manifest('0.2.0'),
			[pages]: box('0.2.0', member('width', 'Unreleased')),
		});
		expect(violations(repo)).toEqual([
			untagged('0.2.0'),
			`${pages}:8: Box.width goes by \`@since 0.2.0\`, from what it's in, so it needs none of its own, not \`@since Unreleased\` ${rule}`,
		]);
	});

	it('rejects one left where nothing is compared, as in a schema passed to a call', () => {
		const repo = released({ [port]: route() });
		repo.write({ [manifestFile]: manifest('0.2.0'), [port]: route('Unreleased') });
		expect(violations(repo)).toEqual([
			untagged('0.2.0'),
			`${port}:4: write \`@since 0.2.0\`, the version being released ${rule}`,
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
			untagged('0.1.0'),
			`${pages}:4: page isn't in any release, so it needs \`@since 0.1.0\` ${rule}`,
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
