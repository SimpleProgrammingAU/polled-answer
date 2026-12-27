// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// What the rules that read prose share: where it is, in code's comments and strings, a Svelte file's text and attributes, and Markdown's text, alt text and titles; which of it is quoted in code spans; and where to report what a rule finds in the rest.

import assert from 'node:assert/strict';

import type { MarkdownSourceCode } from '@eslint/markdown';
import type { Rule, SourceCode } from 'eslint';
import type { InlineCode, Node, Text } from 'mdast';
import { decodeString } from 'micromark-util-decode-string';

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
Where a stretch of prose is: in code, as a comment or a string, or anywhere in a Svelte file; in
Markdown text, outside a link or as a link's text; or in Markdown's alt text or a title, which can't
hold a link.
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

/**
A stretch of prose in code: a comment, a run of `//` comments, a string, part of a template literal,
or some of a Svelte file's text.
*/
interface Stretch {
	/** Where it starts in the source. */
	readonly start: number;
	/** Its text, as long as it is in the source, with comment markers and template delimiters blanked. */
	readonly text: string;
	/** Whether it's an ESLint directive, such as `eslint-disable-next-line`, whose reason is prose. */
	readonly isDirective: boolean;
}

/** A token, of JavaScript or of a Svelte file's markup. */
interface Token {
	/** What it is, such as `String`, or `HTMLText` in markup. */
	readonly type: string;
	/** Its text, as it is in the source. */
	readonly value: string;
	/** Where it starts and ends in the source. */
	readonly range: readonly [number, number];
}

/** A node of text or a code span in a run of Markdown text. */
interface Segment {
	/** The node of text or the code span it's read from. */
	readonly node: Text | InlineCode;
	/** Its text in the run: a code span's has a backtick at each end. */
	readonly text: string;
	/** Where its text starts in the run's. */
	readonly at: number;
	/**
	Where it starts in the source, or where its nearest ancestor in the source does, when the parser
	didn't place it.
	*/
	readonly start: number;
	/** Where it ends in the source, or where that ancestor does. */
	readonly end: number;
	/** The escapes the parser decodes in it, or nothing when it decodes none. */
	readonly escapes: RegExp | undefined;
}

/**
A run of Markdown text, as it renders: text and the code spans beside it, which nothing but
emphasis, strong text or strikethrough separates.
*/
interface Run {
	/** Where it is. */
	readonly place: Place;
	/** The nodes it's read from, in order. */
	readonly segments: Segment[];
}

