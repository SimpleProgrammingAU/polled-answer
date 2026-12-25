// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

import {
	compareVersions,
	exactVersion,
	isReleased,
	releaseVersion,
	unreleased,
	type Version,
} from '../scripts/lib/versions.ts';
import {
	documentationCommentOf,
	isDocumentationComment,
	tagsOf,
	type DocumentationComment,
} from './api-comments.ts';
import { apiDeclarations, apiMembers } from './package-api.ts';

/**
What a doc comment documents, when that's part of the package's API (`package-api.ts`). A member is
any of it but an export statement, or an overloaded function's signature after its first.
*/
interface ApiComment {
	readonly kind: 'declaration' | 'member';
	/**
	For a member, the `@since` it would have from what it's in, the nearest export or member that
	holds it, when that is valid.
	*/
	readonly heldSince?: Since;
}

/** What `@since` names: a version, or `Unreleased` for the next package release. */
type Since = Version | typeof unreleased;

/** The rule's options: the package's `version`, and whether its changelog has `## Unreleased`. */
interface Options {
	readonly version: string;
	readonly hasUnreleased: boolean;
}

/** An export statement that declares something: enough to tell a function's name. */
interface Export {
	readonly declaration: {
		readonly type: string;
		readonly id?: { readonly name?: string } | null | undefined;
	};
}

// A function declaration, or one signature of an overloaded one.
const functionDeclarations: ReadonlySet<string> = new Set([
	'FunctionDeclaration',
	'TSDeclareFunction',
]);

// The selectors as ESLint visitors take them: one list each.
const declarations = apiDeclarations.join(', ');
const members = apiMembers.join(', ');

// What an `@since` tag's text names, or nothing when it names neither a version nor `Unreleased`.
function readSince(text: string): Since | undefined {
	return text === unreleased ? unreleased : exactVersion(text);
}

// Negative when `a` is older, positive when it's newer, and 0 when they're the same, as
// compareVersions has it. `Unreleased` is newer than every version.
function compareSince(a: Since, b: Since): number {
	return a === unreleased || b === unreleased
		? Number(a === unreleased) - Number(b === unreleased)
		: compareVersions(a, b);
}

// How a message writes what `@since` names.
function sinceText(since: Since): string {
	return since === unreleased ? unreleased : since.join('.');
}

