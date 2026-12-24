// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Makes small zips for the tests that read one, by hand, as APPNOTE.TXT lays them out, or broken in one way.

import { deflateRawSync } from 'node:zlib';

/** A file in a zip. */
export interface Member {
	/** Its name. */
	readonly name: string;
	/** What it holds. */
	readonly data: Buffer;
	/** 0 to store it, 8 to deflate it, as it is unless it says, or another method, which the zip claims but doesn't use. */
	readonly method?: number;
}

/** Changes to make to a zip's records, to break it. */
export interface Breakage {
	/** The central directory's offset, as the end record gives it. */
	readonly directoryOffset?: number;
	/** The first entry's local header offset, as the central directory gives it. */
	readonly localOffset?: number;
	/** How many entries the end record says there are. */
	readonly count?: number;
	/** The end record's comment. */
	readonly comment?: string;
}

/**
Makes a zip, each of its files with a local header, its data and a central directory entry.
@param members - Its files, in order.
@param breakage - What to change in its records, if anything.
@returns The zip.
*/
export function zipOf(members: readonly Member[], breakage: Breakage = {}): Buffer {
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
