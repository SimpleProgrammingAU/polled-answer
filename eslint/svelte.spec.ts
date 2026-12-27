// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

import { lintingOnly } from './linting-only.ts';

const root = path.resolve(import.meta.dirname, '..');

// Only the rules whose Svelte settings eslint/svelte.ts chooses, none of which needs type information,
// so the fixtures can be linted at paths no tsconfig includes.
const checked: ReadonlySet<string> = new Set([
	'jsdoc/require-jsdoc',
	'no-restricted-syntax',
	'svelte/no-inline-styles',
	'svelte/require-each-key',
	'unicorn/filename-case',
	'unicorn/name-replacements',
]);
const eslint = new ESLint(lintingOnly(({ ruleId }) => checked.has(ruleId)));

async function ruleIds(
	text: string,
	file = 'packages/design-system/components/Fixture/Fixture.svelte',
): Promise<(string | null)[]> {
	const [result] = await eslint.lintText(text, { filePath: path.join(root, file) });
	return result?.messages.map(({ ruleId }) => ruleId) ?? [];
}

function script(...lines: string[]): string {
	return ['<script lang="ts">', ...lines, '</script>', ''].join('\n');
}

describe('a component', () => {
	it('declares its props in an interface, with a doc comment on each', async () => {
		const text = script(
			'interface Props {',
			'	/** Where the link goes. */',
			'	readonly href: string;',
			'	/** Called when it is followed. */',
			'	onchange?(): void;',
			'}',
			'const { href, onchange }: Props = $props();',
		);
		expect(await ruleIds(text)).toEqual([]);
	});

	it('has a doc comment on every prop', async () => {
		const text = script(
			'interface Props {',
			'	readonly href: string;',
			'	onchange?(): void;',
			'}',
			'const { href, onchange }: Props = $props();',
		);
		expect(await ruleIds(text)).toEqual(['jsdoc/require-jsdoc', 'jsdoc/require-jsdoc']);
	});

	it.each([
		['no type', 'const { href } = $props();'],
		['a type of their own', 'const { href }: { href: string } = $props();'],
		['another name', 'const { href }: LinkProps = $props();'],
	])('may not have props with %s', async (_description, line) => {
		expect(await ruleIds(script(line))).toContain('no-restricted-syntax');
	});

	it('has no styles of its own', async () => {
		expect(await ruleIds('<p>Text.</p>\n<style>\n\tp { margin: 0; }\n</style>\n')).toEqual([
			'no-restricted-syntax',
		]);
		expect(await ruleIds('<p style="margin: 0">Text.</p>\n')).toEqual([
			'svelte/no-inline-styles',
		]);
		expect(await ruleIds('<p style:margin="0">Text.</p>\n')).toEqual([
			'svelte/no-inline-styles',
		]);
	});

	it("follows eslint-plugin-svelte's recommended rules", async () => {
		expect(await ruleIds('{#each [1, 2] as n}<p>{n}</p>{/each}\n')).toEqual([
			'svelte/require-each-key',
		]);
	});
});

describe("a Svelte file's name", () => {
	it.each([
		['packages/design-system/components/SiteFooter/SiteFooter.svelte', []],
		[
			'packages/design-system/components/SiteFooter/site-footer.svelte',
			['unicorn/filename-case'],
		],
		['packages/website/src/routes/+page.svelte', []],
		['packages/website/src/routes/voting-methods/+layout.svelte', []],
	])('in %s', async (file, expected) => {
		expect(await ruleIds('<p>Text.</p>\n', file)).toEqual(expected);
	});
});
