// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import type { Rule, SourceCode } from 'eslint';

import { adrNumbers, citationsIn, headingsOf, type Citation } from './cross-references.ts';
import { outsideCodeSpans, proseIn } from './prose.ts';

/** A problem with a citation: its message and the data the message names. */
interface Problem {
	readonly messageId: string;
	readonly data?: Record<string, string>;
}

/**
Finds the citations in some text that aren't quoted in a code span. A heading cited with a code
span in it, such as one that names the `check` script, is still cited.
@param text - A comment, string or Markdown text.
@returns The citations it makes.
*/
function citationsMadeIn(text: string): Citation[] {
	return outsideCodeSpans(text, citationsIn(text));
}

/**
Requires every citation in comments, strings and Markdown text to name something that exists: an
ADR, as in `ADR 0009` or `ADRs 0009 and 0010`, and a section by its heading, as in
`docs/api-conventions.md, "Errors"`, whose path starts from the repository's root. A numbered
section, as in `roadmap §3`, may only be a Markdown link's text, which markdown-links checks,
because a number silently comes to mean another section when sections are added.
@param root - The repository's root.
@returns The rule.
@example
```ts
const rules = { citations: citations(import.meta.dirname) };
```
*/
export function citations(root: string): Rule.RuleModule {
	return {
		meta: {
			type: 'problem',
			docs: {
				description: 'Require citations of ADRs and doc sections to name ones that exist',
			},
			languages: ['js/js', 'markdown/commonmark', 'markdown/gfm'],
			schema: [],
			messages: {
				adrDigits: 'An ADR number has four digits, as in `ADR 0009`.',
				missingAdr: "There's no ADR {{number}} in docs/adr.",
				missingFile:
					"`{{file}}` doesn't exist. A citation's path starts from the repository's root.",
				missingHeading: '`{{file}}` has no heading "{{heading}}".',
				sectionInCode:
					'Cite the section by its heading, as in `docs/roadmap.md, "3. Guiding principles"`. Its number changes when a section is added before it, and this would then cite another.',
				sectionInMarkdown:
					'Link the section, as in `[roadmap §3](roadmap.md#3-guiding-principles)`. Its number changes when a section is added before it, and a link then breaks rather than leading to another.',
			},
		},
		create: (context) => {
			const sourceCode: SourceCode = context.sourceCode;
			// Read on the first citation of an ADR, since most files have none.
			let adrs: ReadonlySet<string> | undefined;
			// How many links the Markdown being read is inside.
			let linkDepth = 0;

			/**
			Checks one citation.
			@param citation - A citation found in the source.
			@param isMarkdown - Whether it's in Markdown text, rather than in code.
			@returns What's wrong with it, or nothing when it names something that exists.
			*/
			const problemWith = (citation: Citation, isMarkdown: boolean): Problem | undefined => {
				switch (citation.kind) {
					case 'adr': {
						if (citation.number.length !== 4) {
							return { messageId: 'adrDigits' };
						}
						adrs ??= adrNumbers(root);
						return adrs.has(citation.number)
							? undefined
							: { messageId: 'missingAdr', data: { number: citation.number } };
					}
					case 'heading': {
						const headings = headingsOf(path.join(root, citation.file));
						const heading = citation.heading.replaceAll('`', '');
						if (headings === undefined) {
							return { messageId: 'missingFile', data: { file: citation.file } };
						}
						return headings.some((each) => each.text.replaceAll('`', '') === heading)
							? undefined
							: {
									messageId: 'missingHeading',
									data: { file: citation.file, heading: citation.heading },
								};
					}
					case 'section': {
						if (!isMarkdown) {
							return { messageId: 'sectionInCode' };
						}
						return linkDepth > 0 ? undefined : { messageId: 'sectionInMarkdown' };
					}
				}
			};

			/**
			Checks the citations in one stretch of the source, such as a comment or a string.
			@param start - Where the stretch starts in the source.
			@param text - The stretch, as long as it is in the source.
			@param isMarkdown - Whether it's Markdown text, rather than code.
			*/
			const scan = (start: number, text: string, isMarkdown: boolean): void => {
				const found = citationsMadeIn(text);
				for (const citation of found) {
					const problem = problemWith(citation, isMarkdown);
					if (problem === undefined) {
						continue;
					}
					const from = start + citation.index;
					context.report({
						loc: {
							start: sourceCode.getLocFromIndex(from),
							end: sourceCode.getLocFromIndex(from + citation.length),
						},
						...problem,
					});
				}
			};

			// Code has comments and strings, and Markdown has text, so each language visits only its
			// own.
			return {
				Program() {
					for (const { start, text } of proseIn(sourceCode)) {
						scan(start, text, false);
					}
				},
				'link, linkReference'() {
					linkDepth += 1;
				},
				'link, linkReference:exit'() {
					linkDepth -= 1;
				},
				text(node: Rule.Node) {
					const [start, end] = sourceCode.getRange(node);
					scan(start, sourceCode.text.slice(start, end), true);
				},
			};
		},
	};
}
