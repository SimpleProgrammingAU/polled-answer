// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the rules that read prose in code share: where it is, in comments and strings, and which of it is quoted in code spans.

import type { SourceCode } from 'eslint';

/** A stretch of prose in code: a comment, a run of `//` comments, a string or part of a template. */
export interface Stretch {
	/** Where it starts in the source. */
	readonly start: number;
	/** Its text, as long as it is in the source, with comment markers and template delimiters blanked. */
	readonly text: string;
	/** Whether it's an ESLint directive, such as `eslint-disable-next-line`, whose reason is prose. */
	readonly isDirective: boolean;
}

// A code span, as Markdown writes one: a run of backticks, closed by a run as long. Text wholly
// inside one is quoted, as in `ADR NNNN`, not written, just as Markdown's own code spans aren't
// text. A doc comment's fence is one too.
const codeSpans = /(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`)/gv;

// The markers around a comment's text: `//`, or `/*` and `*/`.
const commentMarkers = /^\/[\/*]|\*\/$/gv;

// The delimiters around a part of a template literal: a backtick, or the `}` that closes an
// expression, before it; and a backtick, or the `${` that opens an expression, after it.
const templateDelimiters = /^[`\}]|(?:`|\$\{)$/gv;

// A directive that turns rules off or on, which may give a reason after `--`.
const directive = /^\s*eslint-(?:disable|enable)/v;

// What separates two `//` comments on consecutive lines, with nothing else between them.
const lineBreak = /^[\t ]*\r?\n[\t ]*$/v;

/**
Blanks the delimiters in some text with spaces, so it stays as long as it is in the source and a
delimiter can't open a code span.
@param text - A comment or part of a template literal, as it is in the source.
@param delimiters - What to blank.
@returns The text, blanked.
*/
function blank(text: string, delimiters: RegExp): string {
	return text.replaceAll(delimiters, (delimiter) => ' '.repeat(delimiter.length));
}

/**
Finds the prose in some code: its comments, strings and template literals. Consecutive `//`
comments with nothing but a line break between them are one stretch, so a phrase or a list that
wraps a line is read whole. A directive is a stretch of its own.
@param sourceCode - The file being linted.
@returns The stretches, in order: comments first, then strings and templates.
@example
```ts
import { Linter } from 'eslint';
const linter = new Linter();
linter.verify("// A poll.\nconst title = 'Results';", {});
proseIn(linter.getSourceCode()); // [{ start: 0, text: '   A poll.', isDirective: false }, { start: 25, text: "'Results'", isDirective: false }]
```
*/
export function proseIn(sourceCode: SourceCode): Stretch[] {
	const stretches: Stretch[] = [];
	// The run of `//` comments being read, and where it ends in the source.
	let run: { start: number; end: number; text: string } | undefined;
	const endRun = (): void => {
		if (run === undefined) {
			return;
		}
		stretches.push({ start: run.start, text: run.text, isDirective: false });
		run = undefined;
	};
	for (const comment of sourceCode.getAllComments()) {
		const [start, end] = sourceCode.getRange(comment);
		const text = blank(sourceCode.text.slice(start, end), commentMarkers);
		if (directive.test(comment.value)) {
			endRun();
			stretches.push({ start, text, isDirective: true });
			continue;
		}
		if (comment.type !== 'Line') {
			endRun();
			stretches.push({ start, text, isDirective: false });
			continue;
		}
		const gap = sourceCode.text.slice(run?.end ?? start, start);
		if (run !== undefined && lineBreak.test(gap)) {
			run = { start: run.start, end, text: run.text + gap + text };
		} else {
			endRun();
			run = { start, end, text };
		}
	}
	endRun();
	for (const token of sourceCode.ast.tokens) {
		if (token.type === 'String') {
			stretches.push({ start: token.range[0], text: token.value, isDirective: false });
		} else if (token.type === 'Template') {
			const text = blank(token.value, templateDelimiters);
			stretches.push({ start: token.range[0], text, isDirective: false });
		}
	}
	return stretches;
}

/**
Drops the matches in some text that are wholly inside a code span, which quotes them rather than
writing them. A match only partly inside one is kept.
@typeParam Match - What was found, such as a citation.
@param text - The text the matches were found in.
@param matches - Where each match starts in the text, and how long it is.
@returns The matches outside code spans, in their order.
@example
```ts
outsideCodeSpans('`ADR 0009` and ADR 0010', [{ index: 1, length: 8 }, { index: 15, length: 8 }]); // [{ index: 15, length: 8 }]
```
*/
export function outsideCodeSpans<Match extends { readonly index: number; readonly length: number }>(
	text: string,
	matches: readonly Match[],
): Match[] {
	const quotes = text
		.matchAll(codeSpans)
		.map((span) => ({ start: span.index, end: span.index + span[0].length }))
		.toArray();
	return matches.filter(({ index, length }) =>
		quotes.every(({ start, end }) => index < start || index + length > end),
	);
}
