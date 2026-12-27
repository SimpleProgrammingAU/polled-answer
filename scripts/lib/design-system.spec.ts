// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
	artifactFiles,
	colourPairs,
	componentViolations,
	contrast,
	contrastViolations,
	designSystemDirectory,
	designSystemViolations,
	readTokens,
	stylesheetViolations,
	tokensStylesheet,
	tokenViolations,
	type Tokens,
} from './design-system.ts';
import { temporaryDirectory } from './temporary-repo.ts';

const root = path.resolve(import.meta.dirname, '../..');

// The least that a design system can hold, with every colour that the components' pairs name.
const pairColours = new Set(colourPairs.flatMap(({ front, behind }) => [front, behind]));
const dark = new Set(['ink', 'ink-soft', 'brand', 'error', 'warning', 'outline', 'rule', 'focus']);
const tokens: Tokens = {
	name: 'A system',
	color: {
		themes: [
			{ id: 'light', name: 'Light' },
			{ id: 'dark', name: 'Dark' },
		],
		tokens: [...pairColours].map((name) => {
			return {
				name,
				value: dark.has(name)
					? { light: '#000000', dark: '#ffffff' }
					: { light: '#ffffff', dark: '#000000' },
				usage: 'A colour.',
			};
		}),
	},
	type: {
		fonts: [
			{
				family: 'A font',
				file: 'fonts/a-font.woff2',
				weight: '400',
				style: 'normal',
				unicodeRange: 'U+20-7E',
			},
		],
		families: { sans: '"A font", sans-serif' },
		groups: [
			{
				name: 'Text',
				styles: [
					{
						name: 'body',
						fontSize: '1rem',
						lineHeight: 1.5,
						fontWeight: 400,
						usage: 'Text.',
					},
					{
						name: 'title',
						fontSize: '2rem',
						lineHeight: 1,
						fontWeight: 800,
						letterSpacing: '-0.02em',
						usage: 'Titles.',
					},
				],
			},
		],
	},
	spacing: {
		tokens: [{ name: 'space-1', value: '4px', usage: 'Between a label and its field.' }],
	},
};

const icon =
	'<svg viewBox="0 0 24 24">\n  <path d="M12 9v4" />\n  <path d="M12 17h.01" />\n</svg>\n';
const licence =
	'/* Copyright 2026 Sam Janda\nSPDX-License-Identifier: LicenseRef-Polled-Answer-Website */\n';
const text = ['size', 'line', 'weight'].flatMap((part) => [`body-${part}`, `title-${part}`]);
// Its stylesheet uses every token, as a design system's has to.
const everyToken = [...pairColours, 'font-sans', ...text, 'title-tracking']
	.map((name) => `var(--${name})`)
	.join(' ');
const css = `${licence}
.pa-page { --all: ${everyToken}; }
.pa-page .pa-icon { gap: var(--space-1); }
`;
const example = `<!-- @dsCard group="Page" height=90 -->
<!doctype html>
<html lang="en-AU">
	<head>
		<title>Thing</title>
		<link rel="stylesheet" href="../../tokens.css" />
		<link rel="stylesheet" href="../../components.css" />
	</head>
	<body class="pa-page">
		<svg class="pa-icon" data-icon="info" viewBox="0 0 24 24">
			<path
				d="M12 9v4"
			/>
			<path d="M12 17h.01" /></svg
		>
	</body>
</html>
`;
const coverPage = `<!-- @dsCard height=288 -->
<style>
	.cover { height: 288px; fill: var(--brand); }
</style>
<p class="cover">A system</p>
`;

