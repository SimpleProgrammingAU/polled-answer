// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reads comma-separated text, as RFC 4180 writes it, a line at a time, so that a file of hundreds of megabytes is never held whole. A quoted field may hold commas and doubled quotes, but not a line break, which none of the golden datasets' files has.

import assert from 'node:assert/strict';

/** How many bytes a reading has taken so far. */
export interface ByteCount {
	bytes: number;
}

/**
Reads UTF-8 text a line at a time, as `\n` or `\r\n` ends each line, counting the bytes it reads
when asked to.
@param chunks - The text's bytes, such as a stream of a file.
@param counted - Where to add up the bytes read, if anywhere.
@returns Each line, without its line ending, and the last line when the text doesn't end with one.
@throws A {@link TypeError} when the bytes aren't UTF-8.
*/
export async function* linesIn(
	chunks: AsyncIterable<Uint8Array>,
	counted?: ByteCount,
): AsyncGenerator<string, void, undefined> {
	const decoder = new TextDecoder('utf-8', { fatal: true });
	let rest = '';
	for await (const chunk of chunks) {
		if (counted !== undefined) {
			counted.bytes += chunk.length;
		}
		const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
		const last = lines.pop();
		// Splitting gives at least one piece.
		assert.ok(last !== undefined);
		rest = last;
		for (const line of lines) {
			yield withoutReturn(line);
		}
	}
	rest += decoder.decode();
	if (rest !== '') {
		yield withoutReturn(rest);
	}
}

function withoutReturn(line: string): string {
	return line.endsWith('\r') ? line.slice(0, -1) : line;
}

// A quoted field that starts at `at`: its text, unquoted, and where the rest of the line starts.
function quotedField(line: string, at: number): { readonly field: string; readonly end: number } {
	let field = '';
	let from = at + 1;
	let quote = line.indexOf('"', from);
	while (quote !== -1 && line[quote + 1] === '"') {
		field += `${line.slice(from, quote)}"`;
		from = quote + 2;
		quote = line.indexOf('"', from);
	}
	if (quote === -1) {
		throw new RangeError(`A quoted field isn't closed: ${line}`);
	}
	const end = quote + 1;
	if (end < line.length && line[end] !== ',') {
		throw new RangeError(`Something follows a quoted field before its comma: ${line}`);
	}
	return { field: field + line.slice(from, quote), end };
}

// A field that isn't quoted, from `at` to the next comma or the end of the line.
function plainField(line: string, at: number): { readonly field: string; readonly end: number } {
	const comma = line.indexOf(',', at);
	const end = comma === -1 ? line.length : comma;
	const field = line.slice(at, end);
	if (field.includes('"')) {
		throw new RangeError(`A quote is in the middle of a field: ${line}`);
	}
	return { field, end };
}

/**
Splits one line of comma-separated text into its fields, unquoting each quoted one.
@param line - The line, without its line ending.
@returns Its fields, in order. An empty line is one empty field.
@throws A {@link RangeError} when a quote opens a field but doesn't close it, or something other than a comma follows the quote that closes it, or a quote is in the middle of a field.
*/
export function csvFields(line: string): string[] {
	if (!line.includes('"')) {
		return line.split(',');
	}
	const fields: string[] = [];
	// Where the next field starts: past the comma before it.
	let at = 0;
	let isAtEnd = false;
	while (!isAtEnd) {
		const { field, end } = line[at] === '"' ? quotedField(line, at) : plainField(line, at);
		fields.push(field);
		isAtEnd = end >= line.length;
		at = end + 1;
	}
	return fields;
}
