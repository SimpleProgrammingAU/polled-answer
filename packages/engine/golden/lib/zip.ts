// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reads one file out of a zip, as a stream, so that a large one is never held whole: the AEC's golden files are zips, the largest holding 324 MB of CSV. It reads what those zips use, stored or deflated entries with no zip64 records, and refuses anything else. The zip itself is checked against its SHA-256 before it's read (files.ts), so its entries' CRCs aren't checked again.

import { createReadStream } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { pipeline, type Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';

// The signatures that start each record, and the sizes of their fixed parts (APPNOTE.TXT, 4.3).
const endSignature = 0x06_05_4b_50;
const endSize = 22;
const centralSignature = 0x02_01_4b_50;
const centralSize = 46;
const localSignature = 0x04_03_4b_50;
const localSize = 30;
// The end record's comment is at most this long, so the record starts within this of the end.
const longestComment = 0xff_ff;
// A size or offset written as this means the real one is in a zip64 record.
const inZip64 = 0xff_ff_ff_ff;

/** An entry in a zip's central directory: what's needed to read it. */
interface Entry {
	readonly name: string;
	// 0 when stored, 8 when deflated.
	readonly method: number;
	readonly compressedSize: number;
	readonly localOffset: number;
}

async function bytesAt(handle: FileHandle, position: number, length: number): Promise<Buffer> {
	const buffer = Buffer.alloc(length);
	const { bytesRead } = await handle.read(buffer, 0, length, position);
	if (bytesRead !== length) {
		throw new RangeError('The zip ends before a record it names.');
	}
	return buffer;
}

// Where the end record starts in the file's tail: the last place that has its signature where its
// comment would reach the end of the file, or -1.
function endRecordIn(tail: Buffer): number {
	for (let at = tail.length - endSize; at >= 0; at -= 1) {
		if (
			tail.readUInt32LE(at) === endSignature &&
			at + endSize + tail.readUInt16LE(at + 20) === tail.length
		) {
			return at;
		}
	}
	return -1;
}

// The central directory's entries, from the end record.
async function entriesOf(handle: FileHandle): Promise<Entry[]> {
	const { size } = await handle.stat();
	const tailLength = Math.min(size, endSize + longestComment);
	const tail = await bytesAt(handle, size - tailLength, tailLength);
	const end = endRecordIn(tail);
	if (end === -1) {
		throw new RangeError('The file has no zip end record.');
	}
	const count = tail.readUInt16LE(end + 10);
	const directorySize = tail.readUInt32LE(end + 12);
	const directoryOffset = tail.readUInt32LE(end + 16);
	if (directorySize === inZip64 || directoryOffset === inZip64) {
		throw new RangeError("The zip needs zip64 records, which this reader doesn't read.");
	}
	const directory = await bytesAt(handle, directoryOffset, directorySize);
	const entries: Entry[] = [];
	let at = 0;
	for (let index = 0; index < count; index += 1) {
		if (
			at + centralSize > directory.length ||
			directory.readUInt32LE(at) !== centralSignature
		) {
			throw new RangeError("The zip's central directory is cut short or out of step.");
		}
		const nameLength = directory.readUInt16LE(at + 28);
		const extraLength = directory.readUInt16LE(at + 30);
		const commentLength = directory.readUInt16LE(at + 32);
		entries.push({
			name: directory.toString('utf8', at + centralSize, at + centralSize + nameLength),
			method: directory.readUInt16LE(at + 10),
			compressedSize: directory.readUInt32LE(at + 20),
			localOffset: directory.readUInt32LE(at + 42),
		});
		at += centralSize + nameLength + extraLength + commentLength;
	}
	return entries;
}

/**
Lists the names of the files in a zip, in the order its central directory gives them.
@param zip - The zip's path.
@returns Each file's name.
@throws A {@link RangeError} when the file isn't a zip this reader reads.
*/
export async function zipEntryNames(zip: string): Promise<string[]> {
	await using handle = await open(zip);
	const entries = await entriesOf(handle);
	return entries.map(({ name }) => name);
}

// Where an entry's bytes are in the zip, and how they're compressed.
async function located(
	zip: string,
	name: string,
): Promise<{ readonly method: number; readonly start: number; readonly length: number }> {
	await using handle = await open(zip);
	const entries = await entriesOf(handle);
	const entry = entries.find((each) => each.name === name);
	if (entry === undefined) {
		throw new RangeError(`The zip holds no file "${name}".`);
	}
	if (entry.compressedSize === inZip64 || entry.localOffset === inZip64) {
		throw new RangeError("The zip needs zip64 records, which this reader doesn't read.");
	}
	if (entry.method !== 0 && entry.method !== 8) {
		throw new RangeError(
			`The zip compresses "${name}" with method ${String(entry.method)}, not by storing or deflating it.`,
		);
	}
	const local = await bytesAt(handle, entry.localOffset, localSize);
	if (local.readUInt32LE(0) !== localSignature) {
		throw new RangeError(
			`The zip's local header for "${name}" isn't where its directory says.`,
		);
	}
	const start = entry.localOffset + localSize + local.readUInt16LE(26) + local.readUInt16LE(28);
	return { method: entry.method, start, length: entry.compressedSize };
}

/**
Reads one file in a zip, as a stream of its bytes.
@param zip - The zip's path.
@param name - The file's name in the zip.
@returns Its bytes, inflated when it's deflated. A read that fails, or a deflated stream that's corrupt, ends the stream with an error.
@throws A {@link RangeError} when the file isn't a zip this reader reads, holds no file of that name, or holds it compressed some other way than storing or deflating, or in zip64 records.
*/
export async function zipEntry(zip: string, name: string): Promise<Readable> {
	const { method, start, length } = await located(zip, name);
	const bytes = createReadStream(zip, { start, end: start + length - 1 });
	if (method === 0) {
		return bytes;
	}
	const inflate = createInflateRaw();
	// The pipeline destroys the inflated stream with any error, from reading or inflating, which its
	// reader then sees, so the pipeline's own callback has nothing more to do.
	pipeline(bytes, inflate, (_error) => {
		// Seen by the inflated stream's reader.
	});
	return inflate;
}
