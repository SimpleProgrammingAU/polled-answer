// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The golden datasets' files: reading the Files tables, and fetching, caching and checking a file, against a local server that stands in for a source. A file whose size or SHA-256 differs fails, whether it was fetched or found in the cache (KAN-477's second acceptance criterion).

// Vitest's name.
// cspell:ignore unstub

import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';

import { cacheFolder, goldenFile, goldenFileOf, goldenFilesIn } from './files.ts';

const content = 'Each line a ballot.\n';
const changed = content.replace('Each', 'Some');
const sha256 = createHash('sha256').update(content).digest('hex');
const bytes = Buffer.byteLength(content);
const dataset = 'test-election-2026';

// What the server answers at each path.
const answers: Readonly<Record<string, (response: ServerResponse) => void>> = {
	'/good.txt': (response) => response.end(content),
	'/changed.txt': (response) => response.end(changed),
	'/longer.txt': (response) => response.end(content.repeat(3)),
	'/refused.txt': (response) => {
		response.statusCode = 403;
		response.end('Forbidden');
	},
	'/empty.txt': (response) => {
		response.statusCode = 204;
		response.end();
	},
};

const requests: string[] = [];

const server = createServer((request, response) => {
	requests.push(request.url ?? '');
	const answer = answers[request.url ?? ''];
	if (answer === undefined) {
		response.statusCode = 404;
		response.end();
		return;
	}
	answer(response);
});

beforeAll(async () => {
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});

afterAll(async () => {
	await new Promise((resolve) => server.close(resolve));
});

