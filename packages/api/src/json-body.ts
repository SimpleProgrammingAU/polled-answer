// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The API's parser for JSON request bodies (docs/api-conventions.md, "Resources and fields"; ADR 0017). It replaces Fastify's, which refuses a body holding a `__proto__` member, or a `constructor` member holding `prototype`, since an option's identifier can be either, and a scored ballot names options by member. It also refuses a body that isn't I-JSON (RFC 7493), whose rules `JSON.parse` doesn't keep.

import assert from 'node:assert/strict';

import { errorCodes, type FastifyBodyParser } from 'fastify';
import fastifyPlugin from 'fastify-plugin';

import { ApiError } from './errors.ts';
import { escapeToken } from './json-pointer.ts';

// What starts a byte-order mark, which Fastify's parser skips, as RFC 8259 lets a parser do.
const byteOrderMark = '\u{FEFF}';

/** Where a JSON text breaks I-JSON, as a JSON Pointer into it, and which rule it breaks. */
interface Breach {
	readonly path: string;
	readonly message: string;
}

/** An object that a scan is inside: the names of its members so far, the one it's reading, and whether the next string names a member. */
interface ScannedObject {
	readonly names: Set<string>;
	member: string;
	isNaming: boolean;
}

/** An array that a scan is inside, and the index of the entry it's reading. */
interface ScannedArray {
	index: number;
}

/** A scan of a JSON text, which `JSON.parse` has accepted, for where it breaks I-JSON, read token by token. */
class Scan {
	// The objects and arrays the scan is inside, outermost first.
	readonly #containers: (ScannedObject | ScannedArray)[] = [];

	/**
	Reads a string: a member's name, when its object is naming one, or a value.
	@param value - The string, decoded.
	@param container - The object or array it's in, if any.
	@returns Where the text breaks I-JSON, and how, or nothing when it doesn't there.
	*/
	#readString(
		value: string,
		container: ScannedObject | ScannedArray | undefined,
	): Breach | undefined {
		const isName = container !== undefined && 'names' in container && container.isNaming;
		if (isName) {
			container.isNaming = false;
			container.member = value;
			if (container.names.has(value)) {
				return this.#breach('Its object already has a member of this name.');
			}
			container.names.add(value);
		}
		if (!value.isWellFormed()) {
			return this.#breach(
				isName
					? 'Its name holds a lone surrogate, which no UTF-8 can encode.'
					: 'It holds a lone surrogate, which no UTF-8 can encode.',
			);
		}
		return undefined;
	}

	/**
	Says where the value the scan is reading breaks I-JSON.
	@param message - Which rule it breaks.
	@returns Where, as a JSON Pointer, which is `''` for the whole text, and the rule.
	*/
	#breach(message: string): Breach {
		let path = '';
		for (const container of this.#containers) {
			path +=
				'names' in container
					? `/${escapeToken(container.member)}`
					: `/${String(container.index)}`;
		}
		return { path, message };
	}

	/**
	Reads one token, and finds whether the text breaks I-JSON there: a member name its object already has, or a string with a lone surrogate.
	@param token - A string, with its quotes, or a structural character.
	@returns Where the text breaks I-JSON, and how, or nothing when it doesn't there.
	*/
	read(token: string): Breach | undefined {
		const container = this.#containers.at(-1);
		switch (token) {
			case '{': {
				this.#containers.push({ names: new Set(), member: '', isNaming: true });
				return undefined;
			}
			case '[': {
				this.#containers.push({ index: 0 });
				return undefined;
			}
			case '}':
			case ']': {
				this.#containers.pop();
				return undefined;
			}
			case ',': {
				assert.ok(
					container,
					'A comma only ever stands in an object or an array, once JSON.parse has accepted the text.',
				);
				if ('names' in container) {
					container.isNaming = true;
				} else {
					container.index += 1;
				}
				return undefined;
			}
			default: {
				return this.#readString(
					token.includes('\\') ? (JSON.parse(token) as string) : token.slice(1, -1),
					container,
				);
			}
		}
	}
}