// A code span, as Markdown writes one: a run of backticks, closed by a run as long. Text wholly
// inside one is quoted, as in `ADR NNNN`, not written, just as Markdown's own code spans aren't
// text. A doc comment's fence is one too.
const codeSpans = /(?<!`)(?<ticks>`+)(?!`)[\s\S]*?(?<!`)\k<ticks>(?!`)/gv;

// The markers around a comment's text: `//`, or `/*` and `*/`, or HTML's in a Svelte file.
const commentMarkers = /^\/[\/*]|\*\/$|^<!--|-->$/gv;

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
Finds the markers that start each line after the first in a blockquote, with the indentation
before each: at most as many as it's deep, so a `>` after them is the text's own. A lazy line has
fewer, though, and a `>` of the text's own that starts one after four or more spaces is taken for a
marker too, since Markdown reads it as text only because of its indentation. Capping a marker's
indentation at three spaces would read it right, but miss the markers of a blockquote in a nested
list item, which are more common.
@param depth - How many blockquotes deep the text is.
@returns The pattern, global.
*/
function markersAt(depth: number): RegExp {
	return new RegExp(String.raw`(?<=[\n\r])(?:[\t ]*>){0,${depth}}`, 'gv');
}

// The Markdown nodes a run of text reads across, as a reader sees one phrase through them: text,
// code spans (`inlineCode`), emphasis, strong text and strikethrough. Any other node ends a run.
const runNodes: ReadonlySet<string> = new Set([
	'text',
	'inlineCode',
	'emphasis',
	'strong',
	'delete',
]);

// An escape, as in `\!`, or a character reference, as in `&quot;`. Markdown's text renders one as
// the character it stands for, unless it stands for none, as `\3` and `&foo;` don't. An autolink's
// text renders neither.
const textEscapes = /\\[\s\S]|&[#\w]+;/vy;

// An escaped pipe, which a table cell's code span renders as `|`, though another code span renders
// it as written.
const codeEscapes = /\\\|/vy;

// What the parser leaves out of a node's text: a blockquote's markers, a line's indentation and the
// spaces that end it, and the space or line break a code span strips from each end.
const leftOut = /[\t\n\r >]/v;

// What the parser puts in a code span's text that isn't in the source: the columns left of a tab
// that a container's indentation took part of, as spaces, and the tab after it.
const putIn = /[\t ]/v;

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
Finds the prose in some code: its comments, strings and template literals, and in a Svelte file, its
HTML comments, its text and what its attributes say. Consecutive `//` comments with nothing but a
line break between them are one stretch, so a phrase or a list that wraps a line is read whole, and
so is text that no element or expression divides. A directive is a stretch of its own.
@param sourceCode - The file being linted.
@returns The stretches, in order: comments first, then everything else.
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
	return [...stretches, ...proseInTokens(sourceCode)];
}

/**
Reads the prose in one token that holds a stretch of its own: a string, part of a template literal,
or an HTML comment.
@param token - A token of any kind but a Svelte file's text.
@returns Its stretch, or none when it isn't prose.
*/
function stretchesOf(token: Token): Stretch[] {
	const { type, value } = token;
	const [start] = token.range;
	switch (type) {
		case 'String': {
			return [{ start, text: value, isDirective: false }];
		}
		case 'Template': {
			return [{ start, text: blank(value, templateDelimiters), isDirective: false }];
		}
		case 'HTMLComment': {
			const text = blank(value, commentMarkers);
			return [{ start, text, isDirective: directive.test(text) }];
		}
		default: {
			return [];
		}
	}
}

/**
Finds the prose that isn't a comment of JavaScript's. A Svelte file's text comes as a token for each
word and each space between them, which are joined here.
@param sourceCode - The file being linted.
@returns The stretches, in order.
*/
function proseInTokens(sourceCode: SourceCode): Stretch[] {
	const stretches: Stretch[] = [];
	// The run of a Svelte file's text being read, and where it ends in the source.
	let run: { start: number; end: number; text: string } | undefined;
	const endRun = (): void => {
		if (run !== undefined) {
			stretches.push({ start: run.start, text: run.text, isDirective: false });
		}
		run = undefined;
	};
	// ESLint's types name JavaScript's tokens alone.
	for (const token of sourceCode.ast.tokens as readonly Token[]) {
		const [start, end] = token.range;
		if (token.type === 'HTMLText' && run?.end === start) {
			run = { start: run.start, end, text: run.text + token.value };
			continue;
		}
		endRun();
		if (token.type === 'HTMLText') {
			run = { start, end, text: token.value };
		} else {
			stretches.push(...stretchesOf(token));
		}
	}
	endRun();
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
Finds the code spans in some text, as Markdown writes them.
@param text - Text no parser has read, such as a comment, alt text or a title.
@returns Where each code span is, its backticks included.
*/
function codeSpansIn(text: string): Match[] {
	return text
		.matchAll(codeSpans)
		.map((span) => ({ index: span.index, length: span[0].length }))
		.toArray();
}

/**
Finds the escape at a place in a node's source, if one is there.
@param escapes - The escapes the parser decodes in the node, sticky.
@param source - The text of the file being linted.
@param index - The place.
@returns The escape, and the text it stands for, or nothing when there's none there, or it stands
for nothing.
*/
function escapeAt(
	escapes: RegExp,
	source: string,
	index: number,
): { escape: string; text: string } | undefined {
	escapes.lastIndex = index;
	const escape = escapes.exec(source)?.[0];
	if (escape === undefined) {
		return undefined;
	}
	const text = decodeString(escape);
	return text === escape ? undefined : { escape, text };
}

/**
Finds where each character of a segment's text is in the source. Its text is its node's value, as
the parser renders it, which the source is read along.

The parser leaves out:
- a blockquote's markers;
- a line's indentation, and the spaces that end it;
- a code span's backticks, and the space or line break it strips from each end.

It puts in the spaces a container's indentation leaves of a tab. And it decodes the segment's
escapes: each character one stands for is found at all of it. A code span's backticks in the
segment's text are found at the backticks around it in the source.

The source is read greedily: a `>` that's the text's own is taken to be, though it may be a
blockquote's marker, as before an escaped `>` at a line's start. When the text can't be read so,
there's nothing to find, and a problem is reported on the node instead.
@param source - The text of the file being linted.
@param segment - A node of text or a code span, in a run.
@returns Where each UTF-16 code unit of the segment's text starts and ends in the source, or nothing
when it can't be read from it, or the parser didn't place it. A space the parser put in starts and
ends where the next character in the source starts.
*/
function sourceRanges(source: string, segment: Segment): [number, number][] | undefined {
	const { node, start, end, escapes } = segment;
	if (node.position === undefined) {
		return undefined;
	}
	const { value } = node;
	// A code span's text starts after its backticks, and ends before as many.
	const ticks = node.type === 'inlineCode' ? source.slice(start, end).search(/[^`]/v) : 0;
	const ranges: [number, number][] = [];
	let index = start + ticks;
	let at = 0;
	while (at < value.length) {
		const escape = escapes === undefined ? undefined : escapeAt(escapes, source, index);
		if (escape !== undefined && value.startsWith(escape.text, at)) {
			// One for each UTF-16 code unit, so a character beyond the Basic Multilingual Plane has two.
			const range: [number, number] = [index, index + escape.escape.length];
			ranges.push(...Array.from({ length: escape.text.length }, () => range));
			index += escape.escape.length;
			at += escape.text.length;
			continue;
		}
		const character = source.charAt(index);
		const expected = value.charAt(at);
		if (character === expected) {
			ranges.push([index, index + 1]);
			index += 1;
			at += 1;
		} else if (leftOut.test(character)) {
			index += 1;
		} else if (putIn.test(expected)) {
			ranges.push([index, index]);
			at += 1;
		} else {
			return undefined;
		}
	}
	return ticks === 0 ? ranges : [[start, start + ticks], ...ranges, [end - ticks, end]];
}

/**
Makes a finder for where each character of a run's text is in the source. It reads a segment from
the source when a character in it is first asked for, and keeps what it read, so a segment with many
problems in it is read once.
@param source - The text of the file being linted.
@param segments - The run's segments.
@returns Where a character, by where it is in the run's text, starts and ends in the source, or,
when its segment can't be read from the source, where the segment is.
*/
function sourceRangeFinder(
	source: string,
	segments: readonly Segment[],
): (index: number) => [number, number] {
	const read = new Map<Segment, [number, number][] | undefined>();
	return (index) => {
		const segment = segments.findLast(({ at }) => at <= index);
		assert.ok(segment, "A run's text starts with its first segment's.");
		if (!read.has(segment)) {
			read.set(segment, sourceRanges(source, segment));
		}
		return read.get(segment)?.[index - segment.at] ?? [segment.start, segment.end];
	};
}

/**
Drops the matches wholly inside a code span, which quotes them rather than writing them. A match
only partly inside one is kept.
@typeParam Found - What was found, such as a citation.
@param matches - What was found.
@param quotes - Where the code spans are, in the same text.
@returns The matches outside code spans, in their order.
@example
```ts
const matches = outsideQuotes([{ index: 0, length: 8 }, { index: 15, length: 8 }], [{ index: 14, length: 10 }]); // [{ index: 0, length: 8 }]
```
*/
export function outsideQuotes<Found extends Match>(
	matches: readonly Found[],
	quotes: readonly Match[],
): Found[] {
	return matches.filter(({ index, length }) =>
		quotes.every((quote) => index < quote.index || index + length > quote.index + quote.length),
	);
}

/**
Reads the prose in the file being linted, finds what a rule looks for there, and reports each one
that's a problem. In code that's comments and strings, and in a Svelte file its markup's text,
attributes and comments too. In Markdown it's text, alt text and titles. Markdown's text is read as it renders, with the code spans beside it and across emphasis:
without a blockquote's markers, and with an escape or a character reference as what it stands for.
A code span is read with a backtick at each end, as a comment's is, so a word partly in one isn't
joined to the text beside it. A hard line break ends what's read, as a link, an image or HTML does.
Alt text is read as written, with a blockquote's markers blanked, since the parser drops its code
spans, so an escape, a character reference or emphasis in it isn't read as it renders. A problem is
reported where it is in the source, or on the node it's in when the node's text can't be read from
the source. What's wholly quoted in a code span, and what's in a Markdown file's code block or HTML
comment, isn't read.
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

	/**
	Finds the problems in one stretch of prose.
	@param text - The stretch.
	@param place - Where it is.
	@param quotes - Where its code spans are.
	@returns Each problem, with what was found.
	*/
	const problemsIn = (
		text: string,
		place: Place,
		quotes: readonly Match[],
	): { found: Found; problem: Problem }[] => {
		return outsideQuotes(find(text), quotes).flatMap((found) => {
			const problem = problemWith(found, place);
			return problem === undefined ? [] : [{ found, problem }];
		});
	};

	/**
	Reports a problem where it is in the source.
	@param start - Where it starts in the source.
	@param end - Where it ends.
	@param problem - What's wrong.
	*/
	const report = (start: number, end: number, problem: Problem): void => {
		context.report({
			loc: { start: sourceCode.getLocFromIndex(start), end: sourceCode.getLocFromIndex(end) },
			...problem,
		});
	};

	/**
	Reports the problems in one stretch of the source, where each one is.
	@param start - Where the stretch starts in the source.
	@param text - The stretch, as long as it is in the source.
	@param place - Where it is.
	@param quotes - Where its code spans are.
	*/
	const scan = (start: number, text: string, place: Place, quotes: readonly Match[]): void => {
		for (const { found, problem } of problemsIn(text, place, quotes)) {
			const from = start + found.index;
			report(from, from + found.length, problem);
		}
	};

	// Code and Svelte files parse to a program, and Markdown to a root, so each visits only its own.
	if ((sourceCode.ast as { type: string }).type !== 'root') {
		return {
			Program() {
				for (const { start, text, isDirective } of proseIn(sourceCode)) {
					if (!(isDirective && skipsDirectives)) {
						scan(start, text, 'code', codeSpansIn(text));
					}
				}
			},
		};
	}

	const markdownSource = context.sourceCode as unknown as MarkdownSourceCode;

	/**
	Finds where a Markdown node is in the source. The parser doesn't place a GFM autolink of a
	`www.` literal after punctuation, as in `a/www.example.invalid`, nor the text around it, so
	where its nearest placed ancestor is stands in.
	@param node - A node in the Markdown tree.
	@returns Where it, or that ancestor, starts and ends.
	*/
	const placedRange = (node: Node): [number, number] => {
		let placed = node;
		while (placed.position === undefined) {
			const parent = markdownSource.getParent(placed);
			assert.ok(parent, 'The parser places the root.');
			placed = parent;
		}
		return markdownSource.getRange(placed);
	};

	// How many links and blockquotes the Markdown being read is inside, and the escapes its text
	// decodes: none in an autolink.
	let linkDepth = 0;
	let blockquoteDepth = 0;
	let escapesInText: RegExp | undefined = textEscapes;
	// The run of Markdown text being read.
	let run: Run | undefined;

	/**
	Reports the problems in the run of Markdown text being read, if there is one, where each one is
	in the source, and ends the run.
	*/
	const endRun = (): void => {
		if (run === undefined) {
			return;
		}
		const { place, segments } = run;
		run = undefined;
		const text = segments.map((segment) => segment.text).join('');
		const quotes = segments
			.filter(({ node }) => node.type === 'inlineCode')
			.map((segment) => ({ index: segment.at, length: segment.text.length }));
		const problems = problemsIn(text, place, quotes);
		if (problems.length === 0) {
			return;
		}
		const sourceRangeAt = sourceRangeFinder(sourceCode.text, segments);
		for (const { found, problem } of problems) {
			const { index, length } = found;
			// An empty match is where the character at its index starts, or where the run ends.
			const start =
				index < text.length ? sourceRangeAt(index)[0] : sourceRangeAt(index - 1)[1];
			const end = length === 0 ? start : sourceRangeAt(index + length - 1)[1];
			report(start, end, problem);
		}
	};

	/**
	Adds a node of Markdown text or a code span to the run being read, or starts a run with it.
	@param node - A node of text or a code span.
	*/
	const extend = (node: Rule.Node): void => {
		const markdownNode = node as unknown as Text | InlineCode;
		const [start, end] = placedRange(markdownNode);
		run ??= { place: linkDepth > 0 ? 'link' : 'text', segments: [] };
		const last = run.segments.at(-1);
		const at = last === undefined ? 0 : last.at + last.text.length;
		const isCode = markdownNode.type === 'inlineCode';
		run.segments.push({
			node: markdownNode,
			text: isCode ? `\`${markdownNode.value}\`` : markdownNode.value,
			at,
			start,
			end,
			escapes: isCode ? codeEscapes : escapesInText,
		});
	};

	/**
	Ends the run of Markdown text being read at a node it doesn't read across.
	@param node - A node being entered or left.
	*/
	const endRunUnlessReadAcross = (node: Rule.Node): void => {
		if (!runNodes.has(node.type)) {
			endRun();
		}
	};

	return {
		// An autolink, as in `<https://example.invalid>`, is the only link whose text doesn't start
		// with a `[`, and the only one the parser may not place. Links don't nest.
		'link, linkReference'(node: Rule.Node) {
			linkDepth += 1;
			const link = node as unknown as Node;
			if (
				link.position === undefined ||
				sourceCode.text.charAt(markdownSource.getRange(link)[0]) !== '['
			) {
				escapesInText = undefined;
			}
		},
		'link, linkReference:exit'() {
			linkDepth -= 1;
			escapesInText = textEscapes;
		},
		blockquote() {
			blockquoteDepth += 1;
		},
		'blockquote:exit'() {
			blockquoteDepth -= 1;
		},
		// Text and the code spans beside it are read as one run, as they render, across emphasis, so
		// what's only partly in a code span or emphasised is read whole. The parser says where each
		// code span is, which a pattern can't tell past an escaped backtick. Any other node ends a run,
		// on the way in and out, so a link's text, a GFM autolink's included, is read apart from the
		// text around it.
		'*': endRunUnlessReadAcross,
		'*:exit': endRunUnlessReadAcross,
		'text, inlineCode': extend,
		// Alt text is read from the source, since its parsed value drops the backticks of its code
		// spans. The markers that start its later lines in a blockquote are blanked, as a comment's
		// are.
		'image, imageReference'(node: Rule.Node) {
			const [start, end] = sourceCode.getRange(node);
			const altStart = start + '!['.length;
			const written = sourceCode.text.slice(altStart, altEnd(sourceCode.text, altStart, end));
			const alt = blank(written, markersAt(blockquoteDepth));
			scan(altStart, alt, 'attribute', codeSpansIn(alt));
		},
		// A title is unescaped, so it can't be mapped back to the source exactly, and is reported on
		// its node.
		'image, link, definition'(node: Rule.Node) {
			const title = titleOf(node);
			if (title === undefined) {
				return;
			}
			const problems = problemsIn(title, 'attribute', codeSpansIn(title));
			for (const { problem } of problems) {
				context.report({ node, ...problem });
			}
		},
	};
}
