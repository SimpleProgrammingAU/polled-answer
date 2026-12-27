// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from 'vitest';

import { readGuidelines } from './guidelines.ts';

const readme = '# Thing\n\nA thing that\nholds things.\n\n- One.\n\n- Two.\n';
const guidelines = { description: 'A thing that\nholds things.', rest: '- One.\n\n- Two.\n' };

describe('readGuidelines', () => {
	it('reads the first paragraph apart from what follows it', () => {
		expect(readGuidelines(readme)).toEqual(guidelines);
	});

	it("reads a file with Windows's line endings, or a byte-order mark, the same way", () => {
		expect(readGuidelines(readme.replaceAll('\n', '\r\n'))).toEqual(guidelines);
		expect(readGuidelines(`${String.fromCodePoint(0xfe_ff)}${readme}`)).toEqual(guidelines);
	});

	it.each(['', '# Thing\n'])('gives empty parts for a file with only %j', (text) => {
		expect(readGuidelines(text)).toEqual({ description: '', rest: '' });
	});
});
