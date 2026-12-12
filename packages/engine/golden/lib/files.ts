// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// A golden dataset's files: where docs/methods/datasets.md says each one is, with its size and SHA-256, and the copy of it that the golden tests keep outside the repository, fetched from its source or saved there by hand, which is checked against that size and SHA-256 every time it's read.

import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { slug } from 'github-slugger';

/** One of a golden dataset's files, as its Files table in docs/methods/datasets.md gives it. */
export interface GoldenFile {
	/** The file's name. */
	readonly name: string;
	/** Where its source serves it. */
	readonly url: string;
	/** Its size, in bytes. */
	readonly bytes: number;
	/** Its SHA-256, as 64 lowercase hexadecimal digits. */
	readonly sha256: string;
}

/** The golden datasets' page. */
export const datasetsFile = path.resolve(
	import.meta.dirname,
	'..',
	'..',
	'..',
	'..',
	'docs',
	'methods',
	'datasets.md',
);

// A row of a Files table: the file's name, linked to its URL, then its size and its SHA-256.
const fileRow =
	/^\|\s*\[`(?<name>[^`]+)`\]\((?<url>[^\)\s]+)\)[^\|]*\|\s*(?<bytes>[\d,]+)\s*\|\s*`(?<sha256>[\da-f]{64})`\s*\|\s*$/v;

// The bold label that starts each part of a golden dataset's section.
const partLabel = /^\*\*(?<label>[^*]+)\.\*\*/v;

// The file a row of a Files table gives, if the line is one.
function fileIn(line: string): GoldenFile | undefined {
	const row: Readonly<Record<string, string | undefined>> | undefined =
		fileRow.exec(line)?.groups;
	if (row === undefined) {
		return undefined;
	}
	const { name, url, bytes, sha256 } = row;
	assert.ok(
		name !== undefined && url !== undefined && bytes !== undefined && sha256 !== undefined,
	);
	return { name, url, bytes: Number(bytes.replaceAll(',', '')), sha256 };
}

/**
Reads the golden datasets' page: each golden dataset's files, by its identifier, the id GitHub
gives its `##` heading, from the rows of the tables in its Files part.
@param page - The page's text.
@returns Each golden dataset's files, in the order its tables list them.
*/
export function goldenFilesIn(page: string): ReadonlyMap<string, readonly GoldenFile[]> {
	const datasets = new Map<string, GoldenFile[]>();
	let files: GoldenFile[] | undefined;
	let isInFiles = false;
	for (const line of page.split('\n')) {
		if (line.startsWith('## ')) {
			files = [];
			datasets.set(slug(line.slice(3).trim()), files);
			isInFiles = false;
			continue;
		}
		const label = partLabel.exec(line)?.groups?.label;
		if (label !== undefined) {
			isInFiles = label === 'Files';
		}
		const file = isInFiles ? fileIn(line) : undefined;
		if (file !== undefined) {
			files?.push(file);
		}
	}
	return datasets;
}

/**
Finds one of a golden dataset's files in docs/methods/datasets.md.
@param dataset - The golden dataset's identifier.
@param name - The file's name.
@param page - The golden datasets' page, read from the repository when it isn't given.
@returns Where it is, its size and its SHA-256.
@throws An {@link Error} when the page has no such golden dataset, or lists no such file for it.
*/
export function goldenFileOf(
	dataset: string,
	name: string,
	page = readFileSync(datasetsFile, 'utf8'),
): GoldenFile {
	const files = goldenFilesIn(page).get(dataset);
	if (files === undefined) {
		throw new Error(`docs/methods/datasets.md has no golden dataset "${dataset}".`);
	}
	const file = files.find((each) => each.name === name);
	if (file === undefined) {
		throw new Error(`docs/methods/datasets.md lists no file "${name}" for "${dataset}".`);
	}
	return file;
}

/**
Gives the folder that holds the golden datasets' files between runs: the one that
`POLLED_ANSWER_GOLDEN_DATASETS` names, or else `polled-answer/golden-datasets` in the user's cache,
`XDG_CACHE_HOME` or `~/.cache`.
@param environment - The environment's variables.
@returns The folder, which may not exist yet.
*/
export function cacheFolder(environment: NodeJS.ProcessEnv = process.env): string {
	const chosen = environment.POLLED_ANSWER_GOLDEN_DATASETS;
	if (chosen !== undefined && chosen !== '') {
		return path.resolve(chosen);
	}
	const cache = environment.XDG_CACHE_HOME;
	const base = cache !== undefined && cache !== '' ? cache : path.join(homedir(), '.cache');
	return path.resolve(base, 'polled-answer', 'golden-datasets');
}

// A file's size and SHA-256, as they turned out.
interface Measured {
	readonly bytes: number;
	readonly sha256: string;
}

