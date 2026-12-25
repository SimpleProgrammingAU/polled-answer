// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { packageVersion } from '../scripts/lib/workspace.ts';
import { versionTags } from './version-tags.ts';

const linter = new Linter();

// Whether the package's changelog has an `## Unreleased` section.
interface Changelog {
	readonly hasUnreleased: boolean;
}

// A package with changes waiting for its next package release, as during most PRs.
const waiting: Changelog = { hasUnreleased: true };

// A package whose last package release renamed its `## Unreleased` section.
const released: Changelog = { hasUnreleased: false };

function config(version: string, { hasUnreleased }: Changelog = waiting): Linter.Config[] {
	return [
		{
			files: ['**/*.ts'],
			languageOptions: { parser: ts.parser },
			plugins: { local: { rules: { 'version-tags': versionTags } } },
			rules: { 'local/version-tags': ['error', { version, hasUnreleased }] },
		},
	];
}

function messagesOf(
	version: string,
	changelog: Changelog,
	lines: readonly string[],
): Linter.LintMessage[] {
	return linter.verify(`${lines.join('\n')}\n`, config(version, changelog), 'fixture.ts');
}

function messageIds(version: string, ...lines: string[]): (string | undefined)[] {
	return messagesOf(version, waiting, lines).map((message) => message.messageId);
}

// The kinds of export, each as a declaration to document.
const exportKinds = [
	['a constant', 'export const double = 2;'],
	['a function', 'export function double(): number { return 2; }'],
	['a class', 'export class Doubler {}'],
	['an interface', 'export interface Doubler {}'],
	['a type alias', 'export type Doubled = number;'],
	['a default export', 'export default function double(): number { return 2; }'],
];

describe("version-tags before a package's first release", () => {
	it('needs no @since on an export', () => {
		expect(messageIds('0.0.0', 'export const triple = 3;')).toEqual([]);
		expect(messageIds('0.0.0', '/** Doubles. */', 'export const double = 2;')).toEqual([]);
	});

	it.each([
		['@since 0.0.0', 'neverReleased'],
		['@since Unreleased', 'neverReleased'],
		['@deprecated Use triple instead.', 'beforeOne'],
	])('rejects %s on an export', (tag, expected) => {
		expect(
			messageIds('0.0.0', '/**', 'Doubles.', tag, '*/', 'export const double = 2;'),
		).toEqual([expected]);
	});
});

describe("version-tags from a package's first release to 1.0.0", () => {
	it.each(['0.0.1', '0.1.0', '0.9.9'])('needs @since on an export at %s', (version) => {
		expect(messageIds(version, 'export const triple = 3;')).toEqual(['missingSince']);
		expect(messageIds(version, '/** Doubles. */', 'export const double = 2;')).toEqual([
			'missingSince',
		]);
	});

	it.each(['0.1.0', 'Unreleased'])('accepts @since %s', (since) => {
		expect(
			messageIds(
				'0.1.0',
				'/**',
				'Doubles.',
				`@since ${since}`,
				'*/',
				'export const double = 2;',
			),
		).toEqual([]);
	});

	it('rejects @deprecated, which starts at 1.0.0', () => {
		expect(
			messageIds(
				'0.9.9',
				'/**',
				'Doubles.',
				'@deprecated Use triple instead.',
				'@since 0.1.0',
				'*/',
				'export const double = 2;',
			),
		).toEqual(['beforeOne']);
	});
});

