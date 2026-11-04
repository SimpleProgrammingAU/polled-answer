// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the rules that read prose share: where it is, in code's comments and strings and in Markdown's text, alt text and titles; which of it is quoted in code spans; and where to report what a rule finds in the rest.

import assert from 'node:assert/strict';

import type { Rule, SourceCode } from 'eslint';

/** The languages a rule that reads prose lints: code, and Markdown as CommonMark or GFM. */
export const proseLanguages: readonly string[] = ['js/js', 'markdown/commonmark', 'markdown/gfm'];

/** Where something a rule looks for is, in a stretch of prose. */
export interface Match {
	/** Where it starts in the stretch. */
	readonly index: number;
	/** How long it is. */
	readonly length: number;
}

/**
Where a stretch of prose is: in code, as a comment or a string; in Markdown text, outside a link or
as a link's text; or in an attribute, an alt text or a title, which can't hold a link.
*/
export type Place = 'code' | 'text' | 'link' | 'attribute';

/** What a rule reports: one of its messages, and the data the message names. */
export interface Problem {
	/** The message's id, among the rule's messages. */
	readonly messageId: string;
	/** The data the message names. */
	readonly data?: Record<string, string>;
}

/**
What a rule that reads prose looks for, and what it makes of each one it finds.
@typeParam Found - What the rule looks for, such as a citation.
*/
export interface Reader<Found extends Match> {
	/** Finds what the rule looks for in a stretch of prose. Those wholly inside a code span are then dropped. */
	readonly find: (text: string) => readonly Found[];
	/** Says what's wrong with one found outside code spans, given where it is, or nothing when it's fine. */
	readonly problemWith: (found: Found, place: Place) => Problem | undefined;
	/** Whether to skip an ESLint directive, whose reason may name what it excuses. It's read otherwise. */
	readonly skipsDirectives?: boolean;
}

