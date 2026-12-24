// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import type { AST, Rule } from 'eslint';
import type { Root } from 'mdast';

import {
	adrNumbers,
	citationsIn,
	headingsNamed,
	headingsReader,
	type Citation,
} from './cross-references.ts';
import { proseLanguages, readProse, type Place, type Problem } from './prose.ts';

/**
Requires every citation in comments, strings and Markdown text, alt text and titles included, to
name something that exists: an ADR, as in `ADR 0009` or `ADRs 0009 and 0010`, and a section by its
heading, as in `docs/api-conventions.md, "Errors"`, whose path starts from the repository's root. A
numbered section, as in `roadmap §3`, may only be in a Markdown link's text, whose link
markdown-links checks, because a number silently comes to mean another section when sections are
added. Elsewhere, it must be cited by its heading.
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
			languages: [...proseLanguages],
			schema: [],
			messages: {
				adrDigits: 'An ADR number has four digits, as in `ADR 0009`.',
				missingAdr: "There's no ADR {{number}} in docs/adr.",
				missingFile:
					"`{{file}}` doesn't exist. A citation's path starts from the repository's root.",
				missingHeading: '`{{file}}` has no heading "{{heading}}".',
				sectionByHeading:
					'Cite the section by its heading, as in `docs/roadmap.md, "3. Guiding principles"`. Its number changes when a section is added before it, and this would then cite another.',
				sectionAsLink:
					'Link the section, as in `[roadmap §3](roadmap.md#3-guiding-principles)`. Its number changes when a section is added before it, and a link then breaks rather than leading to another.',
			},
		},
		create: (context) => {
			// Read on the first citation of an ADR, since most files have none.
			let adrs: ReadonlySet<string> | undefined;
			// A citation of the file being linted, which only Markdown can be, is checked against its
			// tree, which in an editor may not be saved yet. Markdown parses to a root, code to a program.
			const ast = context.sourceCode.ast as unknown as AST.Program | Root;
			const headingsAt = headingsReader(
				context.filename,
				ast.type === 'root' ? ast : undefined,
			);

			/**
			Checks one citation.
			@param citation - A citation found in the source.
			@param place - Where it is.
			@returns What's wrong with it, or nothing when it names something that exists.
			@throws An {@link AssertionError} when the Markdown parser fails on the file it cites, which
			it does on no text.
			*/
			const problemWith = (citation: Citation, place: Place): Problem | undefined => {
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
						const headings = headingsAt(path.join(root, citation.file));
						if (headings === undefined) {
							return { messageId: 'missingFile', data: { file: citation.file } };
						}
						return headingsNamed(headings, citation.heading).length > 0
							? undefined
							: {
									messageId: 'missingHeading',
									data: { file: citation.file, heading: citation.heading },
								};
					}
					case 'section': {
						if (place === 'link') {
							return undefined;
						}
						// Markdown text can link the section, but code, alt text and titles can't.
						return {
							messageId: place === 'text' ? 'sectionAsLink' : 'sectionByHeading',
						};
					}
				}
			};

			return readProse(context, { find: citationsIn, problemWith });
		},
	};
}