describe('version-tags from 1.0.0', () => {
	it.each(exportKinds)('accepts @since on %s', (_kind, declaration) => {
		expect(messageIds('1.2.0', '/**', 'Doubles.', '@since 1.0.0', '*/', declaration)).toEqual(
			[],
		);
	});

	it('accepts @since equal to the package version', () => {
		expect(
			messageIds('1.2.0', '/**', 'Doubles.', '@since 1.2.0', '*/', 'export const a = 2;'),
		).toEqual([]);
	});

	it('reads a package version with a prerelease suffix by its numbers', () => {
		expect(
			messageIds(
				'1.0.0-beta.1',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'export const a = 2;',
			),
		).toEqual([]);
	});

	it('reads @since after a `*` prefix', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				' * Doubles.',
				' * @since 1.0.0',
				' */',
				'export const a = 2;',
			),
		).toEqual([]);
	});

	it('rejects a documented export without @since', () => {
		expect(messageIds('1.2.0', '/** Doubles. */', 'export const double = 2;')).toEqual([
			'missingSince',
		]);
	});

	it('rejects an undocumented export', () => {
		expect(messageIds('1.2.0', 'export const double = 2;')).toEqual(['missingSince']);
	});

	it('rejects @since newer than the package', () => {
		expect(
			messageIds('1.2.0', '/**', 'Doubles.', '@since 1.3.0', '*/', 'export const a = 2;'),
		).toEqual(['futureSince']);
	});

	it.each(['1.2', '1.2.0-beta', 'v1.2.0', '01.2.0', ''])('rejects @since %j', (since) => {
		expect(
			messageIds('1.2.0', '/**', 'Doubles.', `@since ${since}`, '*/', 'export const a = 2;'),
		).toEqual(['invalidSince']);
	});

	it('rejects @deprecated without a description', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'@deprecated',
				'*/',
				'export const a = 2;',
			),
		).toEqual(['deprecatedReason']);
	});

	it('accepts @deprecated whose description starts on the next line', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'@deprecated',
				'Use triple instead.',
				'*/',
				'export const a = 2;',
			),
		).toEqual([]);
	});

	it('ignores a tag inside a code fence', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'@example',
				'```ts',
				'@since 9.9.9',
				'```',
				'*/',
				'export function double(): number { return 2; }',
			),
		).toEqual([]);
	});

	it('ignores block comments that are not doc comments', () => {
		expect(
			messageIds(
				'1.2.0',
				'/* @since 9.9.9 */',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'export const a = 2;',
			),
		).toEqual([]);
	});
});

function member(declarationSince: string, memberSince: string): (string | undefined)[] {
	return messageIds(
		'1.2.0',
		'/**',
		'Doubles.',
		`@since ${declarationSince}`,
		'*/',
		'export class Doubler {',
		'	/**',
		'	The factor.',
		`	@since ${memberSince}`,
		'	*/',
		'	readonly factor = 2;',
		'}',
	);
}

describe('version-tags on members', () => {
	it('accepts a member added after its declaration', () => {
		expect(member('1.0.0', '1.1.0')).toEqual([]);
	});

	it('accepts @since on a protected member, which is API too', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'export class Doubler {',
				'	/**',
				'	The factor.',
				'	@since 1.1.0',
				'	*/',
				'	protected readonly factor = 2;',
				'}',
			),
		).toEqual([]);
	});

	it.each(['1.0.0', '0.9.0'])("rejects a member's @since %s, not newer than 1.0.0", (since) => {
		expect(member('1.0.0', since)).toEqual(['memberSince']);
	});

	it('accepts a member without its own @since', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'export interface Doubler {',
				'	/** The factor. */',
				'	readonly factor: number;',
				'	/** Any other setting. */',
				'	[name: string]: unknown;',
				'}',
			),
		).toEqual([]);
	});

	it("checks a member's @since against the package when its declaration's isn't valid", () => {
		expect(
			messageIds(
				'1.2.0',
				'/** Doubles. */',
				'export interface Doubler {',
				'	/**',
				'	The factor.',
				'	@since 1.3.0',
				'	*/',
				'	readonly factor: number;',
				'}',
			),
		).toEqual(['missingSince', 'futureSince']);
	});

	it.each([
		['a private member', '	private readonly factor = 2;'],
		['a #private member', '	readonly #factor = 2;'],
		['a static block', '	static {}'],
	])('rejects @since on %s', (_kind, declaration) => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'export class Doubler {',
				'	/**',
				'	The factor.',
				'	@since 1.1.0',
				'	*/',
				declaration,
				'}',
			),
		).toEqual(['notApi']);
	});
});

// A member with this `@since`, in an export at 1.2.0 that has two.
function heldByTwo(memberSince: string): (string | undefined)[] {
	return messageIds(
		'1.2.0',
		'/**',
		'Doubles.',
		'@since 1.1.0',
		'@since 1.0.0',
		'*/',
		'export interface Doubler {',
		'	/**',
		'	The factor.',
		`	@since ${memberSince}`,
		'	*/',
		'	readonly factor: number;',
		'}',
	);
}