/** A stretch of prose in code: a comment, a run of `//` comments, a string or part of a template. */
interface Stretch {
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

// What an image's alt text holds that can't close it: an escape and a code span, as in `\]` and
// `` `]` ``. And the brackets that open and close it, which pair up as Markdown's do.
const altTokens = new RegExp(String.raw`\\[\s\S]|${codeSpans.source}|[\[\]]`, 'gv');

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
*/
function proseIn(sourceCode: SourceCode): Stretch[] {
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
Finds where an image's alt text ends in the source: at the `]` that closes the `![` before it.
@param text - The source.
@param start - Where the alt text starts, after its `![`.
@param end - Where the image ends.
@returns Where the alt text ends.
*/
function altEnd(text: string, start: number, end: number): number {
	let depth = 0;
	const close = text
		.slice(start, end)
		.matchAll(altTokens)
		.find(({ 0: token }) => {
			if (token === '[') {
				depth += 1;
			} else if (token === ']') {
				depth -= 1;
			}
			return depth < 0;
		});
	assert.ok(close, "Markdown's parser closes an image's alt text.");
	return start + close.index;
}

/**
Reads a Markdown node's title, which it holds as a property rather than as text.
@param node - An image, link or definition.
@returns Its title, or nothing when it has none.
*/
function titleOf(node: object): string | undefined {
	return 'title' in node && typeof node.title === 'string' ? node.title : undefined;
}

/**
Drops the matches in some text that are wholly inside a code span, which quotes them rather than
writing them. A match only partly inside one is kept.
@typeParam Found - What was found, such as a citation.
@param text - The text the matches were found in.
@param matches - What was found.
@returns The matches outside code spans, in their order.
@example
```ts
const matches = outsideCodeSpans('ADR 0001, not `ADR 0002`', [{ index: 0, length: 8 }, { index: 15, length: 8 }]); // [{ index: 0, length: 8 }]
```
*/
export function outsideCodeSpans<Found extends Match>(
	text: string,
	matches: readonly Found[],
): Found[] {
	const quotes = text
		.matchAll(codeSpans)
		.map((span) => ({ start: span.index, end: span.index + span[0].length }))
		.toArray();
	return matches.filter(({ index, length }) =>
		quotes.every(({ start, end }) => index < start || index + length > end),
	);
}

/**
Reads the prose in the file being linted, finds what a rule looks for there, and reports each one
that's a problem. In code that's comments and strings, and in Markdown it's text, alt text and
titles. Markdown's text is read with the code spans beside it, as a comment is. What's wholly quoted
in a code span, and what's in a code block or an HTML comment, isn't read.
@typeParam Found - What the rule looks for, such as a citation.
@param context - The rule's context, for the file being linted.
@param reader - What the rule looks for, and what it makes of each one.
@returns The rule's listener.
@example
```ts
import { Linter, type Rule } from 'eslint';
const pins: Rule.RuleModule = { meta: { languages: [...proseLanguages], messages: { pin: 'A pin, in {{place}}.' } }, create: (context) => readProse(context, { find: (text) => text.matchAll(/pin/gv).map(({ index }) => ({ index, length: 3 })).toArray(), problemWith: (pin, place) => ({ messageId: 'pin', data: { place } }) }) };
const linter = new Linter();
const messages = linter.verify("// A pin, and a `pin`.\nconst a = 'pin';\n", { plugins: { local: { rules: { pins } } }, rules: { 'local/pins': 'error' } }).map(({ message, line, column }) => ({ message, line, column })); // [{ message: 'A pin, in code.', line: 1, column: 6 }, { message: 'A pin, in code.', line: 2, column: 12 }]
```
*/
export function readProse<Found extends Match>(
	context: Rule.RuleContext,
	reader: Reader<Found>,
): Rule.RuleListener {
	const sourceCode: SourceCode = context.sourceCode;
	const { find, problemWith, skipsDirectives = false } = reader;
	// How many links the Markdown being read is inside.
	let linkDepth = 0;
	// The run of Markdown text and inline code being read: where it starts and ends in the source,
	// and where it is.
	let run: { start: number; end: number; place: Place } | undefined;

	/**
	Finds the problems in one stretch of prose.
	@param text - The stretch.
	@param place - Where it is.
	@returns Each problem, with what was found.
	*/
	const problemsIn = (text: string, place: Place): { found: Found; problem: Problem }[] => {
		return outsideCodeSpans(text, find(text)).flatMap((found) => {
			const problem = problemWith(found, place);
			return problem === undefined ? [] : [{ found, problem }];
		});
	};

	/**
	Reports the problems in one stretch of the source, where each one is.
	@param start - Where the stretch starts in the source.
	@param text - The stretch, as long as it is in the source.
	@param place - Where it is.
	*/
	const scan = (start: number, text: string, place: Place): void => {
		for (const { found, problem } of problemsIn(text, place)) {
			const from = start + found.index;
			context.report({
				loc: {
					start: sourceCode.getLocFromIndex(from),
					end: sourceCode.getLocFromIndex(from + found.length),
				},
				...problem,
			});
		}
	};

	/** Reports the problems in the run of Markdown text being read, if there is one, and ends it. */
	const endRun = (): void => {
		if (run === undefined) {
			return;
		}
		scan(run.start, sourceCode.text.slice(run.start, run.end), run.place);
		run = undefined;
	};

	// Code has comments and strings, and Markdown has text, alt text and titles, so each language
	// visits only its own.
	return {
		Program() {
			for (const { start, text, isDirective } of proseIn(sourceCode)) {
				if (!(isDirective && skipsDirectives)) {
					scan(start, text, 'code');
				}
			}
		},
		'link, linkReference'() {
			linkDepth += 1;
		},
		'link, linkReference:exit'() {
			linkDepth -= 1;
		},
		// Text and the code spans beside it are read from the source as one run, as a comment is, so
		// a code span keeps its backticks and what's only partly in one is read whole. The place keeps
		// a GFM autolink's text apart from the text before it.
		'text, inlineCode'(node: Rule.Node) {
			const [start, end] = sourceCode.getRange(node);
			const place = linkDepth > 0 ? 'link' : 'text';
			if (run?.end === start && run.place === place) {
				run.end = end;
			} else {
				endRun();
				run = { start, end, place };
			}
		},
		'root:exit'() {
			endRun();
		},
		// Alt text is read from the source, since its parsed value drops the backticks of its code
		// spans.
		'image, imageReference'(node: Rule.Node) {
			const [start, end] = sourceCode.getRange(node);
			const altStart = start + '!['.length;
			const alt = sourceCode.text.slice(altStart, altEnd(sourceCode.text, altStart, end));
			scan(altStart, alt, 'attribute');
		},
		// A title is unescaped, so it can't be mapped back to the source exactly, and is reported on
		// its node.
		'image, link, definition'(node: Rule.Node) {
			const title = titleOf(node);
			if (title === undefined) {
				return;
			}
			for (const { problem } of problemsIn(title, 'attribute')) {
				context.report({ node, ...problem });
			}
		},
	};
}
