// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

import { MarkdownLanguage } from '@eslint/markdown';
import GithubSlugger from 'github-slugger';
import type { Heading, Nodes, Root, RootContent } from 'mdast';

import { withoutByteOrderMark } from './workspace.ts';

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
@param source - The Markdown it's in, without a byte-order mark, as `readText` (scripts/lib/workspace.ts) reads a file.
@returns Its text, or `''` when it has none.
@throws An {@link AssertionError} when the parser didn't place the heading's first or last part, as with a URL that GFM makes a link of (eslint/markdown#619), rather than give the wrong text. Lint rejects such a heading too. Also when `source` starts with a byte-order mark, which the parser leaves out of its offsets, so the text would start a character early.
@example
```ts
import type { Heading } from 'mdast';
const source = '## [0.1.0](https://example.com)';
const [heading] = parseMarkdown(source, 'CHANGELOG.md').children;
writtenText(heading as Heading, source); // '[0.1.0](https://example.com)'
```
*/
export function writtenText(heading: Heading, source: string): string {
	assert.ok(
		withoutByteOrderMark(source) === source,
		'The Markdown starts with a byte-order mark, which the parser leaves out of its offsets. Read the file with readText, or pass the text through withoutByteOrderMark (scripts/lib/workspace.ts).',
	);
	if (heading.children.length === 0) {
		return '';
	}
	const start = heading.children.at(0)?.position?.start.offset;
	const end = heading.children.at(-1)?.position?.end.offset;
	assert.ok(start !== undefined, "The parser didn't place the start of a heading's text.");
	assert.ok(end !== undefined, "The parser didn't place the end of a heading's text.");
	return source.slice(start, end);
}

// An id a heading tries to give itself, written after its text, as in `## Title {#id}`.
const customId = /\{#(?<id>[^\s\}]+)\}\s*$/v;

/**
The id a heading tries to give itself, written after its text as in `## Title {#id}`, which some Markdown tools honour. GitHub's doesn't: it shows the `{#id}` as text and makes it part of the heading's id, so {@link headingsIn} doesn't honour it either, and lint rejects such a heading. A `{#id}` in a code span quotes the form, and isn't one. A brace escaped with a backslash, as in `\{#id}`, doesn't quote it, since the parser drops the backslash: only a code span does.
@param heading - A heading from a parsed page.
@returns The id it tries to give itself, or nothing when it tries none.
@example
```ts
import type { Heading } from 'mdast';
const [heading] = parseMarkdown('## Condorcet winner criterion {#condorcet-winner}', 'criteria.md').children;
customHeadingId(heading as Heading); // 'condorcet-winner'
```
*/
export function customHeadingId(heading: Heading): string | undefined {
	const last = heading.children.at(-1);
	return last?.type === 'text' ? customId.exec(last.value)?.groups?.id : undefined;
}

/**
Reads a node's text as it renders, as a heading's id is worked out from its text: every value under
it except raw HTML's.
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
A heading's text as it renders, without the `{#id}` it tries to give itself, if any ({@link customHeadingId}).
@param heading - A heading from a parsed page.
@returns Its words, or `''` when it has none but the `{#id}`.
@example
```ts
import type { Heading } from 'mdast';
const [heading] = parseMarkdown('## Notes {#mine}', 'page.md').children;
headingWords(heading as Heading); // 'Notes'
```
*/
export function headingWords(heading: Heading): string {
	const text = textOf(heading);
	return customHeadingId(heading) === undefined ? text : text.replace(customId, '').trimEnd();
}

/**
Pairs each of a Markdown tree's headings with the id GitHub gives it: a repeated heading's id gains `-1`, `-2` and so on. A heading that tries to give itself an id, as in `## Title {#id}`, gets the id its text gives, `{#id}` and all, as on GitHub ({@link customHeadingId}), unless its id is to be worked out from another reading of it.
@param tree - The parsed file.
@param idText - What a heading's id is worked out from: its text as it renders, unless told otherwise.
@returns Each heading node, in order, with its level, text and id.
*/
function pairedHeadings(
	tree: Root,
	idText: (heading: Heading) => string = textOf,
): [Heading, PageHeading][] {
	const slugger = new GithubSlugger();
	const headings: [Heading, PageHeading][] = [];
	const visit = (node: Nodes): void => {
		if (node.type === 'heading') {
			const id = slugger.slug(idText(node));
			headings.push([node, { depth: node.depth, text: textOf(node), id }]);
		} else if ('children' in node) {
			for (const child of node.children) {
				visit(child);
			}
		}
	};
	visit(tree);
	return headings;
}

/**
Lists a Markdown tree's headings, with the ids GitHub gives them: a repeated heading's id gains `-1`,
`-2` and so on. A heading that tries to give itself an id, as in `## Title {#id}`, gets the id its
text gives, `{#id}` and all, as on GitHub ({@link customHeadingId}).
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
	return pairedHeadings(tree).map(([, heading]) => heading);
}

/**
Maps each of a Markdown tree's headings to the id GitHub gives it, as {@link headingsIn} lists them, so a check that walks the tree's nodes can find a heading's id.
@param tree - The parsed file.
@returns Each heading node, with its level, text and id.
@example
```ts
const tree = parseMarkdown('## Notes\n\n## Notes', 'page.md');
const ids = headingsByNode(tree).values().map(({ id }) => id).toArray(); // ['notes', 'notes-1']
```
*/
export function headingsByNode(tree: Root): Map<Heading, PageHeading> {
	return new Map(pairedHeadings(tree));
}

/**
Maps each of a Markdown tree's headings to the id GitHub would give it once no heading tries to give itself an id with `{#…}` ({@link customHeadingId}): the id of its words, with repeats counted as {@link headingsIn} counts them. It's the id to link to once the `{#…}` is removed.
@param tree - The parsed file.
@returns Each heading node, with that id.
@example
```ts
const tree = parseMarkdown('## Notes\n\n## Notes {#mine}', 'page.md');
const ids = idsWithoutCustomIds(tree).values().toArray(); // ['notes', 'notes-1']
```
*/
export function idsWithoutCustomIds(tree: Root): Map<Heading, string> {
	return new Map(pairedHeadings(tree, headingWords).map(([heading, { id }]) => [heading, id]));
}

/** A section of a page: a `##` heading, or a deeper one, and what follows it up to the next heading. */
export interface Section {
	/** Its heading. */
	readonly heading: Heading;
	/** The blocks after its heading, up to the next heading of any level, so none of its subsections'. */
	readonly blocks: readonly RootContent[];
	/** Whether it's explanatory: its first block is the paragraph `_This section is explanatory._`, or it's inside an explanatory section. */
	readonly isExplanatory: boolean;
}

// A section as it's being read, with the section it's inside, if any.
interface OpenSection {
	readonly heading: Heading;
	readonly blocks: RootContent[];
	readonly parent: OpenSection | undefined;
}

/**
Whether a block is the paragraph that marks a section explanatory: `_This section is explanatory._`, in emphasis and nothing else (docs/methods/README.md, "What never changes").
@param block - A section's first block, if it has one.
@returns Whether it's the marker.
*/
function isExplanatoryMarker(block: RootContent | undefined): boolean {
	if (block?.type !== 'paragraph' || block.children.length !== 1) {
		return false;
	}
	const [only] = block.children;
	return only?.type === 'emphasis' && textOf(only) === 'This section is explanatory.';
}

/**
Whether a section, or one it's inside, is explanatory.
@param section - The section, or nothing.
@returns Whether it's explanatory, which nothing isn't.
*/
function isExplanatory(section: OpenSection | undefined): boolean {
	return (
		section !== undefined &&
		(isExplanatoryMarker(section.blocks[0]) || isExplanatory(section.parent))
	);
}

/**
Splits a page into its sections, as a versioned page in docs/methods/ is read (docs/methods/README.md, "What never changes"): each `##` heading or deeper one at the top level of the page starts a section, which holds the blocks up to the next heading. A section is explanatory when its first block is `_This section is explanatory._`, and so is every section inside it. What comes before the first `##`, and after a `#` heading, is in no section.
@param tree - The parsed page.
@returns Its sections, in order.
@example
```ts
const tree = parseMarkdown('# Title\n\n## About\n\n_This section is explanatory._\n\n### Detail\n\n## Rules', 'page.md');
const marked = sectionsIn(tree).map((section) => section.isExplanatory); // [true, true, false]
```
*/
export function sectionsIn(tree: Root): Section[] {
	const sections: OpenSection[] = [];
	let enclosing: OpenSection[] = [];
	for (const node of tree.children) {
		if (node.type !== 'heading') {
			enclosing.at(-1)?.blocks.push(node);
			continue;
		}
		enclosing = enclosing.filter(({ heading }) => heading.depth < node.depth);
		if (node.depth === 1) {
			continue;
		}
		const section = { heading: node, blocks: [], parent: enclosing.at(-1) };
		sections.push(section);
		enclosing.push(section);
	}
	return sections.map((section) => {
		return {
			heading: section.heading,
			blocks: section.blocks,
			isExplanatory: isExplanatory(section),
		};
	});
}

// The fields a comparison leaves out: where a node is in its file, where a link or an image leads, and its title, and what a plugin attached.
const unread = new Set(['position', 'url', 'title', 'data', 'children']);

// An HTML comment, which no reader sees, up to the first `-->`.
const htmlComment = /<!--.*?-->/gsv;

/**
Whether a node is something a reader sees, rather than HTML comments or a link definition. One HTML node can hold several comments, with words between them. A definition shows nothing where it stands, and a link that uses one reads as plain text without it, so leaving definitions out hides no change.
@param node - A node in a Markdown tree.
@returns Whether it's anything but those.
*/
function isSeen(node: Nodes): boolean {
	return node.type === 'html'
		? node.value.replaceAll(htmlComment, '').trim() !== ''
		: node.type !== 'definition';
}

/**
Joins text nodes that stand next to each other, as they do once an HTML comment between them is left out.
@param nodes - Nodes, in order.
@returns The same nodes, with each run of text nodes joined into one.
*/
function joinedText(nodes: readonly Nodes[]): Nodes[] {
	const joined: Nodes[] = [];
	for (const node of nodes) {
		const previous = joined.at(-1);
		if (node.type === 'text' && previous?.type === 'text') {
			joined[joined.length - 1] = { ...previous, value: previous.value + node.value };
		} else {
			joined.push(node);
		}
	}
	return joined;
}

/**
The nodes within a node that a reader sees, as `isSeen` tells them, without the space before an HTML comment that ends a line.
@param nodes - Every node within it, in order.
@returns Those a reader sees, with each run of text nodes joined into one.
*/
function seenNodes(nodes: readonly Nodes[]): Nodes[] {
	const seen = joinedText(nodes.filter((node) => isSeen(node)));
	const last = seen.at(-1);
	const isCommentLast = nodes.slice(-1).some((node) => !isSeen(node));
	if (isCommentLast && last?.type === 'text') {
		const value = last.value.trimEnd();
		seen.splice(-1, 1, ...(value === '' ? [] : [{ ...last, value }]));
	}
	return seen;
}

/**
A node as data to compare with another, without what {@link comparableSection} ignores.
@param node - A node in a Markdown tree.
@returns Its fields, with its children's in place of its children.
*/
function comparable(node: Nodes): unknown {
	const fields = Object.entries(node).filter(([key]) => !unread.has(key));
	const own: Record<string, unknown> = Object.fromEntries(fields);
	if (node.type === 'text') {
		own.value = node.value.replaceAll(/\s+/gv, ' ');
	}
	return 'children' in node
		? { ...own, children: seenNodes(node.children).map((child) => comparable(child)) }
		: own;
}

/**
Blocks as data to compare with others, without what {@link comparableSection} ignores.
@param blocks - Blocks from a parsed page, such as a heading and the paragraphs after it.
@returns Them as plain data, which `isDeepStrictEqual` can compare.
*/
function comparableBlocks(blocks: readonly RootContent[]): unknown[] {
	return blocks.filter((block) => isSeen(block)).map((block) => comparable(block));
}

/**
Whether two runs of blocks read the same, compared as {@link comparableSection} compares a section's: without HTML comments, link definitions, where each node is or where its links lead, and with each run of white space in their text as one space.
@param blocks - Blocks from a parsed page, such as a heading and the paragraphs after it.
@param others - The blocks to compare them with.
@returns Whether a reader would see the same in both.
@example
```ts
const read = (page: string) => parseMarkdown(page, 'page.md').children;
isSameToReaders(read('[The ballots](a.toi), 4,997 bytes.'), read('[The ballots](b.toi),\n4,997 bytes.')); // true
```
*/
export function isSameToReaders(
	blocks: readonly RootContent[],
	others: readonly RootContent[],
): boolean {
	return isDeepStrictEqual(comparableBlocks(blocks), comparableBlocks(others));
}

/**
A section as data to compare with another, so that two sections that read the same compare the same: its heading and its own blocks, as parsed, without where each node is in its file, without where its links lead, and without HTML comments and link definitions, which no reader sees. Each run of white space in its text is one space, so wrapping a line differently changes nothing, and neither does writing emphasis with `*` rather than `_`. A change of words, or of a code span, a code block or a table's cell, is a change.
@param section - A section that `sectionsIn` gives.
@returns Its heading and blocks as plain data, which `isDeepStrictEqual` can compare.
@example
```ts
import { isDeepStrictEqual } from 'node:util';
const read = (page: string) => sectionsIn(parseMarkdown(page, 'page.md')).map((section) => comparableSection(section));
isDeepStrictEqual(read('## Counting\n\nAs [the README](README.md) says.'), read('## Counting\n\nAs [the README](../README.md)\nsays.')); // true
```
*/
export function comparableSection(section: Section): unknown {
	return {
		heading: comparable(section.heading),
		blocks: comparableBlocks(section.blocks),
	};
}

/**
Lists a node in a Markdown tree and every node within it.
@param node - Where to start, such as a page's tree.
@returns It, then the nodes within it, in the order they're written.
@example
```ts
const types = nodesIn(parseMarkdown('Some _text_.', 'page.md')).map(({ type }) => type); // ['root', 'paragraph', 'text', 'emphasis', 'text', 'text']
```
*/
export function nodesIn(node: Nodes): Nodes[] {
	return 'children' in node
		? [node, ...node.children.flatMap((child) => nodesIn(child))]
		: [node];
}

/**
Lists every link and link definition in a Markdown tree.
@param node - The tree, or a node in it.
@returns Each link's target, as written.
@example
```ts
const targets = linkTargets(parseMarkdown('See [the seed](ties.md#the-seed) and [it][seed].\n\n[seed]: 1.md', 'page.md')); // ['ties.md#the-seed', '1.md']
```
*/
export function linkTargets(node: Nodes): string[] {
	return nodesIn(node).flatMap((each) =>
		each.type === 'link' || each.type === 'definition' ? [each.url] : [],
	);
}

/**
Lists where the links in part of a page lead, as a reader follows them: a link to its own target, and a reference link to its definition's, wherever on the page that is. A definition leads nowhere by itself, and nor does a reference link that the page doesn't define.
@param node - The part of the page.
@param definitions - The targets of the page's link definitions, by their identifiers.
@returns Each target, as written.
@example
```ts
const page = parseMarkdown('See [it][seed].\n\n[seed]: 1.md', 'page.md');
const targets = followedLinkTargets(page, new Map([['seed', 'ties.md#the-seed']])); // ['ties.md#the-seed']
```
*/
export function followedLinkTargets(
	node: Nodes,
	definitions: ReadonlyMap<string, string>,
): string[] {
	return nodesIn(node).flatMap((each) => {
		if (each.type === 'link') {
			return [each.url];
		}
		const url = each.type === 'linkReference' ? definitions.get(each.identifier) : undefined;
		return url === undefined ? [] : [url];
	});
}
