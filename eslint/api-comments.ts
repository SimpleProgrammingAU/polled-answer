// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the local doc comment rules share: finding a module's exported declarations, their doc comments, and those comments' block tags.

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

/** A declaration the module exports. */
export interface ExportedDeclaration {
	/** What its doc comment sits above: the `export`, or the declaration itself. */
	readonly statement: Rule.Node;
	/** The declaration, or, for one named in an `export { … }` list, its declarator. */
	readonly declaration: { readonly type: string };
}

/**
Whether a comment is a doc comment.
@param comment - Any comment, or nothing.
@returns Whether it's a block comment that starts `/**`.
@example
```ts
isDocumentationComment(sourceCode.getAllComments()[0]);
```
*/
export function isDocumentationComment(
	comment: Comment | undefined,
): comment is DocumentationComment {
	return (
		comment?.type === 'Block' &&
		comment.value.startsWith('*') &&
		comment.loc !== undefined &&
		comment.loc !== null
	);
}

/**
Finds the doc comment directly above a node.
@param sourceCode - The module's source.
@param node - A statement or member.
@returns The doc comment, or nothing when the comment above isn't one.
@example
```ts
documentationCommentOf(context.sourceCode, node);
```
*/
export function documentationCommentOf(
	sourceCode: SourceCode,
	node: Rule.Node,
): DocumentationComment | undefined {
	const comment = sourceCode.getCommentsBefore(node).at(-1);
	return isDocumentationComment(comment) ? comment : undefined;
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

/**
Finds what an `export … ;` statement exports from this module: its declaration, or each declaration
an `export { … }` list names. A re-export from another module is documented there, so it exports
nothing here.
@param sourceCode - The module's source.
@param node - The `export` statement.
@returns What it exports, each with the statement its doc comment sits above.
@example
```ts
exportedDeclarations(context.sourceCode, node);
```
*/
export function exportedDeclarations(
	sourceCode: SourceCode,
	node: Rule.Node & { readonly type: 'ExportNamedDeclaration' },
): ExportedDeclaration[] {
	if (node.declaration !== null && node.declaration !== undefined) {
		return [{ statement: node, declaration: node.declaration }];
	}
	if (node.source !== null && node.source !== undefined) {
		return [];
	}
	const scope = sourceCode.getScope(node);
	return node.specifiers.flatMap(({ local }) => {
		const definition = scope.set.get(sourceCode.getText(local))?.defs[0];
		if (definition === undefined) {
			return [];
		}
		const statement = definition.type === 'Variable' ? definition.parent : definition.node;
		return [{ statement: statement as Rule.Node, declaration: definition.node }];
	});
}
