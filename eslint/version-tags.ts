// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Rule, SourceCode } from 'eslint';

type Comment = ReturnType<SourceCode['getAllComments']>[number];

/** A doc comment, which ESLint always gives a location. */
type DocumentationComment = Comment & { readonly loc: NonNullable<Comment['loc']> };

/** A version's major, minor and patch numbers. */
type Version = readonly [number, number, number];

/** A block tag in a doc comment, such as `@since 1.2.0`, with the text up to the next tag. */
interface Tag {
	readonly name: string;
	readonly text: string;
	readonly line: number;
}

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

/** A declaration: enough to tell whether it holds members. */
interface Declaration {
	readonly type: string;
}

/** A class or interface declaration, with its members. */
interface Container {
	readonly body: { readonly body: readonly Member[] };
}

// The declarations whose public members are API too.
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

/**
Reads a doc comment's block tags. A tag starts a line, after any `*` prefix, and runs to the next
tag. Lines inside a code fence never start one.
@param comment - The doc comment.
@returns Its tags, in order.
*/
function tagsOf(comment: DocumentationComment): Tag[] {
	const tags: { name: string; lines: string[]; line: number }[] = [];
	let isFenced = false;
	for (const [index, raw] of comment.value.split('\n').entries()) {
		const line = raw.replace(/^\s*\*?\s*/v, '');
		if (line.startsWith('```')) {
			isFenced = !isFenced;
		}
		// Both groups are always set when the pattern matches.
		const tag = isFenced ? undefined : /^@(?<name>[A-Za-z]+)(?<rest>.*)$/v.exec(line)?.groups;
		if (tag === undefined) {
			tags.at(-1)?.lines.push(line);
		} else {
			tags.push({
				name: String(tag.name),
				lines: [String(tag.rest)],
				line: comment.loc.start.line + index,
			});
		}
	}
	return tags.map(({ name, lines, line }) => ({ name, text: lines.join('\n').trim(), line }));
}

function isDocumentationComment(comment: Comment | undefined): comment is DocumentationComment {
	return (
		comment?.type === 'Block' &&
		comment.value.startsWith('*') &&
		comment.loc !== undefined &&
		comment.loc !== null
	);
}

function isPublic(member: Member): boolean {
	return (
		member.type !== 'StaticBlock' &&
		member.key?.type !== 'PrivateIdentifier' &&
		(member.accessibility === undefined || member.accessibility === 'public')
	);
}

/**
Gates `@since` and `@deprecated` on the package's version (CONTRIBUTING.md, "Doc comments"). Either
tag may only document the package's API: an exported declaration, or a public member of one. Below
1.0.0 neither may appear. From 1.0.0 every exported declaration carries `@since X.Y.Z`, no newer than
the package; a member's own `@since` is newer than its declaration's; and `@deprecated` says what to
use instead. Configured with the package's `version`.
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
			notApi: "`@{{tag}}` documents the package's API, so it belongs only on an exported declaration or a public member of one.",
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
		const [{ version: packageVersion }] = context.options as [{ version: string }];
		const version = parseVersion(packageVersion, releaseVersion);
		if (version === undefined) {
			return {
				Program(node) {
					context.report({
						node,
						messageId: 'invalidVersion',
						data: { version: packageVersion },
					});
				},
			};
		}
		const isStable = version[0] >= 1;
		const api = new Map<Comment, ApiComment>();

		function commentOf(node: Rule.Node): DocumentationComment | undefined {
			const comment = sourceCode.getCommentsBefore(node).at(-1);
			return isDocumentationComment(comment) ? comment : undefined;
		}

		function sinceOf(comment: DocumentationComment | undefined): Version | undefined {
			const since = comment && tagsOf(comment).find((tag) => tag.name === 'since');
			return since && parseVersion(since.text, exactVersion);
		}

		/**
		Records an exported declaration's doc comment, and its public members', as the package's API.
		@param statement - What its doc comment sits above: the `export`, or the declaration itself.
		@param declaration - The declaration, whose members may be API too.
		*/
		function exported(statement: Rule.Node, declaration: Declaration): void {
			const comment = commentOf(statement);
			if (comment !== undefined) {
				api.set(comment, { kind: 'declaration' });
			} else if (isStable) {
				context.report({
					node: statement,
					messageId: 'missingSince',
					data: { version: packageVersion },
				});
			}
			if (!containers.has(declaration.type)) {
				return;
			}
			const declarationSince = sinceOf(comment);
			for (const member of (declaration as unknown as Container).body.body) {
				const memberComment = isPublic(member)
					? commentOf(member as unknown as Rule.Node)
					: undefined;
				if (memberComment !== undefined) {
					api.set(memberComment, {
						kind: 'member',
						...(declarationSince && { declarationSince }),
					});
				}
			}
		}

		/**
		Checks one doc comment's `@since` and `@deprecated` tags.
		@param comment - The doc comment.
		@param packageRelease - The package's version.
		*/
		function check(comment: DocumentationComment, packageRelease: Version): void {
			const role = api.get(comment);
			const tags = tagsOf(comment).filter(
				(tag) => tag.name === 'since' || tag.name === 'deprecated',
			);
			for (const tag of tags) {
				const report = (messageId: string, data: Record<string, string> = {}): void => {
					context.report({
						loc: { line: tag.line, column: 0 },
						messageId,
						data: { tag: tag.name, version: packageVersion, ...data },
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
				} else if (compare(since, packageRelease) > 0) {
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
					data: { version: packageVersion },
				});
			}
		}

		return {
			ExportNamedDeclaration(node) {
				if (node.declaration !== null && node.declaration !== undefined) {
					exported(node, node.declaration);
					return;
				}
				// A re-export from another module is documented there.
				if (node.source !== null && node.source !== undefined) {
					return;
				}
				// `export { name }`: the doc comment sits above the declaration it names.
				const scope = sourceCode.getScope(node);
				for (const { local } of node.specifiers) {
					const definition = scope.set.get(sourceCode.getText(local))?.defs[0];
					if (definition === undefined) {
						continue;
					}
					const statement =
						definition.type === 'Variable' ? definition.parent : definition.node;
					exported(statement as Rule.Node, definition.node);
				}
			},
			ExportDefaultDeclaration(node) {
				exported(node, node.declaration);
			},
			'Program:exit'() {
				for (const comment of sourceCode.getAllComments()) {
					if (!isDocumentationComment(comment)) {
						continue;
					}
					check(comment, version);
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