// Counts and hashes the bytes that pass through it.
class Measure extends Transform {
	readonly #hash = createHash('sha256');
	bytes = 0;

	override _transform(chunk: Buffer, _encoding: BufferEncoding, done: () => void): void {
		this.bytes += chunk.length;
		this.#hash.update(chunk);
		this.push(chunk);
		done();
	}

	measured(): Measured {
		return { bytes: this.bytes, sha256: this.#hash.digest('hex') };
	}
}

// Somewhere to send bytes that are only measured.
function nowhere(): Writable {
	return new Writable({
		write(_chunk, _encoding, done): void {
			done();
		},
	});
}

async function measure(file: string): Promise<Measured> {
	const measuring = new Measure();
	await pipeline(createReadStream(file), measuring, nowhere());
	return measuring.measured();
}

function isDifferent(file: GoldenFile, measured: Measured): boolean {
	return measured.bytes !== file.bytes || measured.sha256 !== file.sha256;
}

function sizesAndHashes(file: GoldenFile, measured: Measured): string {
	return `It has ${String(measured.bytes)} bytes and SHA-256 ${measured.sha256}, where docs/methods/datasets.md gives ${String(file.bytes)} bytes and ${file.sha256}.`;
}

// Asks a file's source for it, with a plain request.
async function fetched(file: GoldenFile, folder: string): Promise<Response> {
	try {
		return await fetch(file.url);
	} catch (error) {
		throw new Error(
			`Fetching ${file.url} failed, so ${file.name} isn't in ${folder}. Save it there by hand, or try again later.`,
			{ cause: error },
		);
	}
}

// Writes what the source sends to a temporary file, measuring it as it arrives, and renames it into
// place once its size and SHA-256 are the ones the page gives. It stops reading once the source has
// sent more bytes than the file has.
async function saved(
	file: GoldenFile,
	body: ReadableStream<Uint8Array>,
	partial: string,
	destination: string,
): Promise<void> {
	const measuring = new Measure();
	const limit = new Transform({
		transform(chunk: Buffer, _encoding, done): void {
			const tooLong = new Error(
				`${file.url} sent more than the ${String(file.bytes)} bytes of ${file.name}.`,
			);
			done(measuring.bytes > file.bytes ? tooLong : undefined, chunk);
		},
	});
	await pipeline(Readable.fromWeb(body), measuring, limit, createWriteStream(partial));
	const measured = measuring.measured();
	if (isDifferent(file, measured)) {
		throw new Error(
			`${file.url} sent a different ${file.name} from the one the golden dataset holds, so it wasn't kept. ${sizesAndHashes(file, measured)}`,
		);
	}
	await rename(partial, destination);
}

// Fetches a file into the folder, through a temporary file that's removed unless it passes.
async function download(file: GoldenFile, folder: string, destination: string): Promise<void> {
	const response = await fetched(file, folder);
	if (!response.ok || response.body === null) {
		await response.body?.cancel();
		throw new Error(
			`${file.url} answered HTTP ${String(response.status)}, so ${file.name} isn't in ${folder}. Some sources refuse some networks, such as a VPN's, or a request repeated soon after another. Try again later or from another network, or save the file there by hand.`,
		);
	}
	await mkdir(folder, { recursive: true });
	const partial = path.join(folder, `.${file.name}.${randomUUID()}.part`);
	try {
		await saved(file, response.body, partial, destination);
	} finally {
		await rm(partial, { force: true });
	}
}

/**
Gives one of a golden dataset's files, from the cache folder, checked against the size and SHA-256
that docs/methods/datasets.md gives it. A file that isn't there is fetched from its source with a
plain request, into a temporary file that's renamed into place only once it passes. One that's
there but fails is left in place, and nothing fetches over it.
@param dataset - The golden dataset's identifier.
@param name - The file's name.
@param options - The cache folder, and the golden datasets' page, when they aren't the usual ones.
@returns The file's path.
@throws An {@link Error} when the page lists no such file, the cached file fails its check, its source refuses it or can't be reached, or the source sends a file that fails its check.
*/
export async function goldenFile(
	dataset: string,
	name: string,
	options: { readonly cache?: string; readonly page?: string } = {},
): Promise<string> {
	const file = goldenFileOf(dataset, name, options.page);
	const folder = path.join(options.cache ?? cacheFolder(), dataset);
	const cached = path.join(folder, name);
	if (!existsSync(cached)) {
		await download(file, folder, cached);
		return cached;
	}
	const measured = await measure(cached);
	if (isDifferent(file, measured)) {
		throw new Error(
			`${cached} isn't the file the golden dataset holds. ${sizesAndHashes(file, measured)} A golden dataset's files never change, so check where it came from, then remove it to fetch it again.`,
		);
	}
	return cached;
}
