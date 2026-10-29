// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import path from 'node:path';

import type { Rule, SourceCode } from 'eslint';

import { outsideCodeSpans, proseIn } from './prose.ts';

/** An avoided word found in some text, and the terms to use instead. */
interface Found {
	/** Where it starts in the text. */
	readonly index: number;
	/** How long it is. */
	readonly length: number;
	/** The word, as written but on one line. */
	readonly word: string;
	/** The terms, quoted and listed, as in `"Poll" or "Ballot"`. */
	readonly terms: string;
}

// An entry in the glossary: its term's line, as in `**Poll**:`, its definition, and the line of words
// it avoids, as in `_Avoid_: Election, vote`.
const entries = /^\*\*(?<term>[^*\n]+)\*\*:\n(?:.+\n)*?_Avoid_: (?<words>.+)$/gmv;

// A note on an avoided word, as in `Electorate (in the geographic sense)`.
const notes = /\s*\([^\)]*\)/gv;

// Lists the terms to use as alternatives, as in `"Poll" or "Ballot"`.
const alternatives = new Intl.ListFormat('en-GB', { type: 'disjunction' });

/**
Reads which terms a glossary avoids each word for. One word can be avoided for several terms, as
"vote" is for Poll and Ballot.
@param glossary - The glossary's text, laid out as the domain-modeling skill writes it.
@returns The terms each avoided word is avoided for, by the word in lower case, without its notes.
*/
function avoidedIn(glossary: string): Map<string, string[]> {
	const avoided = new Map<string, string[]>();
	for (const { groups } of glossary.matchAll(entries)) {
		const term = String(groups?.term);
		const words = String(groups?.words).replaceAll(notes, '').split(',');
		for (const word of words) {
			const key = word.trim().toLowerCase();
			avoided.set(key, [...(avoided.get(key) ?? []), term]);
		}
	}
	return avoided;
}

/**
Builds the pattern that finds a word or phrase: whole, in any case, with `-s` or `-es` on any of
its words, and with any whitespace between them, line breaks included.
@param word - The word or phrase, as the list gives it.
@returns The pattern, global.
*/
function patternFor(word: string): RegExp {
	const words = word.split(' ').map((each) => `${RegExp.escape(each)}(?:e?s)?`);
	return new RegExp(String.raw`\b${words.join(String.raw`\s+`)}\b`, 'giv');
}

/**
Reads the prose a Markdown node holds as properties rather than as text nodes: an image's alt
text, and a link's, an image's or a definition's title.
@param node - An image, image reference, link or definition.
@returns Its alt text and title, where it has them.
*/
function propertiesOf(node: object): string[] {
	const alt = 'alt' in node ? node.alt : undefined;
	const title = 'title' in node ? node.title : undefined;
	return [alt, title].filter((value) => typeof value === 'string');
}

/**
Disallows each listed word or phrase that GLOSSARY.md avoids, in comments, strings and Markdown
text, and names the glossary's term to use instead. A word matches whole, in any case, and with
`-s` or `-es`, and a phrase may wrap a line. Code spans, code blocks, ESLint directives and HTML
comments aren't checked. Nor is the glossary itself, which must instead avoid every listed word.
There's no fix, because swapping a word can need the sentence reworded.
@param root - The repository's root, where GLOSSARY.md is.
@param words - The avoided words to flag, among those the glossary lists.
@returns The rule.
@example
```ts
const rules = { 'avoided-terms': avoidedTerms(import.meta.dirname, ['survey']) };
```
*/
export function avoidedTerms(root: string, words: readonly string[]): Rule.RuleModule {
	const glossary = path.join(root, 'GLOSSARY.md');
	const patterns = words.map((word) => ({ word: word.toLowerCase(), pattern: patternFor(word) }));
	return {
		meta: {
			type: 'suggestion',
			docs: { description: 'Disallow the listed words that GLOSSARY.md avoids' },
			languages: ['js/js', 'markdown/commonmark', 'markdown/gfm'],
			schema: [],
			messages: {
				avoided: 'GLOSSARY.md avoids "{{word}}". Use {{terms}} instead.',
				notAvoided: 'eslint.config.js flags "{{word}}", which isn\'t an _Avoid_ term here.',
			},
		},
		create: (context) => {
			const sourceCode: SourceCode = context.sourceCode;

			// The glossary names the words, so it's checked against the list instead.
			if (context.physicalFilename === glossary) {
				return {
					root() {
						const avoided = avoidedIn(sourceCode.text);
						for (const { word } of patterns) {
							if (!avoided.has(word)) {
								context.report({
									loc: sourceCode.getLocFromIndex(0),
									messageId: 'notAvoided',
									data: { word },
								});
							}
						}
					},
				};
			}

			// Read each time a file is linted, so an editor sees the glossary's changes at once. A word
			// the glossary doesn't avoid is reported there, not here.
			const avoided = avoidedIn(readFileSync(glossary, 'utf8'));
			const checked = patterns.flatMap(({ word, pattern }) => {
				const avoidedFor = avoided.get(word);
				if (avoidedFor === undefined) {
					return [];
				}
				const terms = alternatives.format(avoidedFor.map((term) => `"${term}"`));
				return [{ pattern, terms }];
			});

			/**
			Finds the avoided words in some text that aren't quoted in a code span.
			@param text - A comment, string, or Markdown text or property.
			@returns The words, with the terms to use instead.
			*/
			const foundIn = (text: string): Found[] => {
				const found = checked.flatMap(({ pattern, terms }) => {
					return text
						.matchAll(pattern)
						.map((match) => {
							return {
								index: match.index,
								length: match[0].length,
								// One line, as a phrase that wraps would otherwise put a line break in the message.
								word: match[0].replaceAll(/\s+/gv, ' '),
								terms,
							};
						})
						.toArray();
				});
				// A word found inside a longer one, as `vote` is in `proof of vote`, is part of it.
				const outermost = found.filter((each) => {
					return found.every((other) => {
						return (
							other.length <= each.length ||
							other.index > each.index ||
							each.index + each.length > other.index + other.length
						);
					});
				});
				return outsideCodeSpans(text, outermost);
			};

			/**
			Reports the avoided words in one stretch of the source, where each one is.
			@param start - Where the stretch starts in the source.
			@param text - The stretch, as long as it is in the source.
			*/
			const scan = (start: number, text: string): void => {
				for (const { index, length, word, terms } of foundIn(text)) {
					context.report({
						loc: {
							start: sourceCode.getLocFromIndex(start + index),
							end: sourceCode.getLocFromIndex(start + index + length),
						},
						messageId: 'avoided',
						data: { word, terms },
					});
				}
			};

			// Code has comments and strings, and Markdown has text, so each language visits only its
			// own.
			return {
				Program() {
					for (const { start, text, isDirective } of proseIn(sourceCode)) {
						// A directive's reason may name the word it excuses.
						if (!isDirective) {
							scan(start, text);
						}
					}
				},
				text(node: Rule.Node) {
					const [start, end] = sourceCode.getRange(node);
					scan(start, sourceCode.text.slice(start, end));
				},
				// Alt text and titles are unescaped, so they can't be mapped back to the source exactly,
				// and are reported on their node.
				'image, imageReference, link, definition'(node: Rule.Node) {
					const found = propertiesOf(node).flatMap((text) => foundIn(text));
					for (const { word, terms } of found) {
						context.report({ node, messageId: 'avoided', data: { word, terms } });
					}
				},
			};
		},
	};
}
