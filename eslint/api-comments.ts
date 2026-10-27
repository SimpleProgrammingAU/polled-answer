// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the local doc comment rules share: finding a declaration's doc comment, and its block tags.

import type { Rule, SourceCode } from 'eslint';

type Comment = ReturnType<SourceCode['getAllComments']>[number];

/** A doc comment, which ESLint always gives a location. */
export type DocumentationComment = Comment & { readonly loc: NonNullable<Comment['loc']> };

/** A block tag in a doc comment, such as `@since 1.2.0`, with the text up to the next tag. */
export interface Tag {
	/** The tag's name, without the `@`. */
	readonly name: string;
	/** The text after it, up to the next tag, trimmed. */
	readonly text: string;
	/** The line it starts on. */
	readonly line: number;
}

/**
Whether a comment is a doc comment.
@param comment - Any comment.
@returns Whether it's a block comment that starts `/**`.
@example
```ts
const comments = sourceCode.getAllComments().filter((comment) => isDocumentationComment(comment));
```
*/
export function isDocumentationComment(comment: Comment): comment is DocumentationComment {
	return (
		comment.type === 'Block' &&
		comment.value.startsWith('*') &&
		comment.loc !== undefined &&
		comment.loc !== null
	);
}

/**
Finds the doc comment directly above a node, as jsdoc and TypeDoc do: past any other comments
between them, such as an `eslint-disable-next-line`.
@param sourceCode - The module's source.
@param node - A statement or member.
@returns The doc comment, or nothing when there's none above it.
@example
```ts
documentationCommentOf(context.sourceCode, node);
```
*/
export function documentationCommentOf(
	sourceCode: SourceCode,
	node: Rule.Node,
): DocumentationComment | undefined {
	return sourceCode.getCommentsBefore(node).findLast(isDocumentationComment);
}

/**
Reads a doc comment's block tags. A tag starts a line, after any `*` prefix, and runs to the next
tag. Lines inside a code fence never start one.
@param comment - The doc comment.
@returns Its tags, in order.
@example
```ts
const isEnumeration = tagsOf(comment).some((tag) => tag.name === 'enum');
```
*/
export function tagsOf(comment: DocumentationComment): Tag[] {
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
