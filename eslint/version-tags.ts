// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Rule } from 'eslint';

import {
	documentationCommentOf,
	isDocumentationComment,
	tagsOf,
	type DocumentationComment,
} from './api-comments.ts';

/** A version's major, minor and patch numbers. */
type Version = readonly [number, number, number];

/**
What a doc comment documents, when that's part of the package's API. A member is a class's or
interface's, a property of an exported object, or an overloaded function's signature after its first.
*/
interface ApiComment {
	readonly kind: 'declaration' | 'member';
	/** For a member, its declaration's `@since`, when that is valid. */
	readonly declarationSince?: Version;
}

/** A class or interface member: enough to tell whether it's public. */
interface Member {
	readonly type: string;
	readonly key?: { readonly type: string };
	readonly accessibility?: string;
}

/** An exported declaration: enough to tell a function's name. */
interface Declaration {
	readonly type: string;
	readonly id?: { readonly name?: string } | null | undefined;
}

/** A class or interface declaration, with its members. */
interface Container {
	readonly body: { readonly body: readonly Member[] };
}

// The declarations whose members are API too.
const containers: ReadonlySet<string> = new Set(['ClassDeclaration', 'TSInterfaceDeclaration']);

// A function declaration, or one signature of an overloaded one.
const functionDeclarations: ReadonlySet<string> = new Set([
	'FunctionDeclaration',
	'TSDeclareFunction',
]);

// What an object's properties stop being an export's members inside: a function's body, or a class's,
// whose members are counted on their own.
const memberBoundaries: ReadonlySet<string> = new Set([
	'ArrowFunctionExpression',
	'FunctionDeclaration',
	'FunctionExpression',
	'ClassBody',
]);

// What `@since` takes.
const exactVersion = /^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)$/v;

// A package's version, whose prerelease or build suffix the gate ignores.
const releaseVersion = /^(?<major>\d+)\.(?<minor>\d+)\.(?<patch>\d+)(?:[\-+]\S*)?$/v;

/**
Reads a version's numbers.
@param text - The version, such as `1.2.0`.
@param pattern - What the version must match, with `major`, `minor` and `patch` groups.
@returns The numbers, or nothing when `text` doesn't match.
*/
function parseVersion(text: string, pattern: RegExp): Version | undefined {
	const groups = pattern.exec(text)?.groups;
	return groups && [Number(groups.major), Number(groups.minor), Number(groups.patch)];
}

/**
Compares two versions.
@param a - One version.
@param b - The other.
@returns Negative when `a` is older, positive when it's newer, and 0 when they're the same.
*/
function compare(a: Version, b: Version): number {
	return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

// Every class or interface member is API except a `private` or `#name` one, and a static block,
// which has no name.
function isApi(member: Member): boolean {
	return (
		member.type !== 'StaticBlock' &&
		member.key?.type !== 'PrivateIdentifier' &&
		member.accessibility !== 'private'
	);
}

/**
Finds the export an object's property is a member of: the one whose value holds the object, outside
any function.
@param property - A property in an object literal.
@returns The `export` statement, or nothing when the property isn't an export's member.
*/
function exportHolding(property: Rule.Node): Rule.Node | undefined {
	for (let node = property.parent; node !== null; node = node.parent) {
		if (memberBoundaries.has(node.type)) {
			return undefined;
		}
		if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
			return node;
		}
	}
	return undefined;
}

