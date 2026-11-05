// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the link and citation rules share: the headings and ADRs they check against, and the forms
// a citation takes (CONTRIBUTING.md, "Links and citations"). Files are read each time a file is
// linted, so an editor sees a renamed heading at once.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { MarkdownLanguage } from '@eslint/markdown';
import GithubSlugger from 'github-slugger';
import type { Nodes, Root } from 'mdast';

import type { Match } from './prose.ts';

/** A heading in a Markdown file. */
export interface Heading {
	/** Its text as it renders, without Markdown's formatting. */
	readonly text: string;
	/** The id GitHub gives it, which a link's fragment names. */
	readonly id: string;
}

/** Where a citation sits in the text it was found in. */
interface Span {
	/** Where it starts. */
	readonly index: number;
	/** How long it is. */
	readonly length: number;
}

/** One ADR's number, cited alone as in `ADR 0009`, or in a list as in `ADRs 0009 and 0010`. */
export interface AdrCitation extends Span {
	/** What it cites. */
	readonly kind: 'adr';
	/** The number, as written. */
	readonly number: string;
}

/** A section cited by its heading, as in `docs/api-conventions.md, "Errors"`. */
export interface HeadingCitation extends Span {
	/** What it cites. */
	readonly kind: 'heading';
	/** The file, from the repository's root. */
	readonly file: string;
	/** The heading's text. */
	readonly heading: string;
}

/** A section cited by its number, as in `roadmap §3`, or `§3` alone for the doc it's in. */
export interface SectionCitation extends Span {
	/** What it cites. */
	readonly kind: 'section';
	/** The doc it names, from the repository's root, or nothing for the doc it's in. */
	readonly file: string | undefined;
	/** The section's number. */
	readonly number: string;
}

/** A citation of an ADR or of a doc's section. */
export type Citation = AdrCitation | HeadingCitation | SectionCitation;

/** A Markdown node's text as it renders, and where its code spans are in it. */
export interface Prose {
	/** The text, without its formatting. */
	readonly text: string;
	/** Where each code span's text is in it. */
	readonly quotes: readonly Match[];
}

// Parses Markdown as eslint.config.js does, so a heading here is a heading there.
const markdown = new MarkdownLanguage({ mode: 'gfm' });
const languageOptions = { frontmatter: 'yaml' } as const;