/**
Gates `@since` and `@deprecated` on the package's version (CONTRIBUTING.md, "Versions"). Either tag
may only document the package's API, as `package-api.ts` selects it. `@since` starts with the
package's first release, so a package at 0.0.0 has none, and `@deprecated` starts at 1.0.0. From its
first release every exported declaration carries `@since X.Y.Z`, no newer than the package, or
`@since Unreleased` for the next package release. `Unreleased` is newer than every version, and is
allowed only while the package's changelog has an `## Unreleased` section, which a package release
renames. A member's own `@since` is newer than the one it would have from the nearest export or
member that holds it, and `@deprecated` says what to use instead. A doc comment has at most one of
each. Configured with the package's `version`, and `hasUnreleased`, whether its changelog has that
section.
*/
export const versionTags: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: {
			description: "Gate `@since` and `@deprecated` on the package's version and changelog",
		},
		schema: {
			type: 'array',
			items: [
				{
					type: 'object',
					properties: {
						version: { type: 'string' },
						hasUnreleased: { type: 'boolean' },
					},
					required: ['version', 'hasUnreleased'],
					additionalProperties: false,
				},
			],
			minItems: 1,
			maxItems: 1,
		},
		messages: {
			invalidVersion:
				'Give the package a version written `X.Y.Z` in its package.json, so `@since` and `@deprecated` can be checked. It has {{version}}.',
			notApi: '`@{{tag}}` documents the package\'s API (CONTRIBUTING.md, "Doc comments"), so it belongs only on what\'s listed there.',
			neverReleased:
				'The package is at {{version}}, so it has never been released, and `@since` starts with its first package release. Leave it out until then.',
			beforeOne:
				'The package is at {{version}}, and `@deprecated` starts at 1.0.0. Until then, change or delete code rather than marking it.',
			missingSince:
				"Give each exported declaration `@since X.Y.Z`, the version that added it. Until a package release adds it, write `@since Unreleased`, and list the change under the changelog's `## Unreleased`. The package is at {{version}}.",
			invalidSince:
				'`@since` takes a version written `X.Y.Z`, such as `1.2.0`, or `Unreleased` until a package release adds what it documents.',
			futureSince:
				"`@since {{since}}` is newer than the package, which is at {{version}}. Until a package release adds it, write `@since Unreleased`, and list the change under the changelog's `## Unreleased`.",
			noUnreleased:
				"`@since Unreleased` stands for the next package release, but the package's changelog has no `## Unreleased` section. If a package release has added it, write that version, such as {{release}}. Otherwise list the change under `## Unreleased`.",
			memberSince:
				"A member's own `@since` must be newer than the one it would have from what it's in, {{held}}. Otherwise leave it out.",
			deprecatedReason: 'Say what to use instead after `@deprecated`.',
			repeatedTag:
				"A doc comment has at most one `@{{tag}}`. Keep the `@since` that's right, or say everything to use instead in one `@deprecated`.",
		},
	},
	create: (context) => {
		const { sourceCode } = context;
		const [{ version: configuredVersion, hasUnreleased }] = context.options as [Options];
		const version = releaseVersion(configuredVersion);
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
		const hasSince = isReleased(version);
		const isStable = version[0] >= 1;
		const api = new Map<DocumentationComment, ApiComment>();
		// Each exported function's `@since`, by name, which its later overload signatures go by.
		const signatures = new Map<string, Since | undefined>();
		// Each export's `@since`, and each member's, or for one without its own the one it has from what
		// it's in. The members inside it go by it.
		const added = new Map<object, Since | undefined>();

		// A doc comment's `@since`, when it has one and it's valid. One that noUnreleased rejects gives
		// what the comment documents nothing to go by, so its members are checked against the package
		// alone. So does one of several, since any of them could be the wrong one.
		const sinceOf = (comment: DocumentationComment | undefined): Since | undefined => {
			const tags = comment ? tagsOf(comment).filter((tag) => tag.name === 'since') : [];
			const [since] = tags;
			const named = since && tags.length === 1 ? readSince(since.text) : undefined;
			return named === unreleased && !hasUnreleased ? undefined : named;
		};

		/**
		Records a member's doc comment as the package's API.
		@param comment - The member's doc comment, if it has one.
		@param heldSince - The `@since` it would have from what it's in, if that's valid.
		*/
		const recordMember = (
			comment: DocumentationComment | undefined,
			heldSince: Since | undefined,
		): void => {
			if (comment !== undefined) {
				api.set(comment, { kind: 'member', ...(heldSince && { heldSince }) });
			}
		};

		/**
		Records an export statement's doc comment as the package's API, and reports one with no doc
		comment once the package has been released, since it needs `@since`. An overloaded function is documented on its first
		signature, and each later one is a member of it.
		@param statement - The `export`, which the doc comment sits above.
		*/
		const recordExport = (statement: Rule.Node): void => {
			const comment = documentationCommentOf(sourceCode, statement);
			const { declaration } = statement as unknown as Export;
			const name = functionDeclarations.has(declaration.type)
				? declaration.id?.name
				: undefined;
			if (name !== undefined && signatures.has(name)) {
				recordMember(comment, signatures.get(name));
				return;
			}
			if (comment !== undefined) {
				api.set(comment, { kind: 'declaration' });
			} else if (hasSince) {
				context.report({
					node: statement,
					messageId: 'missingSince',
					data: { version: configuredVersion },
				});
			}
			const since = sinceOf(comment);
			added.set(statement, since);
			if (name !== undefined) {
				signatures.set(name, since);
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
			for (const [index, tag] of tags.entries()) {
				const isRepeated = tags.slice(0, index).some(({ name }) => name === tag.name);
				const report = (messageId: string, data: Record<string, string> = {}): void => {
					context.report({
						loc: { line: tag.line, column: 0 },
						messageId,
						data: { tag: tag.name, version: configuredVersion, ...data },
					});
				};
				const since = readSince(tag.text);
				if (role === undefined) {
					report('notApi');
				} else if (!hasSince && tag.name === 'since') {
					report('neverReleased');
				} else if (!isStable && tag.name === 'deprecated') {
					report('beforeOne');
				} else if (isRepeated) {
					report('repeatedTag');
				} else if (tag.name === 'deprecated') {
					if (tag.text === '') {
						report('deprecatedReason');
					}
				} else if (since === undefined) {
					report('invalidSince');
				} else if (since === unreleased && !hasUnreleased) {
					report('noUnreleased', { release: version.join('.') });
				} else if (since !== unreleased && compareVersions(since, version) > 0) {
					report('futureSince', { since: tag.text });
				} else if (
					role.heldSince !== undefined &&
					compareSince(since, role.heldSince) <= 0
				) {
					report('memberSince', { held: sinceText(role.heldSince) });
				}
			}
			if (
				hasSince &&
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
			[declarations]: recordExport,
			[members](member: Rule.Node) {
				// What holds a member is visited before it, so it's recorded already.
				const holder = sourceCode.getAncestors(member).findLast((node) => added.has(node));
				const heldSince = holder && added.get(holder);
				const comment = documentationCommentOf(sourceCode, member);
				recordMember(comment, heldSince);
				added.set(member, sinceOf(comment) ?? heldSince);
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
