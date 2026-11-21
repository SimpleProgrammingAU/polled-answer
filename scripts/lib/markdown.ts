// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';

import { MarkdownLanguage } from '@eslint/markdown';
import GithubSlugger from 'github-slugger';
import type { Heading, Nodes, Root } from 'mdast';

// Parses Markdown as eslint.config.js does, so a heading here is a heading there.
const markdown = new MarkdownLanguage({ mode: 'gfm' });
const languageOptions = { frontmatter: 'yaml' } as const;

/**
Parses Markdown as lint does: GitHub-flavoured, with YAML front matter. Unlike lint's language (eslint/markdown-plugin.ts), it doesn't fail on a link the parser doesn't place, so a file that lint rejects for one still gives its headings.
@param source - The text to parse, such as a page's.
@param file - The text's path, which the parser's messages name.
@returns Its syntax tree.
@throws An {@link AssertionError} when the parser fails.
@example
```ts
const { length } = parseMarkdown('# Title\n\nText.', 'page.md').children; // 2
```
*/
export function parseMarkdown(source: string, file: string): Root {
	const result = markdown.parse(
		{ path: file, physicalPath: file, body: source, bom: false },
		{ languageOptions },
	);
	assert.ok(result.ok, `The Markdown parser failed on ${file}.`);
	return result.ast;
}

/**
A heading's text as written, Markdown and all, rather than as it renders, so a check that compares it with a name or a version tells plain text from a code span or a link.
@param heading - The heading, from {@link parseMarkdown}'s tree of `source`.
@param source - The Markdown it's in.
@returns Its text, or `''` when it has none.
@throws An {@link AssertionError} when the parser didn't place the heading's first or last part, as with a URL that GFM makes a link of (eslint/markdown#619), rather than give the wrong text. Lint rejects such a heading too.
@example
```ts
import type { Heading } from 'mdast';
const source = '## [0.1.0](https://example.com)';
const [heading] = parseMarkdown(source, 'CHANGELOG.md').children;
writtenText(heading as Heading, source); // '[0.1.0](https://example.com)'
```
*/
export function writtenText(heading: Heading, source: string): string {
	if (heading.children.length === 0) {
		return '';
	}
	const start = heading.children.at(0)?.position?.start.offset;
	const end = heading.children.at(-1)?.position?.end.offset;
	assert.ok(start !== undefined, "The parser didn't place the start of a heading's text.");
	assert.ok(end !== undefined, "The parser didn't place the end of a heading's text.");
	return source.slice(start, end);
}

// A heading's own id, written after its text, as in `## Title {#id}`.
const customId = /\{#(?<id>[^\s\}]+)\}\s*$/v;

/**
The id a heading gives itself, written after its text as in `## Title {#id}`, which markdown/no-missing-link-fragments honours. GitHub's renderer doesn't: it shows the `{#id}` and makes it part of the heading's own id, so the docs don't use it.
@param text - The heading's text, as it renders.
@returns The id it gives, or nothing when it gives none.
@example
```ts
customHeadingId('Condorcet winner criterion {#condorcet-winner}'); // 'condorcet-winner'
```
*/
export function customHeadingId(text: string): string | undefined {
	return customId.exec(text)?.groups?.id;
}

/**
Reads a node's text as it renders, as markdown/no-missing-link-fragments reads a heading's: every
value under it except raw HTML's.
@param node - A node in a Markdown tree.
@returns What a reader sees of it, without its formatting.
@example
```ts
textOf({ type: 'link', url: 'docs/adr/0009-json-schema-2020-12.md', children: [{ type: 'text', value: 'ADR 0009' }] }); // 'ADR 0009'
```
*/
export function textOf(node: Nodes): string {
	if (node.type === 'html') {
		return '';
	}
	if ('children' in node) {
		return node.children.map((child) => textOf(child)).join('');
	}
	return 'value' in node ? node.value : '';
}

/** A heading in a Markdown file, with the id a link's fragment names it by. */
export interface PageHeading {
	/** Its level, from 1 for `#` to 6. */
	readonly depth: number;
	/** Its text as it renders, without Markdown's formatting. */
	readonly text: string;
	/** The id GitHub gives it, which a link's fragment names. */
	readonly id: string;
}

/**
Lists a Markdown tree's headings, with the ids GitHub gives them: a repeated heading's id gains `-1`,
`-2` and so on. A heading may name its own id, as in `## Title {#id}`, which
markdown/no-missing-link-fragments honours too, though GitHub doesn't ({@link customHeadingId}).
@param tree - The parsed file.
@returns The headings, in order.
@example
```ts
import type { RootContent } from 'mdast';
const notes: RootContent = { type: 'heading', depth: 2, children: [{ type: 'text', value: 'Notes' }] };
headingsIn({ type: 'root', children: [notes, notes] }); // [{ depth: 2, text: 'Notes', id: 'notes' }, { depth: 2, text: 'Notes', id: 'notes-1' }]
```
*/
export function headingsIn(tree: Root): PageHeading[] {
	const slugger = new GithubSlugger();
	const headings: PageHeading[] = [];
	const visit = (node: Nodes): void => {
		if (node.type === 'heading') {
			const text = textOf(node);
			headings.push({
				depth: node.depth,
				text,
				id: slugger.slug(customHeadingId(text) ?? text),
			});
		} else if ('children' in node) {
			for (const child of node.children) {
				visit(child);
			}
		}
	};
	visit(tree);
	return headings;
}