// A heading's own id, written after its text, as in `## Title {#id}`.
const customId = /\{#(?<id>[^\s\}]+)\}\s*$/v;

// An ADR's file, named for its number.
const adrFile = /^(?<number>\d{4})-.*\.md$/v;

// `ADR 0009`, and lists such as `ADRs 0003, 0006 and 0009`.
const adrCitations = /\bADRs?\s+\d+(?:(?:\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+)\d+)*/gv;

// `docs/api-conventions.md, "Errors"`, whose path may be quoted as code. In a string, the quotes
// may be escaped.
const headingCitations = /(?<file>[\w.\/\-]+\.md)`?, \\?"(?<heading>[^"\\\n]+)\\?"/gv;

// `roadmap §3`, `threat model §5`, and `§6` alone. The doc's name may be in any case, possessive,
// as in `the roadmap's §3`, and wrap a line.
const sectionCitations =
	/(?:\b(?<document>roadmap|threat\s+model)(?:['’]s)?\s+)?§(?<number>\d+)/giv;

// The docs whose sections are numbered, by the name a citation gives each.
const numberedFiles = new Map([
	['roadmap', 'docs/roadmap.md'],
	['threat model', 'docs/threat-model.md'],
]);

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

/**
Reads a node's text as {@link textOf} does, and where its code spans are in it, so a citation one
quotes can be told apart from one it's only part of.
@param node - A node in a Markdown tree.
@returns What a reader sees of it, and where each code span's text is in that.
@example
```ts
const prose = proseOf({ type: 'link', url: 'docs/adr/0009-json-schema-2020-12.md', children: [{ type: 'text', value: 'See ' }, { type: 'inlineCode', value: 'ADR 0009' }] }); // { text: 'See ADR 0009', quotes: [{ index: 4, length: 8 }] }
```
*/
export function proseOf(node: Nodes): Prose {
	let text = '';
	const quotes: Match[] = [];
	const visit = (each: Nodes): void => {
		if ('children' in each) {
			for (const child of each.children) {
				visit(child);
			}
			return;
		}
		if (each.type === 'inlineCode') {
			quotes.push({ index: text.length, length: each.value.length });
		}
		text += textOf(each);
	};
	visit(node);
	return { text, quotes };
}

/**
Lists a Markdown tree's headings, with the ids GitHub gives them: a repeated heading's id gains `-1`,
`-2` and so on. A heading may name its own id, as in `## Title {#id}`, which
markdown/no-missing-link-fragments honours too.
@param tree - The parsed file.
@returns The headings, in order.
@example
```ts
import type { RootContent } from 'mdast';
const notes: RootContent = { type: 'heading', depth: 2, children: [{ type: 'text', value: 'Notes' }] };
headingsIn({ type: 'root', children: [notes, notes] }); // [{ text: 'Notes', id: 'notes' }, { text: 'Notes', id: 'notes-1' }]
```
*/
export function headingsIn(tree: Root): Heading[] {
	const slugger = new GithubSlugger();
	const headings: Heading[] = [];
	const visit = (node: Nodes): void => {
		if (node.type === 'heading') {
			const text = textOf(node);
			headings.push({ text, id: slugger.slug(customId.exec(text)?.groups?.id ?? text) });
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
Reads a Markdown file's headings.
@param file - The file's path.
@returns Its headings, in order, or nothing when there's no such file.
@throws An {@link AssertionError} when the Markdown parser fails, which it does on no text.
@example
```ts
headingsOf('docs/roadmap.md'); // [{ text: 'Polled Answer: Development Roadmap', id: 'polled-answer-development-roadmap' }, …]
```
*/
export function headingsOf(file: string): Heading[] | undefined {
	if (statSync(file, { throwIfNoEntry: false })?.isFile() !== true) {
		return undefined;
	}
	const body = readFileSync(file, 'utf8');
	const result = markdown.parse(
		{ path: file, physicalPath: file, body, bom: false },
		{ languageOptions },
	);
	assert.ok(result.ok, `The Markdown parser failed on ${file}.`);
	return headingsIn(result.ast);
}

/**
Whether a fragment names one of a file's headings, as a link's does. `top` names the top of any page.
@param headings - The file's headings.
@param fragment - The fragment, without its `#`.
@returns Whether it names a heading.
@example
```ts
hasFragment(headingsOf('docs/roadmap.md') ?? [], '3-guiding-principles'); // true
```
*/
export function hasFragment(headings: readonly Heading[], fragment: string): boolean {
	return fragment === 'top' || headings.some((heading) => heading.id === fragment);
}

/**
Finds the headings a citation names by their text, as in `docs/roadmap.md, "3. Guiding principles"`.
A heading with code in it may be cited with its backticks or without them.
@param headings - The doc's headings.
@param heading - The heading's text, as the citation gives it.
@returns The headings with that text, in order: more than one when it's repeated.
@example
```ts
const named = headingsNamed(headingsOf('docs/roadmap.md') ?? [], '3. Guiding principles'); // [{ text: '3. Guiding principles', id: '3-guiding-principles' }]
```
*/
export function headingsNamed(headings: readonly Heading[], heading: string): Heading[] {
	const text = heading.replaceAll('`', '');
	return headings.filter((each) => each.text.replaceAll('`', '') === text);
}

/**
Finds a numbered section's heading, the one whose text starts with its number, as in
`## 3. Guiding principles`.
@param headings - The doc's headings.
@param number - The number a citation gives it, as in `3`.
@returns The heading, or nothing when no heading has that number.
@example
```ts
sectionHeading(headingsOf('docs/roadmap.md') ?? [], '3'); // { text: '3. Guiding principles', … }
```
*/
export function sectionHeading(headings: readonly Heading[], number: string): Heading | undefined {
	return headings.find((heading) => heading.text.startsWith(`${number}. `));
}

/**
Lists the ADRs in a repository.
@param root - The repository's root.
@returns Each ADR's number, as its file in `docs/adr` starts.
@example
```ts
adrNumbers('.').has('0009'); // true
```
*/
export function adrNumbers(root: string): ReadonlySet<string> {
	const files = readdirSync(path.join(root, 'docs', 'adr'));
	return new Set(files.flatMap((file) => adrFile.exec(file)?.groups?.number ?? []));
}

/**
Finds the citations in some text: of ADRs, of sections by their headings, and of numbered sections.
Each number in a list of ADRs is a citation of its own. A citation inside another, as an ADR is in
a heading's text, is part of it.
@param text - The text, such as a comment, a string or a paragraph.
@returns The citations, in no particular order.
@example
```ts
const citations = citationsIn('See ADRs 0009 and 0010.'); // [{ kind: 'adr', number: '0009', index: 9, length: 4 }, { kind: 'adr', number: '0010', index: 18, length: 4 }]
```
*/
export function citationsIn(text: string): Citation[] {
	const citations: Citation[] = [];
	for (const match of text.matchAll(adrCitations)) {
		const numbers = match[0].matchAll(/\d+/gv);
		for (const number of numbers) {
			citations.push({
				kind: 'adr',
				number: number[0],
				index: match.index + number.index,
				length: number[0].length,
			});
		}
	}
	for (const { groups, index, 0: whole } of text.matchAll(headingCitations)) {
		citations.push({
			kind: 'heading',
			file: String(groups?.file),
			heading: String(groups?.heading),
			index,
			length: whole.length,
		});
	}
	for (const { groups, index, 0: whole } of text.matchAll(sectionCitations)) {
		const document = groups?.document;
		citations.push({
			kind: 'section',
			file:
				document === undefined
					? undefined
					: numberedFiles.get(document.toLowerCase().replaceAll(/\s+/gv, ' ')),
			number: String(groups?.number),
			index,
			length: whole.length,
		});
	}
	return citations.filter((each) => {
		return citations.every((other) => {
			return (
				other === each ||
				other.index > each.index ||
				each.index + each.length > other.index + other.length
			);
		});
	});
}
