// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A copy of @eslint/markdown whose GFM parse fails on Markdown holding a node the parser doesn't place, since five of its rules throw on such a node (eslint/markdown#619). Delete this module and its spec, and lint with the published plugin again, once a release fixes those rules: the spec's canary fails then.

import assert from 'node:assert/strict';

import published, { MarkdownLanguage } from '@eslint/markdown';
import type { Nodes, Root } from 'mdast';

/** What a parse gives: the tree, or the errors lint reports in its place. */
type ParseResult = ReturnType<MarkdownLanguage['parse']>;

/** Where a node is in the source. */
type Position = NonNullable<Nodes['position']>;

/** A node still to visit, and where its nearest placed ancestor is. */
interface Pending {
	/** The node. */
	readonly node: Nodes;
	/** Where the nearest ancestor the parser placed is. */
	readonly holder: Position;
}

const message =
	"The text that starts here holds a link GFM makes but `@eslint/markdown` can't place, which five of its rules throw on (eslint/markdown#619). Write the URL or email address as an autolink, such as `<https://…>`, as a link, or in a code span.";

/**
Finds where each node is that the parser placed but that holds a node it didn't place. A node it
didn't place may hold others it didn't place, as a link holds its text, so it's the nearest placed
ancestor of each that counts. The walk isn't recursive, since the parser itself handles trees some
thousands of nodes deep.
@param root - The tree.
@returns Where each is, in the order they're written.
*/
function holdersOfUnplaced(root: Root): Set<Position> {
	assert.ok(root.position, 'The parser places the root.');
	const holders = new Set<Position>();
	// Children are pushed last first, so the first is visited first.
	const pending: Pending[] = [{ node: root, holder: root.position }];
	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		const { node } = next;
		let { holder } = next;
		if (node.position === undefined) {
			holders.add(holder);
		} else {
			holder = node.position;
		}
		if ('children' in node) {
			for (const child of node.children.toReversed()) {
				pending.push({ node: child, holder });
			}
		}
	}
	return holders;
}

/**
GFM, as `@eslint/markdown` parses it, except that the parse fails on a node the parser doesn't
place. Each placed node that holds one gets an error at its start, so every such place in a file
is reported at once.
*/
class PlacedGfmLanguage extends MarkdownLanguage {
	override parse(...parameters: Parameters<MarkdownLanguage['parse']>): ParseResult {
		const result = super.parse(...parameters);
		if (!result.ok) {
			return result;
		}
		const holders = holdersOfUnplaced(result.ast);
		if (holders.size === 0) {
			return result;
		}
		const starts = [...holders].map(({ start }) => start);
		const errors = starts.map(({ line, column }) => ({ message, line, column }));
		return { ok: false, errors };
	}
}

/**
`@eslint/markdown`, with a GFM language whose parse fails, saying how to rewrite the text, on
Markdown holding a node the parser doesn't place. The language keeps its name, `markdown/gfm`. The
copy's `configs` still bring the published plugin, so a config that extends one gives it this copy
as its plugin.
*/
export const markdown: typeof published = {
	...published,
	languages: { ...published.languages, gfm: new PlacedGfmLanguage({ mode: 'gfm' }) },
};
