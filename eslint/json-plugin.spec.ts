// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import published from '@eslint/json';
import { ESLint, Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { json } from './json-plugin.ts';

const root = path.resolve(import.meta.dirname, '..');

// The mark an editor can start a UTF-8 file with.
const byteOrderMark = String.fromCodePoint(0xfe_ff);

const message =
	'Parsing error: JSON that others read may not start with a byte-order mark, as this file does: parsers such as `JSON.parse` fail on one (RFC 8259, section 8.1). Save the file as UTF-8 without one.';

function lint(text: string, plugin: ESLint.Plugin): Linter.LintMessage[] {
	const linter = new Linter();
	return linter.verify(
		text,
		[
			{
				files: ['**/*.json'],
				plugins: { json: plugin },
				language: 'json/json',
				rules: published.configs.recommended.rules,
			},
		],
		'file.json',
	);
}

describe('the copy of @eslint/json', () => {
	it.each([
		['one byte-order mark', byteOrderMark],
		['two', byteOrderMark.repeat(2)],
	])('fails the parse of a file that starts with %s', (_description, start) => {
		expect(lint(`${start}{ "a": 1 }\n`, json)).toMatchObject([
			{ fatal: true, message, line: 1, column: 1 },
		]);
	});

	it.each([
		['JSON with nothing wrong', '{ "a": 1 }\n'],
		['a byte-order mark inside a string', `{ "a": "${byteOrderMark}" }\n`],
		['a key held twice', '{ "a": 1, "a": 2 }\n'],
		['text that is not JSON', '{ "a": }\n'],
	])('lints %s as the published plugin does', (_description, text) => {
		expect(lint(text, json)).toStrictEqual(lint(text, published));
	});

	it('brings itself, not the published plugin, in its recommended config', () => {
		expect(json.configs.recommended.plugins.json).toBe(json);
	});
});

// The repository's own config, imported for the same reason as in determinism.spec.ts.
describe('the JSON that others read', () => {
	const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: config });

	it.each([
		'docs/methods/references.json',
		'docs/methods/specs/plurality/1.json',
		'packages/schemas/trace/1.json',
		'packages/api/openapi.json',
		'packages/api/catalogue.json',
	])("can't start with a byte-order mark: %s", async (file) => {
		const results = await eslint.lintText(`${byteOrderMark}{ "a": 1 }\n`, {
			filePath: path.join(root, file),
		});
		expect(results.flatMap(({ messages }) => messages)).toMatchObject([
			{ fatal: true, message },
		]);
	});
});
