// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Rule } from 'eslint';

import {
	documentationCommentOf,
	exportedDeclarations,
	isDocumentationComment,
	tagsOf,
	type DocumentationComment,
	type ExportedDeclaration,
} from './api-comments.ts';

/** A version's major, minor and patch numbers. */
type Version = readonly [number, number, number];

/** What a doc comment documents, when that's part of the package's API. */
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

/** A class or interface declaration, with its members. */
interface Container {
	readonly body: { readonly body: readonly Member[] };
}

// The declarations whose members are API too.
const containers: ReadonlySet<string> = new Set(['ClassDeclaration', 'TSInterfaceDeclaration']);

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

// Every member is API except a `private` or `#name` one, and a static block, which has no name.
function isApi(member: Member): boolean {
	return (
		member.type !== 'StaticBlock' &&
		member.key?.type !== 'PrivateIdentifier' &&
		member.accessibility !== 'private'
	);
}

/**
Gates `@since` and `@deprecated` on the package's version (CONTRIBUTING.md, "Doc comments"). Either
tag may only document the package's API: an exported declaration, or a member of one that isn't
`private` or `#name`. Below 1.0.0 neither may appear. From 1.0.0 every exported declaration carries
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
				"The package's version, {{version}}, isn't `X.Y.Z`, so `@since` and `@deprecated` can't be checked.",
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
						data: { version: configuredVersion },
					});
				},
			};
		}
		const isStable = version[0] >= 1;
		const api = new Map<DocumentationComment, ApiComment>();

		const sinceOf = (comment: DocumentationComment | undefined): Version | undefined => {
			const since = comment && tagsOf(comment).find((tag) => tag.name === 'since');
			return since && parseVersion(since.text, exactVersion);
		};

		/**
		Records an exported declaration's doc comment, and its members', as the package's API, and
		reports one with no doc comment from 1.0.0, since it needs `@since`.
		@param exported - The declaration, and the statement its doc comment sits above.
		*/
		const recordExport = (exported: ExportedDeclaration): void => {
			const { statement, declaration } = exported;
			const comment = documentationCommentOf(sourceCode, statement);
			if (comment !== undefined) {
				api.set(comment, { kind: 'declaration' });
			} else if (isStable) {
				context.report({
					node: statement,
					messageId: 'missingSince',
					data: { version: configuredVersion },
				});
			}
			if (!containers.has(declaration.type)) {
				return;
			}
			const declarationSince = sinceOf(comment);
			for (const member of (declaration as unknown as Container).body.body) {
				const memberComment = isApi(member)
					? documentationCommentOf(sourceCode, member as unknown as Rule.Node)
					: undefined;
				if (memberComment !== undefined) {
					api.set(memberComment, {
						kind: 'member',
						...(declarationSince && { declarationSince }),
					});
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
				for (const exported of exportedDeclarations(sourceCode, node)) {
					recordExport(exported);
				}
			},
			ExportDefaultDeclaration(node) {
				recordExport({ statement: node, declaration: node.declaration });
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
@returns Its `version`.
@example
```ts
packageVersion('packages/api'); // '0.1.0'
```
*/
export function packageVersion(directory: string): string {
	const manifest = readFileSync(path.join(directory, 'package.json'), 'utf8');
	return (JSON.parse(manifest) as { readonly version: string }).version;
}