describe('version-tags on a repeated tag', () => {
	it.each([
		['two of @since', ['@since 1.0.0', '@since 1.1.0'], [4]],
		['the same @since twice', ['@since 1.0.0', '@since 1.0.0'], [4]],
		['three of @since', ['@since 1.0.0', '@since 1.1.0', '@since 1.2.0'], [4, 5]],
		['an invalid second @since', ['@since 1.0.0', '@since v9'], [4]],
		['two of @deprecated', ['@since 1.0.0', '@deprecated Use a.', '@deprecated Use b.'], [5]],
		['an empty second @deprecated', ['@since 1.0.0', '@deprecated Use a.', '@deprecated'], [5]],
	])('rejects %s, once for each after the first', (_kind, tags, lines) => {
		const messages = messagesOf('1.2.0', waiting, [
			'/**',
			'Doubles.',
			...tags,
			'*/',
			'export const double = 2;',
		]);
		expect(messages.map(({ messageId, line }) => [messageId, line])).toEqual(
			lines.map((line) => ['repeatedTag', line]),
		);
	});

	it('still checks the first', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.3.0',
				'@since 1.0.0',
				'*/',
				'export const double = 2;',
			),
		).toEqual(['futureSince', 'repeatedTag']);
	});

	it("rejects a member's second @since", () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'export interface Doubler {',
				'	/**',
				'	The factor.',
				'	@since 1.1.0',
				'	@since 1.2.0',
				'	*/',
				'	readonly factor: number;',
				'}',
			),
		).toEqual(['repeatedTag']);
	});

	it("checks the members of an export with two @since against the package's version alone", () => {
		expect(heldByTwo('1.1.0')).toEqual(['repeatedTag']);
		expect(heldByTwo('1.3.0')).toEqual(['repeatedTag', 'futureSince']);
	});

	it('accepts one of each', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@deprecated Use triple instead.',
				'@since 1.0.0',
				'*/',
				'export const double = 2;',
			),
		).toEqual([]);
	});

	it.each([
		['before the first release', '0.0.0', 'export const double = 2;', 'neverReleased'],
		['outside the API', '1.2.0', 'const double = 2;', 'notApi'],
	])('reports each of two @since %s, where both must go', (_where, version, code, expected) => {
		expect(
			messageIds(version, '/**', 'Doubles.', '@since 1.0.0', '@since 1.1.0', '*/', code),
		).toEqual([expected, expected]);
	});
});

describe('version-tags outside the API', () => {
	it.each(['0.1.0', '1.2.0'])('rejects @since on a helper at %s', (version) => {
		expect(
			messageIds(
				version,
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'function double(): number { return 2; }',
			),
		).toEqual(['notApi']);
	});

	it('rejects @deprecated on a member of a class that is not exported', () => {
		expect(
			messageIds(
				'1.2.0',
				'class Doubler {',
				'	/**',
				'	The factor.',
				'	@deprecated Use triple instead.',
				'	*/',
				'	readonly factor = 2;',
				'}',
			),
		).toEqual(['notApi']);
	});
});

describe("version-tags on an exported object's properties", () => {
	it.each([
		['@since', '@since 1.1.0'],
		['@deprecated', '@deprecated Use left instead.'],
	])('accepts %s on an enumeration member', (_tag, tag) => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Ways to go.',
				'@since 1.0.0',
				'*/',
				'export const Direction = {',
				'	/** Upward. */',
				"	up: 'up',",
				'	/**',
				'	Downward.',
				`	${tag}`,
				'	*/',
				"	down: 'down',",
				'} as const;',
			),
		).toEqual([]);
	});

	it("accepts @since on a schema's nested property", () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'A page.',
				'@since 1.0.0',
				'*/',
				'export const Page = Type.Object({',
				'	cursor: Type.Object({',
				'		/**',
				'		Where it ends.',
				'		@since 1.1.0',
				'		*/',
				'		end: Type.String(),',
				'	}),',
				'});',
			),
		).toEqual([]);
	});

	it("rejects a property's @since not newer than its declaration's", () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Ways to go.',
				'@since 1.1.0',
				'*/',
				'export const Direction = {',
				'	/**',
				'	Upward.',
				'	@since 1.0.0',
				'	*/',
				"	up: 'up',",
				'} as const;',
			),
		).toEqual(['memberSince']);
	});

	it.each([
		[
			'an unexported object',
			['const Direction = {', '	/**', '	Upward.', '	@since 1.1.0', '	*/', "	up: 'up',", '};'],
		],
		[
			"an object in an exported function's body",
			[
				'/**',
				'Ways to go.',
				'@since 1.0.0',
				'@returns The ways.',
				'*/',
				'export function directions(): object {',
				'	return {',
				'		/**',
				'		Upward.',
				'		@since 1.1.0',
				'		*/',
				"		up: 'up',",
				'	};',
				'}',
			],
		],
		[
			"an object in an exported class's property",
			[
				'/**',
				'Ways to go.',
				'@since 1.0.0',
				'*/',
				'export class Directions {',
				'	/** Each way. */',
				'	readonly ways = {',
				'		/**',
				'		Upward.',
				'		@since 1.1.0',
				'		*/',
				"		up: 'up',",
				'	};',
				'}',
			],
		],
	])('rejects @since on a property of %s', (_kind, lines) => {
		expect(messageIds('1.2.0', ...lines)).toEqual(['notApi']);
	});
});

