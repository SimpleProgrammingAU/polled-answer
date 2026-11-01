// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

import {
	compareVersions,
	exactVersion,
	releaseVersion,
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
	/** For a member, its declaration's `@since`, when that is valid. */
	readonly declarationSince?: Version;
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

// What a member's declaration is, when it has one.
const exportStatements: ReadonlySet<string> = new Set([
	'ExportNamedDeclaration',
	'ExportDefaultDeclaration',
]);

// The selectors as ESLint visitors take them: one list each.
const declarations = apiDeclarations.join(', ');
const members = apiMembers.join(', ');

/**
Gates `@since` and `@deprecated` on the package's version (CONTRIBUTING.md, "Doc comments"). Either
tag may only document the package's API, as `package-api.ts` selects it. Below 1.0.0 neither may
appear. From 1.0.0 every exported declaration carries `@since X.Y.Z`, no newer than the package; a
member's own `@since` is newer than its declaration's, the export it's written in; and `@deprecated`
says what to use instead. Configured with the package's `version`.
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
			notApi: '`@{{tag}}` documents the package\'s API (CONTRIBUTING.md, "Doc comments"), so it belongs only on what\'s listed there.',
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
		const isStable = version[0] >= 1;
		const api = new Map<DocumentationComment, ApiComment>();
		// Each exported function's `@since`, by name, which its later overload signatures go by.
		const signatures = new Map<string, Version | undefined>();

		const sinceOf = (comment: DocumentationComment | undefined): Version | undefined => {
			const since = comment && tagsOf(comment).find((tag) => tag.name === 'since');
			return since && exactVersion(since.text);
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
		Records an export statement's doc comment as the package's API, and reports one with no doc
		comment from 1.0.0, since it needs `@since`. An overloaded function is documented on its first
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
			} else if (isStable) {
				context.report({
					node: statement,
					messageId: 'missingSince',
					data: { version: configuredVersion },
				});
			}
			if (name !== undefined) {
				signatures.set(name, sinceOf(comment));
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
				const since = exactVersion(tag.text);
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
				} else if (compareVersions(since, version) > 0) {
					report('futureSince', { since: tag.text });
				} else if (
					role.declarationSince !== undefined &&
					compareVersions(since, role.declarationSince) <= 0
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
			[declarations]: recordExport,
			[members](member: Rule.Node) {
				// Exports are at the top level, so a member's is among its ancestors, when it has one.
				const exported = sourceCode
					.getAncestors(member)
					.find((node): node is Rule.Node => exportStatements.has(node.type));
				recordMember(
					documentationCommentOf(sourceCode, member),
					sinceOf(exported && documentationCommentOf(sourceCode, exported)),
				);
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