/**
Finds where a string in a JSON text, which `JSON.parse` has accepted, closes: at the first quote after its opening one that no backslash escapes.
@param text - The JSON text.
@param opening - The index of the string's opening quote.
@returns The index of its closing quote.
*/
function closingQuote(text: string, opening: number): number {
	// Each quote or backslash, one at a time, since a pattern for a whole string backtracks once for each of its characters, which overflows V8's stack on a string of millions.
	const quoteOrEscape = /["\\]/gv;
	quoteOrEscape.lastIndex = opening + 1;
	for (;;) {
		const found = quoteOrEscape.exec(text);
		assert.ok(found, 'Every string closes, once JSON.parse has accepted the text.');
		if (found[0] === '"') {
			return found.index;
		}
		// Past the backslash and the character it escapes.
		quoteOrEscape.lastIndex = found.index + 2;
	}
}

/**
Finds the first place where a JSON text, which `JSON.parse` has accepted, breaks I-JSON (RFC 7493): a member name its object already has, or a string with a lone surrogate, which no UTF-8 can encode. `JSON.parse` keeps only the last member of a repeated name, and keeps a lone surrogate, so neither shows in what it gives.
@param text - The JSON text.
@returns Where it breaks I-JSON, and how, or nothing when it doesn't.
*/
function breachOf(text: string): Breach | undefined {
	const scan = new Scan();
	// Each token a scan reads starts at one of these: a string, read with its quotes to its closing one, or a structural character. Numbers, `true`, `false` and `null` are left out, since a scan has no use for them, and so is `:`, since a member's name is the string that follows `{` or `,` in an object.
	const tokenStart = /[\[\]\{\},"]/gv;
	for (let found = tokenStart.exec(text); found !== null; found = tokenStart.exec(text)) {
		let [token] = found;
		if (token === '"') {
			const closing = closingQuote(text, found.index);
			token = text.slice(found.index, closing + 1);
			tokenStart.lastIndex = closing + 1;
		}
		const breach = scan.read(token);
		if (breach !== undefined) {
			return breach;
		}
	}
	return undefined;
}

/**
Parses a JSON body as `JSON.parse` does, keeping every member it holds, whatever its name: one named `__proto__` is the object's own member, never its prototype. Like Fastify's parser, it refuses an empty body and one that isn't JSON with Fastify's own errors, and skips a byte-order mark. It also refuses a body that isn't I-JSON, with an `invalid_request` whose `details` point at where.
@param _request - The request, which the parser doesn't need.
@param text - The body, as text.
@param done - Called with the parsed body, or with the error that refuses it.
*/
const parseJson: FastifyBodyParser<string> = (_request, text, done) => {
	if (text === '') {
		done(new errorCodes.FST_ERR_CTP_EMPTY_JSON_BODY(), undefined);
		return;
	}
	const json = text.startsWith(byteOrderMark) ? text.slice(1) : text;
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		done(new errorCodes.FST_ERR_CTP_INVALID_JSON_BODY(), undefined);
		return;
	}
	const breach = breachOf(json);
	if (breach !== undefined) {
		const details = [{ path: `/body${breach.path}`, message: breach.message }];
		done(
			new ApiError('invalid_request', "The request body isn't I-JSON (RFC 7493).", {
				details,
			}),
			undefined,
		);
		return;
	}
	done(null, value);
};

/**
Parses every JSON request body an app takes with the API's own parser, in place of Fastify's, which refuses a body holding a member named `__proto__`, but accepts one that repeats a member's name. Register it before the app's routes. It sets the app's own parser, rather than one for a context of its own.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
await app.register(jsonBodies);
```
*/
export const jsonBodies = fastifyPlugin(
	(app, _options, done) => {
		app.removeContentTypeParser('application/json');
		app.addContentTypeParser('application/json', { parseAs: 'string' }, parseJson);
		done();
	},
	{ name: 'json-bodies' },
);
