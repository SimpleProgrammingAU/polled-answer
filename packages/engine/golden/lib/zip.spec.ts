// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading a file out of a zip, from zips this spec builds by hand as APPNOTE.TXT lays them out.

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { deflateRawSync } from 'node:zlib';

import { describe, expect, it, onTestFinished } from 'vitest';

import { zipEntry } from './zip.ts';

interface Member {
	readonly name: string;
	readonly data: Buffer;
	// 0 to store it, 8 to deflate it, or another method, which the zip claims but doesn't use.
	readonly method?: number;
}

// Changes to make to a zip's records, to break it.
interface Breakage {
	// The central directory's offset, as the end record gives it.
	readonly directoryOffset?: number;
	// The first entry's local header offset, as the central directory gives it.
	readonly localOffset?: number;
	// How many entries the end record says there are.
	readonly count?: number;
	// The end record's comment.
	readonly comment?: string;
}

// A zip of these files, each with a local header, its data and a central directory entry.
function zipOf(members: readonly Member[], breakage: Breakage = {}): Buffer {
	const locals: Buffer[] = [];
	const centrals: Buffer[] = [];
	let offset = 0;
	for (const [index, { name, data, method = 8 }] of members.entries()) {
		const stored = method === 8 ? deflateRawSync(data) : data;
		const nameBytes = Buffer.from(name, 'utf8');
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04_03_4b_50, 0);
		local.writeUInt16LE(method, 8);
		local.writeUInt32LE(stored.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(nameBytes.length, 26);
		// An extra field of 4 bytes, which the reader skips.
		local.writeUInt16LE(4, 28);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02_01_4b_50, 0);
		central.writeUInt16LE(method, 10);
		central.writeUInt32LE(stored.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(nameBytes.length, 28);
		central.writeUInt32LE(index === 0 ? (breakage.localOffset ?? offset) : offset, 42);
		const extra = Buffer.alloc(4);
		locals.push(local, nameBytes, extra, stored);
		centrals.push(central, nameBytes);
		offset += local.length + nameBytes.length + extra.length + stored.length;
	}
	const directory = Buffer.concat(centrals);
	const comment = Buffer.from(breakage.comment ?? '', 'utf8');
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06_05_4b_50, 0);
	end.writeUInt16LE(breakage.count ?? members.length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(breakage.directoryOffset ?? offset, 16);
	end.writeUInt16LE(comment.length, 20);
	return Buffer.concat([...locals, directory, end, comment]);
}

// The zip saved as a file, removed when the test ends.
function saved(zip: Buffer): string {
	const folder = mkdtempSync(path.join(tmpdir(), 'zip-'));
	onTestFinished(() => {
		rmSync(folder, { recursive: true, force: true });
	});
	const file = path.join(folder, 'test.zip');
	writeFileSync(file, zip);
	return file;
}

async function text(stream: Readable): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of stream) {
		chunks.push(chunk as Buffer);
	}
	return Buffer.concat(chunks).toString('utf8');
}

const csv = 'State,Count\nNT,1\n'.repeat(1000);

describe("zipEntry's central directory", () => {
	it("finds a file by its central directory, past the zip's comment", async () => {
		const zip = saved(
			zipOf(
				[
					{ name: 'b.csv', data: Buffer.from('b') },
					{ name: 'a.csv', data: Buffer.from('a') },
				],
				{ comment: 'A comment.' },
			),
		);
		await expect(text(await zipEntry(zip, 'a.csv'))).resolves.toBe('a');
	});

	it("refuses a file that isn't a zip", async () => {
		const file = saved(Buffer.from('Not a zip.'));
		await expect(zipEntry(file, 'a.csv')).rejects.toThrow('The file has no zip end record.');
	});

	it('refuses a zip whose central directory is cut short or out of step', async () => {
		const members = [{ name: 'a.csv', data: Buffer.from('a') }];
		const miscounted = saved(zipOf(members, { count: 2 }));
		await expect(zipEntry(miscounted, 'a.csv')).rejects.toThrow(
			"The zip's central directory is cut short or out of step.",
		);
		const misplaced = saved(zipOf(members, { directoryOffset: 0 }));
		await expect(zipEntry(misplaced, 'a.csv')).rejects.toThrow(
			"The zip's central directory is cut short or out of step.",
		);
	});

	it('refuses a zip whose central directory is past its end', async () => {
		const zip = saved(
			zipOf([{ name: 'a.csv', data: Buffer.from('a') }], { directoryOffset: 1000 }),
		);
		await expect(zipEntry(zip, 'a.csv')).rejects.toThrow(
			'The zip ends before a record it names.',
		);
	});

	it('refuses a zip that needs zip64 records', async () => {
		const zip = saved(
			zipOf([{ name: 'a.csv', data: Buffer.from('a') }], { directoryOffset: 0xff_ff_ff_ff }),
		);
		await expect(zipEntry(zip, 'a.csv')).rejects.toThrow(
			"The zip needs zip64 records, which this reader doesn't read.",
		);
	});
});

describe('zipEntry', () => {
	it('inflates a deflated file', async () => {
		const zip = saved(
			zipOf([
				{ name: 'first.csv', data: Buffer.from('first') },
				{ name: 'state.csv', data: Buffer.from(csv) },
			]),
		);
		await expect(text(await zipEntry(zip, 'state.csv'))).resolves.toBe(csv);
	});

	it('reads a stored file as it is', async () => {
		const zip = saved(zipOf([{ name: 'state.csv', data: Buffer.from(csv), method: 0 }]));
		await expect(text(await zipEntry(zip, 'state.csv'))).resolves.toBe(csv);
	});

	it('refuses a file the zip lacks', async () => {
		const zip = saved(zipOf([{ name: 'state.csv', data: Buffer.from(csv) }]));
		await expect(zipEntry(zip, 'other.csv')).rejects.toThrow(
			'The zip holds no file "other.csv".',
		);
	});

	it('refuses a file compressed some other way', async () => {
		const zip = saved(zipOf([{ name: 'state.csv', data: Buffer.from(csv), method: 12 }]));
		await expect(zipEntry(zip, 'state.csv')).rejects.toThrow(
			'The zip compresses "state.csv" with method 12, not by storing or deflating it.',
		);
	});

	it('refuses a file whose local header needs zip64 records', async () => {
		const zip = saved(
			zipOf([{ name: 'state.csv', data: Buffer.from(csv) }], { localOffset: 0xff_ff_ff_ff }),
		);
		await expect(zipEntry(zip, 'state.csv')).rejects.toThrow(
			"The zip needs zip64 records, which this reader doesn't read.",
		);
	});

	it("refuses a file whose local header isn't where the directory says", async () => {
		const zip = saved(
			zipOf([{ name: 'state.csv', data: Buffer.from(csv) }], { localOffset: 1 }),
		);
		await expect(zipEntry(zip, 'state.csv')).rejects.toThrow(
			`The zip's local header for "state.csv" isn't where its directory says.`,
		);
	});

	it('ends with an error when the deflated data is corrupt', async () => {
		const zip = zipOf([{ name: 'state.csv', data: Buffer.from(csv) }]);
		// The first byte of the deflated data, after the 30-byte local header, the name and the extra field.
		zip[30 + 'state.csv'.length + 4] = 0xff;
		const stream = await zipEntry(saved(zip), 'state.csv');
		await expect(text(stream)).rejects.toThrow('invalid');
	});
});