function nested(pageSince: string | undefined, mostSince: string): (string | undefined)[] {
	return messageIds(
		'1.2.0',
		'/**',
		'Limits.',
		'@since 1.0.0',
		'*/',
		'export const limits = {',
		...(pageSince === undefined
			? ['	/** Each page. */']
			: ['	/**', '	Each page.', `	@since ${pageSince}`, '	*/']),
		'	page: {',
		'		/**',
		'		The most.',
		`		@since ${mostSince}`,
		'		*/',
		'		most: 100,',
		'	},',
		'};',
	);
}

describe('version-tags on nested members', () => {
	it("accepts a nested member's @since newer than the member holding it", () => {
		expect(nested('1.1.0', '1.2.0')).toEqual([]);
	});

	it("rejects a nested member's @since not newer than the member holding it", () => {
		expect(nested('1.2.0', '1.1.0')).toEqual(['memberSince']);
	});

	it.each([
		['1.0.0', ['memberSince']],
		['1.1.0', []],
	])(
		"compares a nested member's @since %s with the export's when the member holding it has none",
		(since, expected) => {
			expect(nested(undefined, since)).toEqual(expected);
		},
	);

	it("rejects a type literal member's @since not newer than the interface member holding it", () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'A box.',
				'@since 1.0.0',
				'*/',
				'export interface Box {',
				'	/**',
				'	Its size.',
				'	@since 1.2.0',
				'	*/',
				'	readonly size: {',
				'		/**',
				'		Its width.',
				'		@since 1.1.0',
				'		*/',
				'		readonly width: number;',
				'	};',
				'}',
			),
		).toEqual(['memberSince']);
	});
});

function overloads(laterSince?: string): (string | undefined)[] {
	return messageIds(
		'1.2.0',
		'/**',
		'Doubles a value.',
		'@since 1.0.0',
		'*/',
		'export function double(value: number): number;',
		...(laterSince === undefined
			? []
			: ['/**', 'Doubles a string.', `@since ${laterSince}`, '*/']),
		'export function double(value: string): string;',
		'export function double(value: unknown): unknown {',
		'	return value;',
		'}',
	);
}

describe('version-tags on overloaded functions', () => {
	it('accepts a set documented on its first signature', () => {
		expect(overloads()).toEqual([]);
	});

	it('accepts a later signature with its own newer @since', () => {
		expect(overloads('1.1.0')).toEqual([]);
	});

	it("rejects a later signature's @since not newer than the first's", () => {
		expect(overloads('1.0.0')).toEqual(['memberSince']);
	});
});

// An export at 1.2.0 with this `@since`, in a package with this changelog.
function unreleasedExport(changelog: Changelog, since = 'Unreleased'): Linter.LintMessage[] {
	return messagesOf('1.2.0', changelog, [
		'/**',
		'Doubles.',
		`@since ${since}`,
		'*/',
		'export const double = 2;',
	]);
}