/**
Gates `@since` and `@deprecated` on the package's version (CONTRIBUTING.md, "Doc comments"). Either
tag may only document the package's API: an exported declaration, or a member of one: a property of
an exported object, or a class's or interface's member that isn't `private` or `#name`. Below 1.0.0 neither may appear. From 1.0.0 every exported declaration carries
`@since X.Y.Z`, no newer than the package; a member's own `@since` is newer than its declaration's;
and `@deprecated` says what to use instead. Configured with the package's `version`.
*/
export const versionTags: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: { description: "Gate `@since` and `@deprecated` on the package's version" },
		schema: {
			type: 'array',
			items: [
				{
					type: 'object',
					properties: { version: { type: 'string' } },
					required: ['version'],
					additionalProperties: false,
				},
			],
			minItems: 1,
			maxItems: 1,
		},
		messages: {
			invalidVersion:
				'Give the package a version written `X.Y.Z` in its package.json, so `@since` and `@deprecated` can be checked. It has {{version}}.',
			notApi: "`@{{tag}}` documents the package's API, so it belongs only on an exported declaration or on a member of one that isn't private.",
			beforeOne:
				'The package is at {{version}}, and `@{{tag}}` starts at 1.0.0. Until then, change or delete code rather than marking it.',
			missingSince:
				'Give each exported declaration `@since X.Y.Z`, the version that added it. The package is at {{version}}.',
			invalidSince: '`@since` takes a version written `X.Y.Z`, such as `1.2.0`.',
			futureSince: '`@since {{since}}` is newer than the package, which is at {{version}}.',
			memberSince:
				"A member's own `@since` must be newer than its declaration's, {{declaration}}. Otherwise leave it out.",
			deprecatedReason: 'Say what to use instead after `@deprecated`.',
		},
	},
	create: (context) => {
		const { sourceCode } = context;
		const [{ version: configuredVersion }] = context.options as [{ version: string }];
		const version = parseVersion(configuredVersion, releaseVersion);
		if (version === undefined) {
			return {
				Program(node) {
					context.report({
						node,
						messageId: 'invalidVersion',
						data: {
							version: configuredVersion === '' ? 'none' : `\`${configuredVersion}\``,
						},
					});
				},
			};
		}
		const isStable = version[0] >= 1;
		const api = new Map<DocumentationComment, ApiComment>();
		// Each exported function's `@since`, by name, which its later overload signatures go by.
		const signatures = new Map<string, Version | undefined>();

		const sinceOf = (comment: DocumentationComment | undefined): Version | undefined => {
			const since = comment && tagsOf(comment).find((tag) => tag.name === 'since');
			return since && parseVersion(since.text, exactVersion);
		};

		/**
		Records a member's doc comment as the package's API.
		@param comment - The member's doc comment, if it has one.
		@param declarationSince - Its declaration's `@since`, if that's valid.
		*/
		const recordMember = (
			comment: DocumentationComment | undefined,
			declarationSince: Version | undefined,
		): void => {
			if (comment !== undefined) {
				api.set(comment, { kind: 'member', ...(declarationSince && { declarationSince }) });
			}
		};

		/**
		Records an exported declaration's doc comment, and its members', as the package's API, and
		reports one with no doc comment from 1.0.0, since it needs `@since`. An overloaded function is
		documented on its first signature, and each later one is a member of it.
		@param statement - What the doc comment sits above: the `export`.
		@param declaration - What it exports.
		*/
		const recordExport = (statement: Rule.Node, declaration: Declaration): void => {
			const comment = documentationCommentOf(sourceCode, statement);
			const name = functionDeclarations.has(declaration.type)
				? declaration.id?.name
				: undefined;
			if (name !== undefined && signatures.has(name)) {
				recordMember(comment, signatures.get(name));
				return;
			}
			if (comment !== undefined) {
				api.set(comment, { kind: 'declaration' });
			} else if (isStable) {
				context.report({
					node: statement,
					messageId: 'missingSince',
					data: { version: configuredVersion },
				});
			}
			const declarationSince = sinceOf(comment);
			if (name !== undefined) {
				signatures.set(name, declarationSince);
			}
			if (!containers.has(declaration.type)) {
				return;
			}
			for (const member of (declaration as unknown as Container).body.body) {
				if (isApi(member)) {
					recordMember(
						documentationCommentOf(sourceCode, member as unknown as Rule.Node),
						declarationSince,
					);
				}
			}
		};

		/**
		Checks one doc comment's `@since` and `@deprecated` tags.
		@param comment - The doc comment.
		*/
		const check = (comment: DocumentationComment): void => {
			const role = api.get(comment);
			const tags = tagsOf(comment).filter(
				(tag) => tag.name === 'since' || tag.name === 'deprecated',
			);
			for (const tag of tags) {
				const report = (messageId: string, data: Record<string, string> = {}): void => {
					context.report({
						loc: { line: tag.line, column: 0 },
						messageId,
						data: { tag: tag.name, version: configuredVersion, ...data },
					});
				};
				const since = parseVersion(tag.text, exactVersion);
				if (role === undefined) {
					report('notApi');
				} else if (!isStable) {
					report('beforeOne');
				} else if (tag.name === 'deprecated') {
					if (tag.text === '') {
						report('deprecatedReason');
					}
				} else if (since === undefined) {
					report('invalidSince');
				} else if (compare(since, version) > 0) {
					report('futureSince', { since: tag.text });
				} else if (
					role.declarationSince !== undefined &&
					compare(since, role.declarationSince) <= 0
				) {
					report('memberSince', { declaration: role.declarationSince.join('.') });
				}
			}
			if (
				isStable &&
				role?.kind === 'declaration' &&
				tags.every((tag) => tag.name !== 'since')
			) {
				context.report({
					loc: comment.loc,
					messageId: 'missingSince',
					data: { version: configuredVersion },
				});
			}
		};

		return {
			ExportNamedDeclaration(node) {
				if (node.declaration) {
					recordExport(node, node.declaration);
				}
			},
			ExportDefaultDeclaration(node) {
				recordExport(node, node.declaration);
			},
			Property(node) {
				const exported = exportHolding(node);
				if (exported === undefined) {
					return;
				}
				const declarationSince = sinceOf(documentationCommentOf(sourceCode, exported));
				recordMember(documentationCommentOf(sourceCode, node), declarationSince);
			},
			'Program:exit'() {
				for (const comment of sourceCode.getAllComments()) {
					if (!isDocumentationComment(comment)) {
						continue;
					}
					check(comment);
				}
			},
		};
	},
};

/**
Reads a package's version, which configures the rule for that package's files.
@param directory - Where the package's package.json is, such as `packages/api`.
@returns Its `version`, or nothing (`''`) when it has none, which the rule reports.
@example
```ts
packageVersion('packages/api'); // '0.1.0'
```
*/
export function packageVersion(directory: string): string {
	const manifest = readFileSync(path.join(directory, 'package.json'), 'utf8');
	const { version } = JSON.parse(manifest) as { readonly version?: unknown };
	return typeof version === 'string' ? version : '';
}
