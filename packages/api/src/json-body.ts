// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The API's parser for JSON request bodies (docs/api-conventions.md, "Resources and fields"). It replaces Fastify's, which refuses a body holding a `__proto__` member, or a `constructor` member holding `prototype`, since an option's identifier can be either, and a scored ballot names options by member.

import { errorCodes, type FastifyBodyParser } from 'fastify';
import fastifyPlugin from 'fastify-plugin';

// What starts a byte-order mark, which Fastify's parser skips, as RFC 8259 lets a parser do.
const byteOrderMark = '\u{FEFF}';

/**
Parses a JSON body as `JSON.parse` does, keeping every member it holds, whatever its name: one named `__proto__` is the object's own member, never its prototype. Like Fastify's parser, it refuses an empty body and one that isn't JSON with Fastify's own errors, and skips a byte-order mark.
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
	done(null, value);
};

/**
Parses every JSON request body an app takes with the API's own parser, in place of Fastify's, which refuses a body holding a member named `__proto__`. Register it before the app's routes. It sets the app's own parser, rather than one for a context of its own.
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
