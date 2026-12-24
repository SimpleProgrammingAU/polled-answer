// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reading a file out of a zip, from zips that testing/zips.ts builds as APPNOTE.TXT lays them out.

import type { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { temporaryFile } from '../../testing/files.ts';
import { zipOf } from '../../testing/zips.ts';
import { zipEntry } from './zip.ts';

// The zip saved as a file.
function saved(zip: Buffer): string {
	return temporaryFile('test.zip', zip);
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
