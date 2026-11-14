// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type { MarkdownRuleDefinition } from '@eslint/markdown';
import type { Definition, Image, Link, LinkReference } from 'mdast';

import { isSamePath, toPosix } from '../scripts/lib/workspace.ts';
import {
	citationsIn,
	hasFragment,
	headingsIn,
	headingsNamed,
	headingsOf,
	proseOf,
	sectionHeading,
	type AdrCitation,
	type Heading,
	type HeadingCitation,
	type SectionCitation,
} from './cross-references.ts';
import { outsideQuotes } from './prose.ts';

/** Where a relative link leads. */
interface Target {
	/**
	The file or directory, or nothing when its URL names none on this machine, as when it has a
	host, or on Windows no drive.
	*/
	readonly file: string | undefined;
	/** The fragment, decoded, or nothing when there's none. */
	readonly fragment: string | undefined;
}

// A URL with a scheme, such as `https:` or `mailto:`, or a protocol-relative one. Lint never
// fetches these, so it stays offline and gives the same result every time.
const external = /^(?:[a-z][a-z\d+\-.]*:|\/\/)/iv;

/**
Percent-decodes part of a URL, as markdown/no-missing-link-fragments does a fragment.
@param text - The part, such as a path or a fragment.
@returns It decoded, or as written when it holds a malformed escape.
*/
function decode(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/**
Works out the file a `file:` URL names, with this platform's separators, so `/C:/docs` is `C:\docs`
on Windows.
@param url - A link's URL, resolved.
@returns The file, decoded, or nothing when `fileURLToPath` can't give one: when an escape is
malformed or encodes a separator (a `/`, and on Windows a `\`), when the URL has a host, except on
Windows, or on Windows when it has no drive.
*/
function fileOf(url: URL): string | undefined {
	try {
		return fileURLToPath(url);
	} catch {
		return undefined;
	}
}

/**
Says whether a link leads to a file.
@param target - Where the link leads.
@param file - An absolute path, compared with `isSamePath`.
@returns Whether it does.
*/
function isAt(target: Target | undefined, file: string): boolean {
	return target?.file !== undefined && isSamePath(target.file, file);
}

/**
Requires each relative link, image and link definition in Markdown to lead to a file or directory
in the repository, and its fragment, on a link to a Markdown file, to name a heading there by the id
GitHub gives it. A link that starts with `/` starts from the repository's root. A link whose text
cites an ADR, or a section by its number or its heading, as in `see ADR 0009`, `roadmap §3` or
`docs/api-conventions.md, "Errors"`, must lead there, and cite nothing else, since it leads to one
place. A citation wholly in a code span quotes the form, and isn't read, and a section with no doc's
name, in an external link, is the linked page's. External links are never fetched.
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
					'Require relative links to lead to files and headings that exist, and a link that cites an ADR or a section to lead to it and cite nothing else',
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
			},
		},
		create: (context) => {
			const { sourceCode } = context;
			const adrDirectory = path.join(root, 'docs', 'adr');
			// Where each link definition leads, by its label.
			const definitions = new Map<string, Target | undefined>();
			const references: LinkReference[] = [];

			const display = (file: string): string => toPosix(path.relative(root, file));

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
			Resolves a relative link's URL against the file being linted, or the repository's root
			when it starts with `/`.
			@param url - The link's URL, as written.
			@returns The `file:` URL it names.
			*/
			const resolve = (url: string): URL => {
				return url.startsWith('/')
					? new URL(`.${url}`, pathToFileURL(`${root}/`))
					: new URL(url, pathToFileURL(context.filename));
			};

			/**
			Works out where a link leads.
			@param url - Its URL.
			@returns Where it leads, or nothing when it's external or empty.
			*/
			const targetOf = (url: string): Target | undefined => {
				if (url === '' || external.test(url)) {
					return undefined;
				}
				const resolved = resolve(url);
				return {
					// When the link's escapes can't be decoded, it keeps them as written, so it names a
					// file that doesn't exist. Only its own are kept, not those of the folder it's in, such
					// as the `%20` of a space.
					file: fileOf(resolved) ?? fileOf(resolve(url.replaceAll('%', '%25'))),
					fragment: resolved.hash === '' ? undefined : decode(resolved.hash.slice(1)),
				};
			};

			/**
			Checks that a link, image or definition leads somewhere that exists. A link to a heading
			in the same file is left to markdown/no-missing-link-fragments.
			@param node - The link, image or definition.
			@returns Where it leads, or nothing when it's external or empty.
			*/
			const check = (node: Definition | Image | Link): Target | undefined => {
				const target = targetOf(node.url);
				if (target === undefined || node.url.startsWith('#')) {
					return target;
				}
				const { file, fragment } = target;
				if (file === undefined || isOutside(file)) {
					context.report({ node, messageId: 'outside', data: { url: node.url } });
				} else if (!existsSync(file)) {
					context.report({ node, messageId: 'missingFile', data: { url: node.url } });
				} else if (fragment !== undefined && file.endsWith('.md')) {
					const headings = headingsOf(file);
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
			*/
			const agreeWithSection = (
				node: Link | LinkReference,
				target: Target | undefined,
				citation: SectionCitation,
			): void => {
				const file =
					citation.file === undefined ? context.filename : path.join(root, citation.file);
				const headings: readonly Heading[] =
					citation.file === undefined
						? headingsIn(sourceCode.ast)
						: (headingsOf(file) ?? []);
				const heading = sectionHeading(headings, citation.number);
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
			*/
			const agreeWithHeading = (
				node: Link | LinkReference,
				target: Target | undefined,
				citation: HeadingCitation,
			): void => {
				const file = path.join(root, citation.file);
				// The file being linted is read as it is, which in an editor may not be saved yet.
				const all: readonly Heading[] = isSamePath(file, context.filename)
					? headingsIn(sourceCode.ast)
					: (headingsOf(file) ?? []);
				// A repeated heading's text names each of them.
				const headings = headingsNamed(all, citation.heading);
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
				},
			};
		},
	};
}
