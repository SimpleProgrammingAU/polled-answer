// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The zips that tests read, checked byte by byte where APPNOTE.TXT says each record is, since the reader they test is the engine's own.

import { inflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { zipOf } from './zips.ts';

describe('zipOf', () => {
	it('lays out a local header and the data of each file, then the central directory, then the end record', () => {
		const zip = zipOf([
			{ name: 'a', data: Buffer.from('stored'), method: 0 },
			{ name: 'b', data: Buffer.from('deflated') },
		]);
		// A local header of 30 bytes, the name, an extra field of 4 bytes, and the data as it is.
		expect(zip.subarray(0, 4).toString('latin1')).toBe('PK\u{3}\u{4}');
		expect(zip.subarray(30, 41).toString('latin1')).toBe('a\0\0\0\0stored');
		const second = zip.subarray(41);
		const deflated = second.readUInt32LE(18);
		expect(second.readUInt16LE(8)).toBe(8);
		expect(inflateRawSync(second.subarray(35, 35 + deflated)).toString('utf8')).toBe(
			'deflated',
		);
		const end = zip.subarray(-22);
		expect(end.subarray(0, 4).toString('latin1')).toBe('PK\u{5}\u{6}');
		expect(end.readUInt16LE(10)).toBe(2);
		const directory = zip.subarray(end.readUInt32LE(16), -22);
		expect(directory.length).toBe(end.readUInt32LE(12));
		// Two entries of 46 bytes and a name of 1, each giving where its local header is.
		expect(directory.length).toBe(2 * 47);
		expect([directory.readUInt32LE(42), directory.readUInt32LE(47 + 42)]).toStrictEqual([
			0, 41,
		]);
	});

	it("breaks a zip's records as asked", () => {
		const members = [{ name: 'a', data: Buffer.from('a') }];
		const zip = zipOf(members, { count: 7, directoryOffset: 9, localOffset: 5, comment: 'c' });
		const end = zip.subarray(-23);
		expect([end.readUInt16LE(10), end.readUInt32LE(16)]).toStrictEqual([7, 9]);
		expect(end.toString('latin1').endsWith('c')).toBe(true);
		const directory = zip.subarray(-23 - 47);
		expect(directory.readUInt32LE(42)).toBe(5);
	});
});
