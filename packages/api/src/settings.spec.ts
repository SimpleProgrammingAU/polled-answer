// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';
import { parseEnv } from 'node:util';

import { describe, expect, it } from 'vitest';

import { readText } from '../../../scripts/lib/workspace.ts';
import { settingsFrom } from './settings.ts';

describe('settingsFrom', () => {
	it('has a default for every setting', () => {
		expect(settingsFrom({})).toStrictEqual({ port: 3000, trustProxy: false });
	});

	it('reads each setting', () => {
		const environment = { PORT: '8080', TRUSTED_PROXIES: '10.213.77.0/24' };
		expect(settingsFrom(environment)).toStrictEqual({
			port: 8080,
			trustProxy: ['10.213.77.0/24'],
		});
	});

	it.each([{ PORT: 'http' }, { TRUSTED_PROXIES: 'nginx' }])('refuses %o', (environment) => {
		expect(() => settingsFrom(environment)).toThrow(RangeError);
	});
});

// A file at the repository's root, which a deployment is made from.
function atRoot(name: string): string {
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
		/^ {4}environment:\r?\n((?: {6}.*\r?\n)+)/mv.exec(atRoot('compose.yml')) ?? [];
	const lines = block.trimEnd().split(/\r?\n/v);
	return Object.fromEntries(
		lines.map((line) => {
			const setting = /^ {6}(?<name>[A-Z_]+): \$\{\k<name>:-(?<value>[^\}]+)\}$/v.exec(line);
			return [setting?.groups?.name ?? line, setting?.groups?.value ?? ''];
		}),
	);
}

// What an operator sets is written in four places, so one that changes alone would leave a setting that does nothing, or that nobody knows of.
describe('the settings', () => {
	const example = atRoot('.env.example');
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

	it("are each in the README's table", () => {
		const rows = atRoot('packages/api/README.md').matchAll(/^\| `(?<name>[A-Z_]+)` +\|/gmv);
		expect(new Set(rows.map(({ groups }) => groups?.name))).toStrictEqual(settingsRead());
	});

	it('have defaults in .env.example that the API can use', () => {
		expect(() => settingsFrom(described)).not.toThrow();
	});
});

describe('the image', () => {
	it('has the Node that the repository pins', () => {
		const images = atRoot('Dockerfile').matchAll(/^FROM (?<image>\S+)/gmv);
		const pinned = `node:${atRoot('.nvmrc').trim()}-alpine`;
		expect(new Set(images.map(({ groups }) => groups?.image))).toStrictEqual(new Set([pinned]));
	});
});