// Writes that design system to a folder of its own, with some files changed, or left out when they're undefined.
async function designSystem(changes: Readonly<Record<string, string | undefined>> = {}) {
	const directory = temporaryDirectory();
	const files: Record<string, string | undefined> = {
		'tokens.json': JSON.stringify(tokens),
		'tokens.css': await tokensStylesheet(tokens),
		'components.css': css,
		'brand-book.md': '# A brand book\n\nHow it looks.\n',
		'fonts/a-font.woff2': 'A font',
		'icons/info.svg': icon,
		'components/Thing/README.md': '# Thing\n\nA thing, on `pa-page`.\n',
		'components/Thing/example.html': example,
		'components/Cover/example.html': coverPage,
		'components/.DS_Store': '',
		...changes,
	};
	for (const [name, text] of Object.entries(files)) {
		if (text === undefined) {
			continue;
		}

		const file = path.join(directory, designSystemDirectory, name);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, text);
	}
	return directory;
}

// A file's text, as Git for Windows can write it.
function windows(text: string): string {
	return text.replaceAll('\n', '\r\n');
}

// Those tokens, with one colour's value changed.
function withColour(name: string, value: Tokens['color']['tokens'][number]['value']): Tokens {
	const changed = tokens.color.tokens.map((token) =>
		token.name === name ? { ...token, value } : token,
	);
	return { ...tokens, color: { ...tokens.color, tokens: changed } };
}

