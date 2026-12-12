// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading comma-separated text a line at a time, as the golden datasets' files write it.

import { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { csvFields, linesIn, type ByteCount } from './csv.ts';

function chunksOf(...texts: (string | Uint8Array)[]): Readable {
	return Readable.from(
		texts.map((text) => (typeof text === 'string' ? Buffer.from(text, 'utf8') : text)),
	);
}

async function lines(chunks: AsyncIterable<Uint8Array>, counted: ByteCount): Promise<string[]> {
	return Array.fromAsync(linesIn(chunks, counted));
}

describe('linesIn', () => {
	it(String.raw`splits lines across chunks, on \n or \r\n, and counts the bytes`, async () => {
		const counted = { bytes: 0 };
		const chunks = chunksOf('State,', 'Division\r\nNT,', 'Solomon\r', '\nNT,Darwin\n');
		const read = await lines(chunks, counted);
		expect(read).toStrictEqual(['State,Division', 'NT,Solomon', 'NT,Darwin']);
		expect(counted.bytes).toBe(38);
	});

	it('gives a last line with no line ending, and a character split between chunks', async () => {
		const accented = Buffer.from('é', 'utf8');
		const chunks = chunksOf('a\nb', accented.subarray(0, 1), accented.subarray(1), '\r');
		await expect(lines(chunks, { bytes: 0 })).resolves.toStrictEqual(['a', 'bé']);
	});

	it('gives nothing for no bytes', async () => {
		await expect(lines(chunksOf(), { bytes: 0 })).resolves.toStrictEqual([]);
	});

	it("refuses bytes that aren't UTF-8", async () => {
		const chunks = chunksOf(new Uint8Array([0x61, 0xff, 0x0a]));
		await expect(lines(chunks, { bytes: 0 })).rejects.toThrow(TypeError);
	});
});

describe('csvFields', () => {
	it.each([
		['NT,2,106807', ['NT', '2', '106807']],
		['a,,c,', ['a', '', 'c', '']],
		['', ['']],
		[
			'"L:Shooters, Fishers and Farmers Party",B:',
			['L:Shooters, Fishers and Farmers Party', 'B:'],
		],
		['1,"McCARTHY ,M has ""1563"" surplus"', ['1', 'McCARTHY ,M has "1563" surplus']],
		['"a",', ['a', '']],
		['""', ['']],
	])('splits %j', (line, fields) => {
		expect(csvFields(line)).toStrictEqual(fields);
	});

	it.each([
		['"unclosed', 'A quoted field isn\'t closed: "unclosed'],
		['"a"b,c', 'Something follows a quoted field before its comma: "a"b,c'],
		['a,b"c', 'A quote is in the middle of a field: a,b"c'],
	])('refuses %j', (line, message) => {
		expect(() => csvFields(line)).toThrow(message);
	});
});
