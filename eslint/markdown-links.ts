// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from 'node:fs';
import path from 'node:path';

import type { MarkdownRuleDefinition } from '@eslint/markdown';
import type { Definition, Image, Link, LinkReference } from 'mdast';

import { isAt, linkTarget, type Target } from '../scripts/lib/links.ts';
import {
	customHeadingId,
	headingsByNode,
	headingsIn,
	headingWords,
	idsWithoutCustomIds,
	type PageHeading,
} from '../scripts/lib/markdown.ts';
import { isSamePath, toPosix } from '../scripts/lib/workspace.ts';
import {
	citationsIn,
	hasFragment,
	headingsNamed,
	headingsOf,
	proseOf,
	sectionHeading,
	type AdrCitation,
	type HeadingCitation,
	type SectionCitation,
} from './cross-references.ts';
import { outsideQuotes } from './prose.ts';

/**
Requires each relative link, image and link definition in Markdown to lead to a file or directory
in the repository, and its fragment, on a link to a Markdown file, the one it's in included, to name
a heading there by the id GitHub gives it. A link that starts with `/` starts from the repository's
root. A link whose text cites an ADR, or a section by its number or its heading, as in
`see ADR 0009`, `roadmap §3` or `docs/api-conventions.md, "Errors"`, must lead there, and cite
nothing else, since it leads to one place. A citation wholly in a code span quotes the form, and
isn't read, and a section with no doc's name, in an external link, is the linked page's. No heading
gives itself an id with `{#…}`, as in `## Title {#id}`, which GitHub doesn't honour. External links
are never fetched.
@param root - The repository's root.
@returns The rule.
@example
```ts
const rules = { 'markdown-links': markdownLinks(import.meta.dirname) };
```
*/
export function markdownLinks(root: string): MarkdownRuleDefinition {
	return {
		meta: {
			type: 'problem',
			docs: {
				description:
					'Require relative links to lead to files and headings that exist, a link that cites an ADR or a section to lead to it and cite nothing else, and no heading to give itself an id',
			},
			languages: ['markdown/commonmark', 'markdown/gfm'],
			schema: [],
			messages: {
				outside:
					'`{{url}}` leads outside the repository, so the link breaks wherever the repository is published.',
				missingFile: "`{{url}}` leads to a file that doesn't exist.",
				missingHeading: '`{{file}}` has no heading with the id `{{fragment}}`.',
				adr: 'The link cites ADR {{number}}, so lead it to that ADR, in docs/adr.',
				missingSection:
					'`{{file}}` has no section {{number}}: none of its headings starts `{{number}}.`.',
				section:
					'The link cites section {{number}} of `{{file}}`, so lead it to that heading, `#{{id}}`.',
				heading:
					'The link cites the heading "{{heading}}" in `{{file}}`, so lead it there, `#{{id}}`.',
				oneCitation:
					'The link cites {{count}} things but leads to one place, so it can only agree with one. Link each on its own, as in `[roadmap §3](roadmap.md#3-guiding-principles) and [ADR 0009](adr/0009-json-schema-2020-12.md)`.',
				customId:
					"The heading gives itself the id `{{id}}` with `{#…}`, which GitHub doesn't honour: it shows `{#{{id}}}` as text and gives the heading the id `{{github}}`. Remove `{#{{id}}}`, and link to the heading by the id its words give, `{{own}}`.",
				wordlessCustomId:
					"The heading gives itself the id `{{id}}` with `{#…}`, which GitHub doesn't honour: it shows `{#{{id}}}` as text and gives the heading the id `{{github}}`. Give the heading words in place of `{#{{id}}}`, and link to it by the id they give.",
			},
		},
		create: (context) => {
			const { sourceCode } = context;
			const adrDirectory = path.join(root, 'docs', 'adr');
			// Where each link definition leads, by its label.
			const definitions = new Map<string, Target | undefined>();
			const references: LinkReference[] = [];
			// The headings of the file being linted, once a link needs them.
			let ownHeadings: readonly PageHeading[] | undefined;

			const display = (file: string): string => toPosix(path.relative(root, file));

			/**
			Reads a file's headings. The file being linted is read as it is, which in an editor may
			not be saved yet.
			@param file - An absolute path.
			@returns Its headings, or nothing when there's no such file.
			@throws An {@link AssertionError} when the Markdown parser fails on another file, which it
			does on no text.
			*/
			const headingsAt = (file: string): readonly PageHeading[] | undefined => {
				if (!isSamePath(file, context.filename)) {
					return headingsOf(file);
				}
				ownHeadings ??= headingsIn(sourceCode.ast);
				return ownHeadings;
			};

			/**
			Says whether a file is outside the repository.
			@param file - An absolute path.
			@returns Whether it is.
			*/
			const isOutside = (file: string): boolean => {
				const relative = path.relative(root, file);
				// On Windows, a file on another drive has no relative path, so it comes back absolute.
				return (
					relative === '..' ||
					relative.startsWith(`..${path.sep}`) ||
					path.isAbsolute(relative)
				);
			};

			/**
			Works out where a link leads, from the file being linted.
			@param url - Its URL.
			@returns Where it leads, or nothing when it's external or empty.
			*/
			const targetOf = (url: string): Target | undefined =>
				linkTarget(root, context.filename, url);

			/**
			Checks that a link, image or definition leads somewhere that exists. A link to a heading
			in the file being linted, as `#id`, is checked against the file as it is, as
			{@link headingsAt} reads it.
			@param node - The link, image or definition.
			@returns Where it leads, or nothing when it's external or empty.
			@throws An {@link AssertionError} when the Markdown parser fails on the file it leads to,
			as {@link headingsAt} does.
			*/
			const check = (node: Definition | Image | Link): Target | undefined => {
				const target = targetOf(node.url);
				if (target === undefined) {
					return target;
				}
				const { file, fragment } = target;
				if (file === undefined || isOutside(file)) {
					context.report({ node, messageId: 'outside', data: { url: node.url } });
				} else if (!isSamePath(file, context.filename) && !existsSync(file)) {
					context.report({ node, messageId: 'missingFile', data: { url: node.url } });
				} else if (fragment !== undefined && file.endsWith('.md')) {
					const headings = headingsAt(file);
					if (headings !== undefined && !hasFragment(headings, fragment)) {
						context.report({
							node,
							messageId: 'missingHeading',
							data: { file: display(file), fragment },
						});
					}
				}
				return target;
			};

			/**
			Checks that a link that cites an ADR leads to it.
			@param node - The link.
			@param target - Where it leads.
			@param citation - The ADR it cites.
			*/
			const agreeWithAdr = (
				node: Link | LinkReference,
				target: Target | undefined,
				citation: AdrCitation,
			): void => {
				const file = target?.file;
				if (
					file === undefined ||
					!isSamePath(path.dirname(file), adrDirectory) ||
					!path.basename(file).startsWith(`${citation.number}-`)
				) {
					context.report({ node, messageId: 'adr', data: { number: citation.number } });
				}
			};

			/**
			Checks that a link that cites a numbered section leads to its heading.
			@param node - The link.
			@param target - Where it leads.
			@param citation - The section it cites.
			@throws An {@link AssertionError} when the Markdown parser fails on the doc it names, as
			{@link headingsAt} does.
			*/
			const agreeWithSection = (
				node: Link | LinkReference,
				target: Target | undefined,
				citation: SectionCitation,
			): void => {
				const file =
					citation.file === undefined ? context.filename : path.join(root, citation.file);
				const heading = sectionHeading(headingsAt(file) ?? [], citation.number);
				if (heading === undefined) {
					context.report({
						node,
						messageId: 'missingSection',
						data: { file: display(file), number: citation.number },
					});
				} else if (!isAt(target, file) || target?.fragment !== heading.id) {
					context.report({
						node,
						messageId: 'section',
						data: { number: citation.number, file: display(file), id: heading.id },
					});
				}
			};

			/**
			Checks that a link that cites a section by its heading leads to that heading. A missing
			file or heading is left to the citations rule, which reports it wherever it's cited.
			@param node - The link.
			@param target - Where it leads.
			@param citation - The heading it cites.
			@throws An {@link AssertionError} when the Markdown parser fails on the doc it names, as
			{@link headingsAt} does.
			*/
			const agreeWithHeading = (
				node: Link | LinkReference,
				target: Target | undefined,
				citation: HeadingCitation,
			): void => {
				const file = path.join(root, citation.file);
				// A repeated heading's text names each of them.
				const headings = headingsNamed(headingsAt(file) ?? [], citation.heading);
				const [heading] = headings;
				if (
					heading !== undefined &&
					(!isAt(target, file) || headings.every(({ id }) => id !== target?.fragment))
				) {
					context.report({
						node,
						messageId: 'heading',
						data: { heading: citation.heading, file: citation.file, id: heading.id },
					});
				}
			};

			/**
			Checks that a link whose text cites something, an ADR or a section by its number or its
			heading, leads to it, and cites nothing else.
			@param node - The link.
			@param target - Where it leads.
			@throws An {@link AssertionError} when the Markdown parser fails on the doc it cites, as
			{@link headingsAt} does.
			*/
			const agree = (node: Link | LinkReference, target: Target | undefined): void => {
				const { text, quotes } = proseOf(node);
				// A citation wholly in a code span quotes the form rather than citing. A section with no
				// doc's name, in a link that leads outside the repository, as in `[RFC 9110 §15](…)`, is
				// that page's.
				const citations = outsideQuotes(citationsIn(text), quotes).filter((citation) => {
					return (
						target !== undefined ||
						citation.kind !== 'section' ||
						citation.file !== undefined
					);
				});
				const [citation] = citations;
				if (citations.length > 1) {
					context.report({
						node,
						messageId: 'oneCitation',
						data: { count: String(citations.length) },
					});
					return;
				}
				switch (citation?.kind) {
					case 'adr': {
						agreeWithAdr(node, target, citation);
						break;
					}
					case 'section': {
						agreeWithSection(node, target, citation);
						break;
					}
					case 'heading': {
						agreeWithHeading(node, target, citation);
						break;
					}
				}
			};

			/**
			Reports each heading that tries to give itself an id with `{#…}`, naming the id GitHub
			gives it, and the id its words give without it, once no heading in the file tries. A
			heading with no words but the `{#…}` is told to have some.
			*/
			const checkCustomIds = (): void => {
				const own = idsWithoutCustomIds(sourceCode.ast);
				for (const [heading, { id }] of headingsByNode(sourceCode.ast)) {
					const customId = customHeadingId(heading);
					if (customId !== undefined) {
						context.report({
							node: heading,
							messageId:
								headingWords(heading) === '' ? 'wordlessCustomId' : 'customId',
							data: { id: customId, github: id, own: String(own.get(heading)) },
						});
					}
				}
			};

			return {
				link(node) {
					agree(node, check(node));
				},
				image(node) {
					check(node);
				},
				definition(node) {
					definitions.set(node.identifier, check(node));
				},
				linkReference(node) {
					references.push(node);
				},
				'root:exit'() {
					// A reference is only parsed as one when its definition exists, which may come
					// after it.
					for (const reference of references) {
						agree(reference, definitions.get(reference.identifier));
					}
					checkCustomIds();
				},
			};
		},
	};
}
