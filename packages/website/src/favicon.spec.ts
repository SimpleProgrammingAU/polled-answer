// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Holds static/favicon.svg to the design system's colours. A picture can't read a token, so it has a copy of each.

// A key in the design system's tokens.json.
// cspell:ignore color

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, it } from 'vitest';

interface Tokens {
	readonly color: {
		readonly tokens: readonly {
			readonly name: string;
			readonly value: { readonly light: string };
		}[];
	};
}

const website = path.join(import.meta.dirname, '..');

it("draws the browser's icon in the light theme's brand and on-brand", () => {
	const { color } = JSON.parse(
		readFileSync(path.join(website, '../design-system/tokens.json'), 'utf8'),
	) as Tokens;
	const [brand, onBrand] = ['brand', 'on-brand'].map(
		(name) => color.tokens.find((token) => token.name === name)?.value.light,
	);
	const icon = readFileSync(path.join(website, 'static/favicon.svg'), 'utf8');
	const fills = icon
		.matchAll(/ fill="(?<fill>[^"]*)"/gv)
		.map((match) => match.groups?.fill)
		.toArray();
	expect(fills).toEqual([brand, onBrand, onBrand]);
});
