// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import { describe, expect, it } from 'vitest';

import { packageVersion, versionTags } from './version-tags.ts';

const linter = new Linter();

function messageIds(version: string, ...lines: string[]): (string | undefined)[] {
	const config: Linter.Config[] = [
		{
			files: ['**/*.ts'],
			languageOptions: { parser: ts.parser },
			plugins: { local: { rules: { 'version-tags': versionTags } } },
			rules: { 'local/version-tags': ['error', { version }] },
		},
	];
	return linter
		.verify(`${lines.join('\n')}\n`, config, 'fixture.ts')
		.map((message) => message.messageId);
}

describe('version-tags below 1.0.0', () => {
	it('accepts doc comments without version tags', () => {
		expect(messageIds('0.1.0', '/** Doubles. */', 'export const double = 2;')).toEqual([]);
	});

	it.each(['@since 0.1.0', '@deprecated Use triple instead.'])(
		'rejects %s on an export',
		(tag) => {
			expect(
				messageIds('0.1.0', '/**', 'Doubles.', tag, '*/', 'export const double = 2;'),
			).toEqual(['beforeOne']);
		},
	);

	it('needs no @since on an export', () => {
		expect(messageIds('0.9.9', 'export const double = 2;')).toEqual([]);
	});
});

describe('version-tags from 1.0.0', () => {
	it.each([
		['a constant', 'export const double = 2;'],
		['a function', 'export function double(): number { return 2; }'],
		['a class', 'export class Doubler {}'],
		['an interface', 'export interface Doubler {}'],
		['a type alias', 'export type Doubled = number;'],
		['a default export', 'export default function double(): number { return 2; }'],
	])('accepts @since on %s', (_kind, declaration) => {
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

	it.each(['1.2', '1.2.0-beta', 'v1.2.0', ''])('rejects @since %j', (since) => {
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

describe('version-tags on export lists', () => {
	it.each([
		['a constant', 'const double = 2;', 'double'],
		['a function', 'function double(): number { return 2; }', 'double'],
	])('reads the doc comment above %s', (_kind, declaration, name) => {
		expect(
			messageIds(
				'1.2.0',
				'/**',
				'Doubles.',
				'@since 1.0.0',
				'*/',
				declaration,
				`export { ${name} };`,
			),
		).toEqual([]);
	});

	it('rejects a listed declaration without @since', () => {
		expect(
			messageIds('1.2.0', '/** Doubles. */', 'const double = 2;', 'export { double };'),
		).toEqual(['missingSince']);
	});

	it('ignores a name with no declaration', () => {
		expect(messageIds('1.2.0', 'export { missing };')).toEqual([]);
	});

	it('leaves a re-export to the module it comes from', () => {
		expect(messageIds('1.2.0', "export { double } from './double.ts';")).toEqual([]);
	});
});

describe('version-tags configuration', () => {
	it.each(['1.2', 'latest', '1.2.3.4'])('reports a package version of %j', (version) => {
		expect(messageIds(version, 'export const double = 2;')).toEqual(['invalidVersion']);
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

	it("reads a package's version from its package.json", () => {
		expect(packageVersion(path.resolve(import.meta.dirname, '..', 'packages', 'api'))).toMatch(
			/^\d+\.\d+\.\d+/v,
		);
	});
});