function origin(): string {
	return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

function hashOf(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

// A Files row for a file at this path on the server.
function row(name: string, at: string, size = bytes): string {
	return `| [\`${name}\`](${origin()}${at}), the ballots | ${size.toLocaleString('en')} | \`${sha256}\` |`;
}

// A golden datasets' page with one golden dataset, whose Files table has these rows.
function page(...rows: string[]): string {
	return [
		'# Golden datasets',
		'',
		'## Test election, 2026',
		'',
		'**Source.** A test.',
		'',
		'**Files.**',
		'',
		'| File | Bytes | SHA-256 |',
		'| ---- | ----: | ------- |',
		...rows,
		'',
		'**Ballots.** Some.',
	].join('\n');
}

// A cache folder, removed when the test ends.
function cache(): string {
	const folder = mkdtempSync(path.join(tmpdir(), 'golden-'));
	onTestFinished(() => {
		rmSync(folder, { recursive: true, force: true });
	});
	return folder;
}

// The test election's file, from this cache folder, with this page.
async function inCache(folder: string, name: string, text: string): Promise<string> {
	return goldenFile(dataset, name, { cache: folder, page: text });
}

describe('goldenFilesIn', () => {
	it("reads each golden dataset's Files tables, by the id GitHub gives its heading", () => {
		const text = [
			'## Burlington mayoral election, 2009',
			'',
			"**Source.** A table here isn't a Files table:",
			'',
			`| [\`source.txt\`](https://example.com/source.txt) | 1 | \`${'0'.repeat(64)}\` |`,
			'',
			'**Files.**',
			'',
			'| File | Bytes | SHA-256 |',
			'| ---- | ----: | ------- |',
			`| [\`a.toi\`](https://example.com/a.toi), the ballots | 4,997 | \`${'a'.repeat(64)}\` |`,
			'',
			'The official count is in a second table.',
			'',
			`| [\`b.zip\`](https://example.com/b.zip) | 112,180 | \`${'b'.repeat(64)}\` |`,
			'',
			'**Ballots.** 8,976.',
			'',
			'## Glasgow City Council election, Govan, 2007',
			'',
			'**Files.**',
			'',
			`| [\`c.soi\`](https://example.com/c.soi) | 34,120 | \`${'c'.repeat(64)}\` |`,
		].join('\n');
		expect(Object.fromEntries(goldenFilesIn(text))).toStrictEqual({
			'burlington-mayoral-election-2009': [
				{
					name: 'a.toi',
					url: 'https://example.com/a.toi',
					bytes: 4997,
					sha256: 'a'.repeat(64),
				},
				{
					name: 'b.zip',
					url: 'https://example.com/b.zip',
					bytes: 112_180,
					sha256: 'b'.repeat(64),
				},
			],
			'glasgow-city-council-election-govan-2007': [
				{
					name: 'c.soi',
					url: 'https://example.com/c.soi',
					bytes: 34_120,
					sha256: 'c'.repeat(64),
				},
			],
		});
	});

	it('reads no file before the first golden dataset', () => {
		const text = `**Files.**\n\n${row('early.txt', '/good.txt')}`;
		expect(goldenFilesIn(text).size).toBe(0);
	});
});

describe('goldenFileOf', () => {
	it('finds a file in docs/methods/datasets.md', () => {
		expect(
			goldenFileOf('debian-project-leader-election-2006', 'vote_002_tally.txt'),
		).toStrictEqual({
			name: 'vote_002_tally.txt',
			url: 'https://www.debian.org/vote/2006/vote_002_tally.txt',
			bytes: 20_754,
			sha256: '69d46f782c74c330cac37649b0caadfbf44dfe935956cae060268c687c554637',
		});
	});

	it('refuses a golden dataset the page lacks, or a file it lacks', () => {
		expect(() => goldenFileOf('no-such-election', 'a.txt', page())).toThrow(
			'docs/methods/datasets.md has no golden dataset "no-such-election".',
		);
		expect(() => goldenFileOf(dataset, 'a.txt', page())).toThrow(
			'docs/methods/datasets.md lists no file "a.txt" for "test-election-2026".',
		);
	});
});

describe('cacheFolder', () => {
	it('takes the folder POLLED_ANSWER_GOLDEN_DATASETS names', () => {
		const environment = {
			POLLED_ANSWER_GOLDEN_DATASETS: '/data/golden',
			XDG_CACHE_HOME: '/cache',
		};
		expect(cacheFolder(environment)).toBe(path.resolve('/data/golden'));
	});

	it("otherwise takes the user's cache", () => {
		const environment = { POLLED_ANSWER_GOLDEN_DATASETS: '', XDG_CACHE_HOME: '/cache' };
		expect(cacheFolder(environment)).toBe(path.resolve('/cache/polled-answer/golden-datasets'));
		const home = path.join(homedir(), '.cache', 'polled-answer', 'golden-datasets');
		expect(cacheFolder({ XDG_CACHE_HOME: '' })).toBe(home);
		expect(cacheFolder()).toBe(cacheFolder(process.env));
	});
});

describe('goldenFile', () => {
	it('fetches a file into the cache once, and reads it from there afterwards', async () => {
		const folder = cache();
		const text = page(row('good.txt', '/good.txt'));
		const saved = await inCache(folder, 'good.txt', text);
		expect(saved).toBe(path.join(folder, dataset, 'good.txt'));
		expect(readFileSync(saved, 'utf8')).toBe(content);
		const before = requests.length;
		await expect(inCache(folder, 'good.txt', text)).resolves.toBe(saved);
		expect(requests.length).toBe(before);
	});

	it('keeps it in the folder that POLLED_ANSWER_GOLDEN_DATASETS names, when no other is given', async () => {
		const folder = cache();
		vi.stubEnv('POLLED_ANSWER_GOLDEN_DATASETS', folder);
		onTestFinished(() => {
			vi.unstubAllEnvs();
		});
		const text = page(row('good.txt', '/good.txt'));
		const saved = await goldenFile(dataset, 'good.txt', { page: text });
		expect(saved).toBe(path.join(folder, dataset, 'good.txt'));
	});

	it('takes a file saved in the cache by hand, when it passes its check', async () => {
		const folder = cache();
		mkdirSync(path.join(folder, dataset));
		const saved = path.join(folder, dataset, 'by-hand.txt');
		writeFileSync(saved, content);
		const before = requests.length;
		const text = page(row('by-hand.txt', '/missing.txt'));
		await expect(inCache(folder, 'by-hand.txt', text)).resolves.toBe(saved);
		expect(requests.length).toBe(before);
	});

	it.each([
		['a byte changed', content.replace('line', 'LINE')],
		['its size changed', `${content}\n`],
	])('fails on a cached file with %s, and leaves it in place', async (_change, altered) => {
		const folder = cache();
		const text = page(row('good.txt', '/good.txt'));
		const saved = await inCache(folder, 'good.txt', text);
		writeFileSync(saved, altered);
		const found = `It has ${String(Buffer.byteLength(altered))} bytes and SHA-256 ${hashOf(altered)}`;
		await expect(inCache(folder, 'good.txt', text)).rejects.toThrow(
			`${saved} isn't the file the golden dataset holds. ${found}, where docs/methods/datasets.md gives ${String(bytes)} bytes and ${sha256}. A golden dataset's files never change, so check where it came from, then remove it to fetch it again.`,
		);
		expect(readFileSync(saved, 'utf8')).toBe(altered);
	});

	it('keeps nothing from a source that sends a different file', async () => {
		const folder = cache();
		const text = page(row('changed.txt', '/changed.txt'));
		await expect(inCache(folder, 'changed.txt', text)).rejects.toThrow(
			`${origin()}/changed.txt sent a different changed.txt from the one the golden dataset holds, so it wasn't kept. It has ${String(bytes)} bytes and SHA-256 ${hashOf(changed)}, where docs/methods/datasets.md gives ${String(bytes)} bytes and ${sha256}.`,
		);
		expect(readdirSync(path.join(folder, dataset))).toStrictEqual([]);
	});

	it('stops reading a source that sends more bytes than the file has', async () => {
		const folder = cache();
		const text = page(row('longer.txt', '/longer.txt', 30));
		await expect(inCache(folder, 'longer.txt', text)).rejects.toThrow(
			`${origin()}/longer.txt sent more than the 30 bytes of longer.txt.`,
		);
		expect(readdirSync(path.join(folder, dataset))).toStrictEqual([]);
	});

	it.each([
		['refuses it', '/refused.txt', 403],
		['sends nothing', '/empty.txt', 204],
	])('says where to save a file by hand when its source %s', async (_answer, at, status) => {
		const folder = cache();
		const text = page(row('a.txt', at));
		await expect(inCache(folder, 'a.txt', text)).rejects.toThrow(
			`${origin()}${at} answered HTTP ${String(status)}, so a.txt isn't in ${path.join(folder, dataset)}. Some sources refuse some networks, such as a VPN's, or a request repeated soon after another. Try again later or from another network, or save the file there by hand.`,
		);
		expect(existsSync(path.join(folder, dataset))).toBe(false);
	});

	it("says where to save a file by hand when its source can't be reached", async () => {
		const folder = cache();
		const closed = createServer();
		await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
		const { port } = closed.address() as AddressInfo;
		await new Promise((resolve) => closed.close(resolve));
		const url = `http://127.0.0.1:${String(port)}/a.txt`;
		const text = page(`| [\`a.txt\`](${url}) | ${String(bytes)} | \`${sha256}\` |`);
		await expect(inCache(folder, 'a.txt', text)).rejects.toThrow(
			`Fetching ${url} failed, so a.txt isn't in ${path.join(folder, dataset)}. Save it there by hand, or try again later.`,
		);
	});
});
