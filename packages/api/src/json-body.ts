// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The API's parser for JSON request bodies (docs/api-conventions.md, "Resources and fields"; ADR 0017). It replaces Fastify's, which refuses a body holding a `__proto__` member, or a `constructor` member holding `prototype`, since an option's identifier can be either, and a scored ballot names options by member. It also refuses a body that isn't I-JSON (RFC 7493), whose rules `JSON.parse` doesn't keep.

import assert from 'node:assert/strict';

import { errorCodes, type FastifyRequest } from 'fastify';
import fastifyPlugin from 'fastify-plugin';

import { ApiError } from './errors.ts';
import { FairQueue } from './fair-queue.ts';
import { escapeToken } from './json-pointer.ts';
import { nestingLimit } from './limits.ts';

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
Finds where a string in a JSON text closes: at the first quote after its opening one that no backslash escapes, which is one with an even number of backslashes just before it.
@param text - The JSON text.
@param opening - The index of the string's opening quote.
@returns The index of its closing quote, or -1 when it never closes, as it always does once `JSON.parse` has accepted the text.
*/
function closingQuote(text: string, opening: number): number {
	let quote = text.indexOf('"', opening + 1);
	while (quote !== -1) {
		let start = quote;
		while (text[start - 1] === '\\') {
			start -= 1;
		}
		if ((quote - start) % 2 === 0) {
			return quote;
		}
		quote = text.indexOf('"', quote + 1);
	}
	return -1;
}

// How each bracket changes how deep what follows it is.
const depthChanges: ReadonlyMap<string, number> = new Map([
	['[', 1],
	['{', 1],
	[']', -1],
	['}', -1],
]);

/**
Whether a text nests arrays and objects more deeply than a body may. It's asked before anything else reads the text, since deep nesting costs `JSON.parse` and the scan for I-JSON several times what anything else of the same length does. So the text may not be JSON.
@param text - The body, before anything has read it.
@returns Whether it goes past the limit, as far as its first string that never closes, which `JSON.parse` then refuses.
*/
function isTooDeep(text: string): boolean {
	let depth = 0;
	for (let at = 0; at < text.length; at += 1) {
		const character = text.charAt(at);
		if (character === '"') {
			const closing = closingQuote(text, at);
			if (closing === -1) {
				return false;
			}
			at = closing;
			continue;
		}
		depth += depthChanges.get(character) ?? 0;
		if (depth > nestingLimit) {
			return true;
		}
	}
	return false;
}

// What each token that a scan reads starts with.
const tokenStarts: ReadonlySet<string> = new Set('[]{},"');

/**
Finds the first place where a JSON text, which `JSON.parse` has accepted, breaks I-JSON (RFC 7493): a member name its object already has, or a string with a lone surrogate, which no UTF-8 can encode. `JSON.parse` keeps only the last member of a repeated name, and keeps a lone surrogate, so neither shows in what it gives.
@param text - The JSON text.
@returns Where it breaks I-JSON, and how, or nothing when it doesn't.
*/
function breachOf(text: string): Breach | undefined {
	const scan = new Scan();
	for (let at = 0; at < text.length; at += 1) {
		let token = text.charAt(at);
		// Each token a scan reads is a string, with its quotes, or a structural character. Numbers, `true`, `false` and `null` are left out, since a scan has no use for them, and so is `:`, since a member's name is the string that follows `{` or `,` in an object.
		if (!tokenStarts.has(token)) {
			continue;
		}
		if (token === '"') {
			const closing = closingQuote(text, at);
			token = text.slice(at, closing + 1);
			at = closing;
		}
		const breach = scan.read(token);
		if (breach !== undefined) {
			return breach;
		}
	}
	return undefined;
}

/** What a parser calls once it's done, with the error that refuses the body, or with the body. */
type Parsed = (error: Error | null, body?: unknown) => void;

/**
Parses a JSON body as `JSON.parse` does, keeping every member it holds, whatever its name: one named `__proto__` is the object's own member, never its prototype. Like Fastify's parser, it refuses an empty body and one that isn't JSON with Fastify's own errors, and skips a byte-order mark. It also refuses a body that nests too deeply, or isn't I-JSON, with an `invalid_request` whose `details` point at where.
@param text - The body, as text.
@param done - Called with the parsed body, or with the error that refuses it.
*/
function parseJson(text: string, done: Parsed): void {
	if (text === '') {
		done(new errorCodes.FST_ERR_CTP_EMPTY_JSON_BODY(), undefined);
		return;
	}
	const json = text.startsWith(byteOrderMark) ? text.slice(1) : text;
	if (isTooDeep(json)) {
		const details = [
			{
				path: '/body',
				message: `It nests arrays and objects more than ${String(nestingLimit)} deep.`,
			},
		];
		done(new ApiError('invalid_request', 'The request body nests too deeply.', { details }));
		return;
	}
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
}

/**
What {@link jsonBodies} takes when it's registered.
@since 0.2.0
*/
export interface JsonBodiesOptions {
	/** Says whom a request is from. While bodies wait to be read, they take turns. By default, every request is from the same one. */
	readonly addressOf?: (request: FastifyRequest) => string;
}

/**
Parses every JSON request body an app takes with the API's own parser, in place of Fastify's, which refuses a body holding a member named `__proto__`, but accepts one that repeats a member's name. Nothing else runs while a body is read, so it reads one at a time, and lets whatever else is waiting, such as a request with no body, go before the next. Register it before the app's routes. It sets the app's own parser, rather than one for a context of its own.
@example
```ts
import Fastify from 'fastify';
const app = Fastify();
await app.register(jsonBodies);
```
@since 0.2.0
*/
export const jsonBodies = fastifyPlugin<JsonBodiesOptions>(
	(app, { addressOf = () => '' }, done) => {
		const waiting = new FairQueue<() => void>();
		const readNext = (): void => {
			const read = waiting.take();
			if (waiting.size > 0) {
				setImmediate(readNext);
			}
			read?.();
		};
		app.removeContentTypeParser('application/json');
		app.addContentTypeParser<string>(
			'application/json',
			{ parseAs: 'string' },
			(request, text, parsed) => {
				waiting.add(addressOf(request), () => {
					parseJson(text, parsed);
				});
				if (waiting.size === 1) {
					setImmediate(readNext);
				}
			},
		);
		done();
	},
	{ name: 'json-bodies' },
);
