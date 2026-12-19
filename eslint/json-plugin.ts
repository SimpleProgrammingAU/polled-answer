// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A copy of @eslint/json whose JSON parse fails on a file that starts with a byte-order mark, since nothing else would report one. ESLint drops the mark before its rules see the text, Prettier keeps it, and the tooling reads past it (scripts/lib/workspace.ts).

import published, { JSONLanguage } from '@eslint/json';

/** What a parse gives: the tree, or the errors lint reports in its place. */
type ParseResult = ReturnType<JSONLanguage['parse']>;

/** JSON, as `@eslint/json` parses it, except that the parse fails on a file that starts with a byte-order mark. */
class UnmarkedJsonLanguage extends JSONLanguage {
	override parse(...parameters: Parameters<JSONLanguage['parse']>): ParseResult {
		const [file] = parameters;
		return file.bom
			? {
					ok: false,
					errors: [
						{
							message:
								'JSON that others read may not start with a byte-order mark, as this file does: parsers such as `JSON.parse` fail on one (RFC 8259, section 8.1). Save the file as UTF-8 without one.',
							line: 1,
							column: 1,
						},
					],
				}
			: super.parse(...parameters);
	}
}

/**
`@eslint/json`, with a JSON language whose parse fails, saying how to save the file, on one that
starts with a byte-order mark. The language keeps its name, `json/json`, and the copy's recommended
config brings the copy, so it stands in for the published plugin.
*/
export const json = {
	...published,
	/** The published languages, with the copy's in place of `json`. */
	languages: {
		...published.languages,
		/** JSON, refusing a byte-order mark. */
		json: new UnmarkedJsonLanguage({ mode: 'json' }),
	},
	/** The published configs, bringing the copy. */
	configs: {
		...published.configs,
		/** The published recommended rules, bringing the copy. */
		recommended: {
			...published.configs.recommended,
			/** The copy itself, read once it exists. */
			plugins: {
				/**
				The copy.
				@returns The plugin this module exports.
				*/
				get json(): object {
					return json;
				},
			},
		},
	},
};