describe('tokensStylesheet', () => {
	it('gives each theme its colours, and follows the device until a page chooses one', async () => {
		const sheet = await tokensStylesheet(tokens);
		expect(sheet).toMatch(/^\/\* A system — generated from tokens\.json \*\/\n/v);
		expect(sheet).toMatch(/:root,\n\[data-theme='light'\] \{[^\}]*--ink: #000000;/v);
		expect(sheet).toMatch(/\n\[data-theme='dark'\] \{[^\}]*--ink: #ffffff;/v);
		expect(sheet).toMatch(
			/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\) \{[^\}]*--ink: #ffffff;/v,
		);
	});

	it('writes the fonts, the text styles and the other tokens once', async () => {
		const sheet = await tokensStylesheet(tokens);
		expect(sheet).toContain("src: url('fonts/a-font.woff2') format('woff2');");
		expect(sheet.slice(sheet.lastIndexOf(':root {'))).toBe(`:root {
	--font-sans: 'A font', sans-serif;
	--body-size: 1rem;
	--body-line: 1.5;
	--body-weight: 400;
	--title-size: 2rem;
	--title-line: 1;
	--title-weight: 800;
	--title-tracking: -0.02em;
	--space-1: 4px;
}
`);
	});

	it('writes a colour that is another as that one', async () => {
		const sheet = await tokensStylesheet(withColour('rule', '{ink}'));
		expect(sheet.match(/--rule: var\(--ink\);/gv)).toHaveLength(3);
	});

	it('has no rule for the device when there is no dark theme', async () => {
		const themes = tokens.color.themes.slice(0, 1);
		const sheet = await tokensStylesheet({ ...tokens, color: { ...tokens.color, themes } });
		expect(sheet).not.toContain('@media');
	});
});

describe('contrast', () => {
	it.each([
		['#ffffff', '#000000', 21],
		['#000000', '#ffffff', 21],
		['#777777', '#777777', 1],
		// The lightest grey that text on white can be, which WCAG's readers know well.
		['#767676', '#ffffff', 4.54],
	])('is right for %s and %s', (first, second, ratio) => {
		expect(contrast(first, second)).toBeCloseTo(ratio, 2);
	});
});

describe('tokenViolations', () => {
	it('accepts tokens that are whole', () => {
		expect(tokenViolations(tokens)).toEqual([]);
		expect(tokenViolations(withColour('rule', '{ink}'))).toEqual([]);
	});

	it.each([
		[
			'a colour with no value in a theme',
			withColour('ink', { light: '#000000' }),
			'ink has no value in the dark theme.',
		],
		[
			'a colour that is not in hex',
			withColour('ink', { light: 'black', dark: '#ffffff' }),
			"ink is black, which isn't # and six lower-case hex digits.",
		],
		[
			'an alias of nothing',
			withColour('rule', { light: '{line}', dark: '#ffffff' }),
			"rule is {line}, which isn't a colour with a value of its own.",
		],
		[
			'an alias of itself',
			withColour('rule', { light: '{rule}', dark: '#ffffff' }),
			"rule is {rule}, which isn't a colour with a value of its own.",
		],
		[
			'a name used twice',
			{
				...tokens,
				radius: { tokens: [{ name: 'space-1', value: '4px', usage: 'Corners.' }] },
			},
			'Two tokens give --space-1 a value.',
		],
		[
			"a name that is one of a text style's",
			{
				...tokens,
				size: { tokens: [{ name: 'body-size', value: '4px', usage: 'A body.' }] },
			},
			'Two tokens give --body-size a value.',
		],
		[
			'no usage',
			{ ...tokens, radius: { tokens: [{ name: 'radius', value: '4px', usage: '' }] } },
			"radius doesn't say what it's for.",
		],
	])('rejects %s', (_, wrong, message) => {
		expect(tokenViolations(wrong)).toEqual([message]);
	});
});

describe('contrastViolations', () => {
	it('names each pair that is too close, in each theme', () => {
		const close = withColour('ink-soft', { light: '#999999', dark: '#ffffff' });
		expect(
			contrastViolations(close, [{ front: 'ink-soft', behind: 'ground', least: 4.5 }]),
		).toEqual(['ink-soft on ground has a contrast of 2.85 in the light theme, and needs 4.5.']);
	});

	it('follows an alias to its colour', () => {
		const alike = withColour('rule', '{ground}');
		expect(contrastViolations(alike, [{ front: 'rule', behind: 'ground', least: 3 }])).toEqual([
			'rule on ground has a contrast of 1.00 in the light theme, and needs 3.',
			'rule on ground has a contrast of 1.00 in the dark theme, and needs 3.',
		]);
	});

	it('refuses a pair with a colour that there is none of', () => {
		expect(() =>
			contrastViolations(tokens, [{ front: 'puce', behind: 'ground', least: 3 }]),
		).toThrow(new RangeError('tokens.json has no colour named puce.'));
	});
});

describe('stylesheetViolations', () => {
	it('accepts tokens, sizes that follow the text, and a width that a media query asks about', () => {
		const sheet = `/* #fff, 12px */
			@media (min-width: 800px) { .a { gap: calc(var(--space-1) * 2); width: 50%; margin: 1em 0; } }`;
		expect(stylesheetViolations('a.css', sheet, tokens)).toEqual([]);
	});

	it.each([
		['var(--space-0)', "a.css uses --space-0, which tokens.json doesn't have."],
		['#fff', 'a.css writes #fff, where a token belongs.'],
		['rgb(0 0 0 / 50%)', 'a.css writes rgb(0 0 0 / 50%), where a token belongs.'],
		['12px', 'a.css writes 12px, where a token belongs.'],
		['.5rem', 'a.css writes .5rem, where a token belongs.'],
	])('rejects %s, and says so once', (value, message) => {
		const sheet = `.a { b: ${value}; c: ${value}; }`;
		expect(stylesheetViolations('a.css', sheet, tokens)).toEqual([message]);
	});
});

describe('componentViolations', () => {
	it.each<[string, Record<string, string | undefined>, string[]]>([
		['nothing wrong', {}, []],
		[
			'a component with no guidelines',
			{ 'components/Thing/README.md': undefined },
			['components/Thing has no README.md.'],
		],
		[
			'guidelines under another name',
			{ 'components/Thing/README.md': '# A thing\n' },
			['components/Thing/README.md doesn\'t start with "# Thing".'],
		],
		[
			'guidelines that name a class there is none of',
			{ 'components/Thing/README.md': '# Thing\n\nUse `pa-thing`, or `pa-page`.\n' },
			["components/Thing/README.md names pa-thing, which components.css doesn't have."],
		],
		[
			'nothing wrong with a component in Svelte',
			{
				'components/Thing/README.md': '# Thing\n\nA thing that\nholds things.\n\nMore.\n',
				'components/Thing/Thing.svelte':
					'<!--\n@component\nA thing that holds\nthings.\n-->\n<p>A thing</p>\n',
				'components/Thing/Thing.stories.svelte': '',
			},
			[],
		],
		[
			'a component in Svelte with no stories, and no description',
			{ 'components/Thing/Thing.svelte': '<p>A thing</p>\n' },
			[
				'components/Thing is in Svelte, and has no Thing.stories.svelte.',
				"components/Thing/Thing.svelte needs a @component comment that says what its README.md's first paragraph does.",
			],
		],
		[
			'a component in Svelte whose description is unlike its guidelines',
			{
				'components/Thing/README.md': '# Thing\n\nA thing that holds things.\n',
				'components/Thing/Thing.svelte': '<!--\n@component\nA box.\n-->\n<p>A thing</p>\n',
				'components/Thing/Thing.stories.svelte': '',
			},
			[
				"components/Thing/Thing.svelte needs a @component comment that says what its README.md's first paragraph does.",
			],
		],
		[
			'a component in Svelte with no guidelines to compare its description with',
			{
				'components/Thing/README.md': undefined,
				'components/Thing/Thing.svelte': '<!--\n@component\nA box.\n-->\n<p>A thing</p>\n',
				'components/Thing/Thing.stories.svelte': '',
			},
			[
				'components/Thing has no README.md.',
				"components/Thing/Thing.svelte needs a @component comment that says what its README.md's first paragraph does.",
			],
		],
		[
			'a component with no example',
			{ 'components/Other/README.md': '# Other\n' },
			['components/Other has no example.html.'],
		],
		[
			'a name with a hyphen',
			{
				'components/other-thing/README.md': '# other-thing\n',
				'components/other-thing/example.html': example,
			},
			["components/other-thing isn't a name such as TextField, in letters and digits."],
		],
		[
			"an example that doesn't say its group",
			{ 'components/Thing/example.html': example.replace(' group="Page"', '') },
			["components/Thing/example.html doesn't start with its @dsCard comment."],
		],
		[
			'an example with a class there is none of',
			{
				'components/Thing/example.html': example.replace(
					'"pa-page"',
					'"pa-page pa-thing js"',
				),
			},
			["components/Thing/example.html uses pa-thing, which components.css doesn't have."],
		],
		[
			'a class that no example shows',
			{ 'components.css': `${css}.pa-page .pa-thing { gap: 0; }\n` },
			['components.css has pa-thing, which no example shows.'],
		],
		[
			'an icon there is none of',
			{ 'components/Thing/example.html': example.replace('"info"', '"cross"') },
			["components/Thing/example.html has an icon named cross, which isn't in icons/."],
		],
		[
			'an icon drawn differently',
			{ 'components/Thing/example.html': example.replace('M12 9v4', 'M12 9v5') },
			['components/Thing/example.html draws info differently from icons/info.svg.'],
		],
		[
			'an icon with nothing in its file',
			{ 'icons/info.svg': '' },
			['components/Thing/example.html draws info differently from icons/info.svg.'],
		],
		[
			'a colour of its own on the cover',
			{ 'components/Cover/example.html': coverPage.replace('var(--brand)', '#ff0000') },
			['components/Cover/example.html writes #ff0000, where a token belongs.'],
		],
		[
			'a cover in a group',
			{ 'components/Cover/example.html': example },
			["components/Cover/example.html doesn't start with its @dsCard comment."],
		],
	])('finds %s', async (_, changes, messages) => {
		expect(componentViolations(await designSystem(changes), tokens)).toEqual(messages);
	});
});

describe('designSystemViolations', () => {
	it('finds nothing wrong with the design system', async () => {
		expect(await designSystemViolations(root)).toEqual([]);
	});

	it('finds nothing wrong when Git has written its line endings as Windows does', async () => {
		const changes = {
			'tokens.css': windows(await tokensStylesheet(tokens)),
			'components.css': windows(css),
			'components/Thing/README.md': windows('# Thing\n\nA thing.\n'),
			'components/Thing/example.html': windows(example),
			'components/Cover/example.html': windows(coverPage),
		};
		expect(await designSystemViolations(await designSystem(changes))).toEqual([]);
	});

	it("says only what's wrong with the tokens while something is", async () => {
		const changed = JSON.stringify(withColour('ink', { light: '#000000' }));
		expect(
			await designSystemViolations(await designSystem({ 'tokens.json': changed })),
		).toEqual(['ink has no value in the dark theme.']);
	});

	it.each<[string, Record<string, string | undefined>, string]>([
		[
			'a tokens.css that is out of date',
			{ 'tokens.css': ':root {}' },
			"tokens.css isn't what tokens.json gives. Run pnpm gen:design-system.",
		],
		[
			'no tokens.css',
			{ 'tokens.css': undefined },
			"tokens.css isn't what tokens.json gives. Run pnpm gen:design-system.",
		],
		[
			'no file for a font',
			{ 'fonts/a-font.woff2': undefined },
			"tokens.json has a font at fonts/a-font.woff2, which isn't there.",
		],
		[
			'a stylesheet with a size of its own',
			{ 'components.css': `${css}.pa-page { gap: 12px; }` },
			'components.css writes 12px, where a token belongs.',
		],
		[
			'a stylesheet without a header',
			{ 'components.css': css.replace(licence, '') },
			"components.css doesn't have the header of the licence it's under.",
		],
		[
			"a stylesheet with another licence's header",
			{ 'components.css': css.replace('LicenseRef-Polled-Answer-Website', 'Apache-2.0') },
			"components.css doesn't have the header of the licence it's under.",
		],
		[
			'a token that only a comment names',
			{ 'components.css': css.replace('gap: var(--space-1);', '/* var(--space-1) */') },
			'components.css never uses --space-1, which tokens.json has.',
		],
		[
			'part of a text style that nothing uses',
			{ 'components.css': css.replace('var(--title-tracking)', '') },
			'components.css never uses --title-tracking, which tokens.json has.',
		],
	])('finds %s', async (_, changes, message) => {
		expect(await designSystemViolations(await designSystem(changes))).toEqual([message]);
	});
});

describe('artifactFiles', () => {
	it("holds the package's files, under the names that claude.ai gives them", async () => {
		const directory = await designSystem();
		const files = artifactFiles(directory);
		expect(
			files
				.keys()
				.toArray()
				.toSorted((a, b) => a.localeCompare(b)),
		).toEqual([
			'project/components/bundle.css',
			'project/components/Cover/preview.html',
			'project/components/Thing/preview.html',
			'project/components/Thing/README.md',
			'project/fonts/a-font.woff2',
			'project/README.md',
			'project/tokens.css',
			'project/tokens.json',
		]);
		expect(files.get('project/tokens.css')).toBe(await tokensStylesheet(tokens));
		expect(files.get('project/fonts/a-font.woff2')).toEqual(Buffer.from('A font'));
	});

	it("adds what claude.ai's page leaves out of its examples to the components' stylesheet", async () => {
		const files = artifactFiles(await designSystem());
		expect(files.get('project/components/bundle.css')).toBe(`${css}
/* claude.ai's page leaves two things out of its examples: the type, which is written here from tokens.json, and their ground. */

:root {
	--body-size: 1rem;
	--body-line: 1.5;
	--body-weight: 400;
	--title-size: 2rem;
	--title-line: 1;
	--title-weight: 800;
	--title-tracking: -0.02em;
}

.pa-page {
	background: var(--ground) !important;
}
`);
	});

	it('leaves out what claude.ai adds: the titles, and the links to the stylesheets', async () => {
		const files = artifactFiles(await designSystem());
		expect(files.get('project/README.md')).toBe('How it looks.\n');
		expect(files.get('project/components/Thing/README.md')).toBe('A thing, on `pa-page`.\n');
		expect(files.get('project/components/Thing/preview.html')).toBe(
			example.replaceAll(/\t\t<link[^>]*>\n/gv, ''),
		);
	});

	it('can be made from the design system itself', () => {
		const files = artifactFiles(root);
		const { color } = readTokens(root);
		expect(color.themes.map(({ id }) => id)).toEqual(['light', 'dark']);
		expect(files.get('project/components/Cover/preview.html')).not.toContain('stylesheet');
	});
});
