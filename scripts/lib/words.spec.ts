// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { unwrittenWords, wordsFile } from './words.ts';
import { readText } from './workspace.ts';

describe('unwrittenWords', () => {
	it('names each placeholder, and the line it is on', () => {
		const words = [
			'export const messages = {',
			"\tnoName: placeholder('Enter a name'),",
			"\tsameName: 'Two options have this name',",
			'\tnotAPlace: placeholder(',
			'\t\t(last: number) => `Up to ${String(last)}`,',
			'\t),',
			'};',
			"export const title = placeholder('What it does');",
		].join('\n');
		expect(unwrittenWords(words, [])).toEqual([
			`${wordsFile}:2: noName isn't written yet.`,
			`${wordsFile}:4: notAPlace isn't written yet.`,
			`${wordsFile}:8: something isn't written yet.`,
		]);
	});

	it("leaves out the function that marks them, and what's said about it", () => {
		const words = [
			'// What holds a place goes through placeholder().',
			'function placeholder<const Words>(words: Words): Words {',
			'function placeholder(words: string): string {',
		].join('\n');
		expect(unwrittenWords(words, [])).toEqual([]);
	});

	it('names each scenario without a scene', () => {
		const scenarios = [
			{ id: 'spoiler-effect' },
			{ id: 'centre-squeeze', scene: 'Nine friends pick a film.' },
		];
		expect(unwrittenWords('', scenarios)).toEqual([
			'docs/methods/scenarios/spoiler-effect.json has no scene.',
		]);
	});

	it("finds every placeholder in the website's own words", () => {
		const words = readText(path.resolve(import.meta.dirname, '../..', wordsFile));
		const marked = words
			.split(/\r?\n/v)
			.filter((line) => !line.startsWith('//') && line.includes('placeholder('));
		expect(unwrittenWords(words, [])).toHaveLength(marked.length);
	});
});