describe('version-tags on what the next package release adds', () => {
	it.each(exportKinds)('accepts @since Unreleased on %s', (_kind, declaration) => {
		expect(
			messageIds('1.2.0', '/**', 'Doubles.', '@since Unreleased', '*/', declaration),
		).toEqual([]);
	});

	it('rejects @since Unreleased once a package release has renamed `## Unreleased`', () => {
		const [message, ...others] = unreleasedExport(released);
		expect(others).toEqual([]);
		expect(message?.messageId).toBe('noUnreleased');
		expect(message?.message).toContain('such as 1.2.0.');
	});

	it('names the version to write without a prerelease suffix, which @since takes', () => {
		const [message] = messagesOf('1.3.0-rc.1', released, [
			'/**',
			'Doubles.',
			'@since Unreleased',
			'*/',
			'export const double = 2;',
		]);
		expect(message?.message).toContain('such as 1.3.0.');
	});

	it('checks the members of an export whose @since Unreleased it rejects against the package', () => {
		expect(
			messagesOf('1.2.0', released, [
				'/**',
				'Doubles.',
				'@since Unreleased',
				'*/',
				'export interface Doubler {',
				'	/**',
				'	The factor.',
				'	@since 1.1.0',
				'	*/',
				'	readonly factor: number;',
				'}',
			]).map(({ messageId }) => messageId),
		).toEqual(['noUnreleased']);
	});

	it('suggests @since Unreleased, with its changelog section, for an export without @since', () => {
		const [message] = messagesOf('1.2.0', released, ['export const double = 2;']);
		expect(message?.messageId).toBe('missingSince');
		expect(message?.message).toContain(
			"write `@since Unreleased`, and list the change under the changelog's `## Unreleased`.",
		);
	});

	it.each(['unreleased', 'UNRELEASED', 'Unreleased 1.3.0', '`Unreleased`'])(
		'rejects @since %s, naming the form to write',
		(since) => {
			const [message, ...others] = unreleasedExport(waiting, since);
			expect(others).toEqual([]);
			expect(message?.messageId).toBe('invalidSince');
			expect(message?.message).toContain('or `Unreleased` until a package release adds');
		},
	);

	it('suggests @since Unreleased for a version newer than the package', () => {
		const [message] = unreleasedExport(waiting, '1.3.0');
		expect(message?.messageId).toBe('futureSince');
		expect(message?.message).toMatch(
			/write `@since Unreleased`, and list the change under the changelog's `## Unreleased`\.$/v,
		);
	});

	it('accepts a member added since its declaration was released', () => {
		expect(member('1.0.0', 'Unreleased')).toEqual([]);
	});

	it.each([
		['Unreleased', 'Unreleased'],
		['1.1.0', 'Unreleased'],
	])("rejects a member's @since %s in a declaration's %s", (memberSince, declarationSince) => {
		expect(member(declarationSince, memberSince)).toEqual(['memberSince']);
	});

	it('names Unreleased as what a member would have from its declaration', () => {
		const [message] = messagesOf('1.2.0', waiting, [
			'/**',
			'Doubles.',
			'@since Unreleased',
			'*/',
			'export interface Doubler {',
			'	/**',
			'	The factor.',
			'	@since Unreleased',
			'	*/',
			'	readonly factor: number;',
			'}',
		]);
		expect(message?.messageId).toBe('memberSince');
		expect(message?.message).toContain("from what it's in, Unreleased.");
	});

	it('accepts a nested member added since the member holding it was released', () => {
		expect(nested('1.1.0', 'Unreleased')).toEqual([]);
	});

	it('rejects a nested member older than the unreleased member holding it', () => {
		expect(nested('Unreleased', '1.2.0')).toEqual(['memberSince']);
	});

	it('accepts a later signature that the next package release adds', () => {
		expect(overloads('Unreleased')).toEqual([]);
	});
});

describe('version-tags on exports it leaves to other rules', () => {
	it('leaves an export list to local/inline-exports', () => {
		expect(
			messageIds('1.2.0', '/** Doubles. */', 'const double = 2;', 'export { double };'),
		).toEqual([]);
	});

	it('leaves a re-export to the module it comes from', () => {
		expect(messageIds('1.2.0', "export { double } from './double.ts';")).toEqual([]);
	});
});

describe('version-tags and other comments', () => {
	it('reads the doc comment past a line comment, as jsdoc and TypeDoc do', () => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				'// A note that is not documentation.',
				'export const double = 2;',
			),
		).toEqual([]);
	});
});

describe('version-tags configuration', () => {
	it.each(['1.2', 'latest', '1.2.3.4', '01.2.0', ''])(
		'reports a package version of %j',
		(version) => {
			expect(messageIds(version, 'export const double = 2;')).toEqual(['invalidVersion']);
		},
	);

	it('requires whether the changelog has an `## Unreleased` section', () => {
		const [base] = config('1.2.0');
		const lint = (): Linter.LintMessage[] => {
			return linter.verify(
				'export const double = 2;\n',
				[{ ...base, rules: { 'local/version-tags': ['error', { version: '1.2.0' }] } }],
				'fixture.ts',
			);
		};
		expect(lint).toThrow(/hasUnreleased/v);
	});

	it("reads a package.json without a version as '', which the rule reports as none", () => {
		const version = packageVersion(path.join(import.meta.dirname, 'fixtures', 'unversioned'));
		expect(version).toBe('');
		const [message] = linter.verify(
			'export const double = 2;\n',
			config(version),
			'fixture.ts',
		);
		expect(message?.message).toMatch(/It has none\.$/v);
	});

	it('gates on a fixture package at 1.2.0, read from its package.json', () => {
		const version = packageVersion(path.join(import.meta.dirname, 'fixtures', 'stable'));
		expect(messageIds(version, '/** Doubles. */', 'export const double = 2;')).toEqual([
			'missingSince',
		]);
		expect(
			messageIds(
				version,
				'/**',
				'Doubles.',
				'@since 1.3.0',
				'*/',
				'export const double = 2;',
			),
		).toEqual(['futureSince']);
		expect(
			messageIds(
				version,
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'@deprecated',
				'*/',
				'export const a = 2;',
			),
		).toEqual(['deprecatedReason']);
	});
});
