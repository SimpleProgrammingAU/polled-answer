// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A copy of @eslint/markdown whose GFM parse fails on Markdown holding a node the parser doesn't place, since five of its rules throw on such a node (eslint/markdown#619). Delete this module and its spec, and lint with the published plugin again, once a release fixes those rules: the spec's canary fails then.

import assert from 'node:assert/strict';

import published, { MarkdownLanguage } from '@eslint/markdown';
import type { Nodes, Root } from 'mdast';

/** What a parse gives: the tree, or the errors lint reports in its place. */
type ParseResult = ReturnType<MarkdownLanguage['parse']>;

/** A place in the source. */
type Point = NonNullable<Nodes['position']>['start'];

/** A node still to visit, and where its nearest placed ancestor starts. */
interface Pending {
	/** The node. */
	readonly node: Nodes;
	/** Where the nearest ancestor the parser placed starts. */
	readonly start: Point;
}

/** Where placed nodes that hold nodes the parser didn't place start, and the links among those. */
interface Holder {
	/** Where they start. */
	readonly start: Point;
	/** The text of each link the parser didn't place, as written. */
	readonly links: string[];
}

const list = new Intl.ListFormat('en-AU', { type: 'conjunction' });

/**
Says which links the parser didn't place in the text that starts at a holder, and how to rewrite
them.
@param holder - Where the text starts, and the links in it.
@returns What the parse error says.
*/
function messageFor({ links }: Holder): string {
	const quoted = list.format(links.map((link) => `\`${link}\``));
	const made = links.length === 1 ? 'a link' : 'links';
	return `GFM makes ${quoted} in the text that starts here into ${made} that \`@eslint/markdown\` can't place. Five of its rules throw on such a link (eslint/markdown#619). Write each URL or email address as an autolink, such as \`<https://…>\`, as a link, or in a code span.`;
}

/**
Finds where each node starts that the parser placed but that holds a node it didn't place. A node
it didn't place may hold others it didn't place, as a link holds its text, so it's the nearest
placed ancestor of each that counts. Two such ancestors may start at the same place, as a paragraph
and the emphasis at its start do, and count as one. The walk isn't recursive, since the parser
itself handles trees some thousands of nodes deep.
@param root - The tree.
@returns Where each starts, and the links in it, in the order they're written.
*/
function holdersOfUnplaced(root: Root): Holder[] {
	assert.ok(root.position, 'The parser places the root.');
	const holders = new Map<string, Holder>();
	// Children are pushed last first, so the first is visited first.
	const pending: Pending[] = [{ node: root, start: root.position.start }];
	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		const { node } = next;
		let { start } = next;
		if (node.position === undefined) {
			const place = `${String(start.line)}:${String(start.column)}`;
			const holder = holders.get(place) ?? { start, links: [] };
			holders.set(place, holder);
			if (node.type === 'link') {
				const [text] = node.children;
				assert.ok(text?.type === 'text', 'GFM makes a link of text as written.');
				holder.links.push(text.value);
			}
		} else {
			({ start } = node.position);
		}
		if ('children' in node) {
			for (const child of node.children.toReversed()) {
				pending.push({ node: child, start });
			}
		}
	}
	// A holder is found when the first node in it the parser didn't place is, so one inside another
	// can be found first.
	return holders
		.values()
		.toArray()
		.toSorted(
			(one, other) =>
				one.start.line - other.start.line || one.start.column - other.start.column,
		);
}

/**
GFM, as `@eslint/markdown` parses it, except that the parse fails on a node the parser doesn't
place. Each placed node that holds one gets an error at its start, naming the links in it, so every
such place in a file is reported at once.
*/
class PlacedGfmLanguage extends MarkdownLanguage {
	override parse(...parameters: Parameters<MarkdownLanguage['parse']>): ParseResult {
		const result = super.parse(...parameters);
		if (!result.ok) {
			return result;
		}
		const holders = holdersOfUnplaced(result.ast);
		if (holders.length === 0) {
			return result;
		}
		const errors = holders.map((holder) => {
			const { line, column } = holder.start;
			return { message: messageFor(holder), line, column };
		});
		return { ok: false, errors };
	}
}

// The plugins the copy's configs bring: the copy itself, read once it exists.
const plugins = {
	get markdown(): typeof published {
		return markdown;
	},
};

/**
Gives a config block the copy as its plugin, in place of the published plugin, if it brings one.
@typeParam Block - The block's type.
@param block - A config block of the published plugin's.
@returns The block, bringing the copy.
*/
function bringingCopy<Block extends { readonly plugins?: object }>(block: Block): Block {
	return block.plugins === undefined ? block : { ...block, plugins };
}

/**
`@eslint/markdown`, with a GFM language whose parse fails, saying how to rewrite the text, on
Markdown holding a node the parser doesn't place. The language keeps its name, `markdown/gfm`, and
the copy's configs bring the copy, so it stands in for the published plugin.
*/
export const markdown: typeof published = {
	...published,
	languages: { ...published.languages, gfm: new PlacedGfmLanguage({ mode: 'gfm' }) },
	configs: {
		...published.configs,
		recommended: published.configs.recommended.map((block) => bringingCopy(block)),
		processor: published.configs.processor.map((block) => bringingCopy(block)),
	},
};
