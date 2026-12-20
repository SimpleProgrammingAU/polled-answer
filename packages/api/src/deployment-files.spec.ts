// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The files a deployment is made from, against the API they run. A setting is written in several of them, so one that changed alone would leave a setting that does nothing, or that nobody knows of.

import path from 'node:path';
import { parseEnv } from 'node:util';

import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { settingsFrom } from './settings.ts';

// Reads a file by its path from the repository's root.
function readAtRoot(name: string): string {
	return readText(path.resolve(import.meta.dirname, '../../..', name));
}

// The name of every variable the API reads, as reading them from an environment that notes each one finds.
function settingsRead(): Set<string> {
	const names = new Set<string>();
	settingsFrom(
		new Proxy<Record<string, string | undefined>>(
			{},
			{
				get: (_, name) => {
					names.add(String(name));
					return;
				},
			},
		),
	);
	return names;
}

// Each setting that compose.yml passes to the container, with the default it gives. It must be written as `NAME: ${NAME:-default}`, so that .env can change it, and blank means the default.
function settingsPassed(): Record<string, string> {
	const [, block = ''] =
		/^ {4}environment:\r?\n((?: {6}.*\r?\n)+)/mv.exec(readAtRoot('compose.yml')) ?? [];
	const lines = block.trimEnd().split(/\r?\n/v);
	return Object.fromEntries(
		lines.map((line) => {
			const setting = /^ {6}(?<name>[A-Z_]+): \$\{\k<name>:-(?<value>[^\}]+)\}$/v.exec(line);
			return [setting?.groups?.name ?? line, setting?.groups?.value ?? ''];
		}),
	);
}

describe('the settings', () => {
	const example = readAtRoot('.env.example');
	const described = parseEnv(example);

	it('are each in .env.example, and nothing else is', () => {
		expect(new Set(Object.keys(described))).toStrictEqual(settingsRead());
	});

	it('are each described in .env.example, by the comment above them', () => {
		const undescribed = example
			.split(/\r?\n\r?\n/v)
			.filter(
				(block) =>
					/^[A-Z_]+=/mv.test(block) && !/^(?:# .+\r?\n)+[A-Z_]+=.*\s*$/v.test(block),
			);
		expect(undescribed).toStrictEqual([]);
	});

	it('are each passed to the container by compose.yml, with the default .env.example gives', () => {
		expect(settingsPassed()).toStrictEqual({ ...described });
	});

	it.each(['packages/api/README.md', 'docs/deployment.md'])("are each in %s's table", (file) => {
		const rows = readAtRoot(file).matchAll(/^\| `(?<name>[A-Z_]+)` +\|/gmv);
		expect(new Set(rows.map(({ groups }) => groups?.name))).toStrictEqual(settingsRead());
	});

	it('have defaults in .env.example that the API can use', () => {
		expect(() => settingsFrom(described)).not.toThrow();
	});

	it("trust the range of compose.yml's network by default", () => {
		const ranges = readAtRoot('compose.yml').matchAll(/^ +- subnet: (?<range>\S+)$/gmv);
		const [range] = ranges.map(({ groups }) => groups?.range);
		expect(described.TRUSTED_PROXIES).toBe(range);
	});
});

describe('the image', () => {
	it('has the Node that the repository pins', () => {
		const images = readAtRoot('Dockerfile').matchAll(/^FROM (?<image>\S+)/gmv);
		const pinned = `node:${readAtRoot('.nvmrc').trim()}-alpine`;
		expect(new Set(images.map(({ groups }) => groups?.image))).toStrictEqual(new Set([pinned]));
	});
});
