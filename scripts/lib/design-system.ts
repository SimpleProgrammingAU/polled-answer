// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Writes and checks the design system in packages/design-system. tokens.json is the only place a colour, a size or a font is written: tokens.css is made from it, and components.css and the examples may use nothing else. It also makes the files of the design system's copy on claude.ai, which holds exactly what the package does.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { format, resolveConfig } from 'prettier';

import { readGuidelines } from './guidelines.ts';
import { readText } from './workspace.ts';

/** The package that holds the design system, from the repository's root. */
export const designSystemDirectory = 'packages/design-system';

/** A value with a name, which components.css uses as `var(--<name>)`. */
export interface Token {
	/** Its name, unlike any other token's or text style's. */
	readonly name: string;
	/** Its value: one for every theme, or one for each theme by its identifier. A colour in braces, such as `{ink}`, is another token's. */
	readonly value: string | Readonly<Record<string, string>>;
	/** What it's for, and what it's never used for. */
	readonly usage: string;
}

/** How a kind of text is set. */
export interface TextStyle {
	/** Its name, such as `body`, which starts the names of its properties, such as `--body-size`. */
	readonly name: string;
	/** Its size, in rem, so that it follows the size of text that a visitor's browser is set to. */
	readonly fontSize: string;
	/** Its line height, as a multiple of its size. */
	readonly lineHeight: number;
	/** Its weight. */
	readonly fontWeight: number;
	/** The space added between its letters. */
	readonly letterSpacing?: string;
	/** What it's for. */
	readonly usage: string;
}

/** One file of a font. */
export interface FontFile {
	/** The font's name. */
	readonly family: string;
	/** The file, from the package's folder. */
	readonly file: string;
	/** The weights it holds, such as `200 800`. */
	readonly weight: string;
	/** Its style, such as `normal`. */
	readonly style: string;
	/** The characters it holds, as CSS's `unicode-range` gives them. */
	readonly unicodeRange: string;
}

/** What tokens.json holds, in the format of claude.ai's Design System type. Beside `color` and `type`, each other family is a list of tokens, such as `spacing`. */
export interface Tokens {
	/** The design system's name. */
	readonly name: string;
	/** Its colours, each with a value for every theme. */
	readonly color: {
		/** The themes, of which the first is the usual one. */
		readonly themes: readonly { readonly id: string; readonly name: string }[];
		/** The colours. */
		readonly tokens: readonly Token[];
	};
	/** Its fonts and text styles. */
	readonly type: {
		/** The fonts' files. */
		readonly fonts: readonly FontFile[];
		/** Each list of fonts that text is set in, by its name. */
		readonly families: Readonly<Record<string, string>>;
		/** The text styles, in groups. */
		readonly groups: readonly {
			readonly name: string;
			readonly styles: readonly TextStyle[];
		}[];
	};
	/** The other families, such as `spacing` and `radius`, and the file's name and version. */
	readonly [family: string]: unknown;
}

/** Two colours that meet on a page, and how far apart they have to be. */
export interface ColourPair {
	/** The token in front, such as a text's. */
	readonly front: string;
	/** The token behind it. */
	readonly behind: string;
	/** The least contrast between them: 4.5 for text, or 3 for a border or an icon (WCAG 2.2, 1.4.3 and 1.4.11). */
	readonly least: number;
}

function pairs(least: number, front: readonly string[], behind: readonly string[]): ColourPair[] {
	return front.flatMap((each) =>
		behind.map((ground) => ({ front: each, behind: ground, least })),
	);
}

/** Every pair of colours that a component puts together. A component that puts two others together adds them here. */
export const colourPairs: readonly ColourPair[] = [
	...pairs(4.5, ['ink'], ['ground', 'quiet', 'field', 'mark', 'error-ground', 'warning-ground']),
	...pairs(4.5, ['ink-soft'], ['ground', 'quiet', 'field']),
	...pairs(4.5, ['brand'], ['ground', 'quiet', 'error-ground', 'warning-ground']),
	...pairs(4.5, ['on-brand'], ['brand']),
	...pairs(4.5, ['ground'], ['ink']),
	...pairs(4.5, ['error'], ['ground', 'error-ground']),
	...pairs(4.5, ['warning'], ['warning-ground']),
	...pairs(3, ['outline'], ['ground', 'field']),
	...pairs(3, ['brand'], ['field', 'mark']),
	...pairs(3, ['rule', 'focus'], ['ground', 'quiet', 'mark', 'error-ground', 'warning-ground']),
	...pairs(3, ['error'], ['field']),
	...pairs(3, ['warning'], ['ground']),
];

/**
Reads tokens.json.
@param root - The repository's root.
@returns What it holds.
@throws A {@link SyntaxError} when it isn't JSON.
@example
```ts
const { name } = readTokens('.'); // 'Polled Answer'
```
*/
export function readTokens(root: string): Tokens {
	// What the file holds is checked by `tokenViolations`, in the terms that its author knows.
	return JSON.parse(readText(path.join(root, designSystemDirectory, 'tokens.json'))) as Tokens;
}

// The families that aren't colours or type, such as `spacing`, in the file's order.
function otherTokens(tokens: Tokens): (Token & { readonly value: string })[] {
	return Object.entries(tokens).flatMap(([family, value]) => {
		return family !== 'color' &&
			typeof value === 'object' &&
			value !== null &&
			'tokens' in value
			? (value.tokens as (Token & { readonly value: string })[])
			: [];
	});
}

function textStyles(tokens: Tokens): TextStyle[] {
	return tokens.type.groups.flatMap(({ styles }) => styles);
}

function styleProperties({ name, ...style }: TextStyle): [string, string][] {
	return [
		[`${name}-size`, style.fontSize],
		[`${name}-line`, String(style.lineHeight)],
		[`${name}-weight`, String(style.fontWeight)],
		...(style.letterSpacing === undefined
			? []
			: [[`${name}-tracking`, style.letterSpacing] satisfies [string, string]]),
	];
}

function typeProperties(tokens: Tokens): [string, string][] {
	return textStyles(tokens).flatMap((style) => styleProperties(style));
}

function familyProperty([name, fonts]: [string, string]): [string, string] {
	return [`font-${name}`, fonts.replaceAll('"', "'")];
}

// The properties that are the same in every theme.
function plainProperties(tokens: Tokens): [string, string][] {
	return [
		...Object.entries(tokens.type.families).map((family) => familyProperty(family)),
		...typeProperties(tokens),
		...otherTokens(tokens).map(({ name, value }): [string, string] => [name, value]),
	];
}

// A colour's value in a theme, as written.
function writtenColour({ value }: Token, theme: string): string | undefined {
	return typeof value === 'string' ? value : value[theme];
}

// The header of a stylesheet that's under the package's own licence, which is LICENSE.md. ESLint's `license-header` rule checks code's.
const licenceHeader =
	/^\/\* Copyright \d{4}(?:-\d{4})? Sam Janda\r?\nSPDX-License-Identifier: LicenseRef-Polled-Answer-Website \*\/$/mv;

const alias = /^\{(?<name>[^\}]+)\}$/v;

function declarations(properties: readonly (readonly [string, string])[]): string {
	return properties.map(([name, value]) => `--${name}: ${value};`).join('\n');
}

/**
Writes tokens.css. Its colours follow the visitor's device until something sets `data-theme`, on the page or on part of it, to the theme it wants.
@param tokens - What tokens.json holds.
@returns The stylesheet, as Prettier formats it.
@example
```ts
const css = await tokensStylesheet(readTokens('.'));
const names = css.includes('--ink: #2b2730;'); // true
```
*/
export async function tokensStylesheet(tokens: Tokens): Promise<string> {
	const colours = (theme: string): string => {
		return declarations(
			tokens.color.tokens.map((token) => {
				const value = String(writtenColour(token, theme));
				const other = alias.exec(value)?.groups?.name;
				return [token.name, other === undefined ? value : `var(--${other})`];
			}),
		);
	};
	const faces = tokens.type.fonts.map((font) => {
		return `@font-face {
			font-family: '${font.family}';
			src: url('${font.file}') format('woff2');
			font-weight: ${font.weight};
			font-style: ${font.style};
			font-display: swap;
			unicode-range: ${font.unicodeRange};
		}`;
	});
	const [first, ...others] = tokens.color.themes.map(({ id }) => id);
	const css = [
		// The words that claude.ai's Design System page knows a generated file by.
		`/* ${tokens.name} — generated from tokens.json */`,
		'/* Copyright 2026 Sam Janda\nSPDX-License-Identifier: LicenseRef-Polled-Answer-Website */',
		...faces,
		`:root, [data-theme='${String(first)}'] { ${colours(String(first))} }`,
		...others.map((theme) => `[data-theme='${theme}'] { ${colours(theme)} }`),
		...(others.includes('dark')
			? [
					`@media (prefers-color-scheme: dark) { :root:not([data-theme]) { ${colours('dark')} } }`,
				]
			: []),
		`:root { ${declarations(plainProperties(tokens))} }`,
	].join('\n\n');
	const root = path.resolve(import.meta.dirname, '../..');
	const file = path.join(root, designSystemDirectory, 'tokens.css');
	return format(css, { ...(await resolveConfig(file, { editorconfig: true })), filepath: file });
}

// Every property that tokens.css gives a value, in its order.
function propertyNames(tokens: Tokens): string[] {
	return [
		...tokens.color.tokens.map(({ name }) => name),
		...plainProperties(tokens).map(([name]) => name),
	];
}

// A colour's value in a theme, once an alias has led to the colour it names.
function colourIn(tokens: Tokens, name: string, theme: string): string {
	const token = tokens.color.tokens.find((each) => each.name === name);
	const value = token === undefined ? undefined : writtenColour(token, theme);
	if (value === undefined) {
		throw new RangeError(`tokens.json has no colour named ${name}.`);
	}
	const other = alias.exec(value)?.groups?.name;
	return other === undefined ? value : colourIn(tokens, other, theme);
}

// How light a colour is, from 0 for black to 1 for white (WCAG 2.2, "relative luminance").
function luminance(colour: string): number {
	const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
		const part = Number.parseInt(colour.slice(start, start + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/**
Works out how far apart two colours are (WCAG 2.2, "contrast ratio").
@param first - A colour, as `#` and six hex digits.
@param second - Another, in the same form.
@returns Their contrast, from 1 when they're the same to 21 for black and white.
@example
```ts
const most = contrast('#ffffff', '#000000'); // 21
```
*/
export function contrast(first: string, second: string): number {
	const [darker = 0, lighter = 0] = [luminance(first), luminance(second)].toSorted(
		(a, b) => a - b,
	);
	return (lighter + 0.05) / (darker + 0.05);
}

const hexColour = /^#[\da-f]{6}$/v;

/**
Checks what tokens.json holds: that every name is used once, that every colour has a value in every theme, and that everything says what it's for.
@param tokens - What tokens.json holds.
@returns One line for each thing that's wrong.
@example
```ts
const wrong = tokenViolations(readTokens('.')); // []
```
*/
export function tokenViolations(tokens: Tokens): string[] {
	const names = propertyNames(tokens);
	const repeated = new Set(names.filter((name, index) => names.indexOf(name) !== index));
	const colours = tokens.color.tokens;
	const all = [...colours, ...textStyles(tokens), ...otherTokens(tokens)];
	return [
		...repeated.values().map((name) => `Two tokens give --${name} a value.`),
		...all
			.filter(({ usage }) => !usage)
			.map(({ name }) => `${name} doesn't say what it's for.`),
		...colours.flatMap((token) => {
			return tokens.color.themes.flatMap(({ id }) => {
				const value = writtenColour(token, id);
				if (value === undefined) {
					return [`${token.name} has no value in the ${id} theme.`];
				}
				const other = alias.exec(value)?.groups?.name;
				if (other === undefined) {
					return hexColour.test(value)
						? []
						: [
								`${token.name} is ${value}, which isn't # and six lower-case hex digits.`,
							];
				}
				const named = colours.find(({ name }) => name === other);
				return named === undefined || alias.test(String(writtenColour(named, id)))
					? [`${token.name} is {${other}}, which isn't a colour with a value of its own.`]
					: [];
			});
		}),
	];
}

/**
Checks that every pair of colours that meet on a page is far enough apart, in every theme.
@param tokens - What tokens.json holds, once {@link tokenViolations} finds nothing wrong with it.
@param pairsToCheck - The pairs, which are the components' own unless a spec gives others.
@returns One line for each pair that's too close.
@throws A {@link RangeError} when a pair names a colour that tokens.json doesn't have.
@example
```ts
const wrong = contrastViolations(readTokens('.')); // []
```
*/
export function contrastViolations(
	tokens: Tokens,
	pairsToCheck: readonly ColourPair[] = colourPairs,
): string[] {
	return tokens.color.themes.flatMap(({ id }) => {
		return pairsToCheck.flatMap(({ front, behind, least }) => {
			const ratio = contrast(colourIn(tokens, front, id), colourIn(tokens, behind, id));
			return ratio < least
				? [
						`${front} on ${behind} has a contrast of ${ratio.toFixed(2)} in the ${id} theme, and needs ${String(least)}.`,
					]
				: [];
		});
	});
}

// What a stylesheet does, without the comments that say why.
function withoutComments(css: string): string {
	return css.replaceAll(/\/\*.*?\*\//gsv, '');
}

function usedProperties(css: string): Set<string> {
	const uses = withoutComments(css).matchAll(/var\(--(?<name>[\w\-]+)/gv);
	return new Set(uses.map(({ groups }) => String(groups?.name)));
}

/**
Checks that a stylesheet takes every colour, size and font from the tokens. A width that a media query asks about is the exception, since a query can't read a token.
@param file - The stylesheet's name, for the messages.
@param css - What it holds.
@param tokens - What tokens.json holds.
@returns One line for each value that isn't a token's.
@example
```ts
const css = '.a { color: #ff0000; }';
const wrong = stylesheetViolations('a.css', css, readTokens('.')); // ['a.css writes #ff0000, where a token belongs.']
```
*/
export function stylesheetViolations(file: string, css: string, tokens: Tokens): string[] {
	const names = new Set(propertyNames(tokens));
	const rules = withoutComments(css).replaceAll(/@media[^\{]*/gv, '');
	const values = rules.matchAll(
		/#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color|color-mix)\([^\)]*\)|(?<![\w.])\d*\.?\d+(?:px|rem|pt)\b/giv,
	);
	const written = new Set(values.map(([value]) => value));
	return [
		...usedProperties(css)
			.values()
			.filter((name) => !names.has(name))
			.map((name) => `${file} uses --${name}, which tokens.json doesn't have.`),
		...written.values().map((value) => `${file} writes ${value}, where a token belongs.`),
	];
}

// The drawing in an icon, without the white space that a formatter may move.
function drawing(svg: string): string {
	return svg.replaceAll(/\s+/gv, ' ').replaceAll('> <', '><').replaceAll(' />', '/>').trim();
}

const svgContent = /<svg[^>]*>(?<content>.*?)<\/svg\s*>/sv;
const usedIcon = /<svg[^>]*?data-icon="(?<name>[^"]*)"[^>]*>(?<content>.*?)<\/svg\s*>/gsv;

function iconViolations(where: string, html: string, icons: string): string[] {
	return html
		.matchAll(usedIcon)
		.flatMap(({ groups }) => {
			// Both groups are always set when the pattern matches.
			const name = String(groups?.name);
			const file = path.join(icons, `${name}.svg`);
			if (!existsSync(file)) {
				return [`${where} has an icon named ${name}, which isn't in icons/.`];
			}
			const own = svgContent.exec(readText(file))?.groups?.content ?? '';
			return drawing(own) === drawing(String(groups?.content))
				? []
				: [`${where} draws ${name} differently from icons/${name}.svg.`];
		})
		.toArray();
}

// The page that shows the design system in a list of others. It isn't a component, so it has no guidelines.
const cover = 'Cover';

function classesIn(html: string): string[] {
	const attributes = html.matchAll(/\bclass="(?<names>[^"]*)"/gv);
	return attributes
		.flatMap(({ groups }) => String(groups?.names).split(/\s+/v))
		.filter((name) => name.startsWith('pa-'))
		.toArray();
}

function componentNames(directory: string): string[] {
	return readdirSync(path.join(directory, 'components'), { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map(({ name }) => name)
		.toSorted((a, b) => a.localeCompare(b));
}

// The comment that says what a Svelte component is, which Storybook and editors show.
const componentComment = /<!--\s*@component\s(?<text>.*?)-->/sv;

function onOneLine(text: string): string {
	return text.replaceAll(/\s+/gv, ' ').trim();
}

// Storybook makes a page for a component from its README.md and its example.html until it's in Svelte, and from its stories after that. The page starts with the component's own description, then leaves out the README.md's first paragraph, so the two have to say the same.
function svelteViolations(folder: string, name: string): string[] {
	const component = path.join(folder, `${name}.svelte`);
	if (!existsSync(component)) {
		return [];
	}
	const guidelines = path.join(folder, 'README.md');
	const first = existsSync(guidelines) ? readGuidelines(readText(guidelines)).description : '';
	const description = componentComment.exec(readText(component))?.groups?.text ?? '';
	return [
		...(existsSync(path.join(folder, `${name}.stories.svelte`))
			? []
			: [`components/${name} is in Svelte, and has no ${name}.stories.svelte.`]),
		...(description !== '' && onOneLine(description) === onOneLine(first)
			? []
			: [
					`components/${name}/${name}.svelte needs a @component comment that says what its README.md's first paragraph does.`,
				]),
	];
}

/**
Checks the components: that each has its guidelines and an example, that one in Svelte has its stories and says what it is, that the examples and components.css have the same classes, and that every icon is drawn as its file is.
@param root - The repository's root.
@param tokens - What tokens.json holds.
@returns One line for each thing that's wrong.
@example
```ts
const wrong = componentViolations('.', readTokens('.')); // []
```
*/
export function componentViolations(root: string, tokens: Tokens): string[] {
	const directory = path.join(root, designSystemDirectory);
	const css = readText(path.join(directory, 'components.css'));
	const styled = new Set(
		css.matchAll(/\.(?<name>pa-[\w\-]+)/gv).map(({ groups }) => String(groups?.name)),
	);
	const shown = new Set<string>();
	const violations = componentNames(directory).flatMap((name) => {
		const folder = path.join(directory, 'components', name);
		const example = path.join(folder, 'example.html');
		const guidelines = path.join(folder, 'README.md');
		const found: string[] = [];
		if (!/^[A-Z][A-Za-z\d]*$/v.test(name)) {
			found.push(`components/${name} isn't a name such as TextField, in letters and digits.`);
		}
		if (name !== cover && !existsSync(guidelines)) {
			found.push(`components/${name} has no README.md.`);
		}
		if (existsSync(guidelines)) {
			const text = readText(guidelines);
			if (text.split(/\r?\n/v, 1)[0] !== `# ${name}`) {
				found.push(`components/${name}/README.md doesn't start with "# ${name}".`);
			}
			found.push(...namedClassViolations(`components/${name}/README.md`, text, styled));
		}
		found.push(...svelteViolations(folder, name));
		if (!existsSync(example)) {
			return [...found, `components/${name} has no example.html.`];
		}
		const where = `components/${name}/example.html`;
		const html = readText(example);
		const classes = new Set(classesIn(html));
		for (const each of classes) {
			shown.add(each);
		}
		const styles = /<style>(?<css>.*?)<\/style>/sv.exec(html)?.groups?.css ?? '';
		const marker =
			name === cover
				? /^<!-- @dsCard height=\d+ -->\r?\n/v
				: /^<!-- @dsCard group="[^"]+" height=\d+ -->\r?\n/v;
		return [
			...found,
			...(marker.test(html) ? [] : [`${where} doesn't start with its @dsCard comment.`]),
			...classes
				.values()
				.filter((each) => !styled.has(each))
				.map((each) => `${where} uses ${each}, which components.css doesn't have.`),
			...iconViolations(where, html, path.join(directory, 'icons')),
			// claude.ai lays the cover out at a size of its own, in pixels.
			...stylesheetViolations(
				where,
				name === cover ? styles.replaceAll(/\b\d+px\b/gv, '0') : styles,
				tokens,
			),
		];
	});
	return [
		...violations,
		...styled
			.values()
			.filter((name) => !shown.has(name))
			.map((name) => `components.css has ${name}, which no example shows.`),
	];
}

function namedClassViolations(where: string, text: string, styled: ReadonlySet<string>): string[] {
	const named = new Set(text.matchAll(/\bpa-[a-z\-]*[a-z]/gv).map(([name]) => name));
	return named
		.values()
		.filter((name) => !styled.has(name))
		.map((name) => `${where} names ${name}, which components.css doesn't have.`)
		.toArray();
}

/**
Checks everything in packages/design-system that a check can.
@param root - The repository's root.
@returns One line for each thing that's wrong, or nothing.
@throws A {@link SyntaxError} when tokens.json isn't JSON, or a {@link RangeError} when a pair of {@link colourPairs} names a colour that it doesn't have.
@example
```ts
const wrong = await designSystemViolations('.'); // []
```
*/
export async function designSystemViolations(root: string): Promise<string[]> {
	const directory = path.join(root, designSystemDirectory);
	const tokens = readTokens(root);
	const violations = tokenViolations(tokens);
	if (violations.length > 0) {
		// The other checks read the colours, so they'd fail for the same reasons.
		return violations;
	}
	const stylesheet = path.join(directory, 'tokens.css');
	const written = existsSync(stylesheet) ? readText(stylesheet).replaceAll('\r\n', '\n') : '';
	const generated = await tokensStylesheet(tokens);
	const css = readText(path.join(directory, 'components.css'));
	// A colour that only another colour uses is in tokens.css.
	const used = usedProperties(css + generated);
	return [
		...contrastViolations(tokens),
		...(written === generated
			? []
			: ["tokens.css isn't what tokens.json gives. Run pnpm gen:design-system."]),
		...tokens.type.fonts
			.filter(({ file }) => !existsSync(path.join(directory, file)))
			.map(({ file }) => `tokens.json has a font at ${file}, which isn't there.`),
		...(licenceHeader.test(css)
			? []
			: ["components.css doesn't have the header of the licence it's under."]),
		...stylesheetViolations('components.css', css, tokens),
		...propertyNames(tokens)
			.filter((name) => !used.has(name))
			.map((name) => `components.css never uses --${name}, which tokens.json has.`),
		...componentViolations(root, tokens),
	];
}

// claude.ai's page doesn't load tokens.css into its examples. It makes their properties from tokens.json itself, with none for the size, line height, weight or tracking of a text style. It also takes away the ground they're on, with an `!important` that only another one overrides.
function forClaudePage(css: string, tokens: Tokens): string {
	const type = typeProperties(tokens).map(([name, value]) => `\t--${name}: ${value};\n`);
	return `${css}
/* claude.ai's page leaves two things out of its examples: the type, which is written here from tokens.json, and their ground. */

:root {
${type.join('')}}

.pa-page {
\tbackground: var(--ground) !important;
}
`;
}

// claude.ai shows a page's title itself.
function withoutTitle(markdown: string): string {
	return markdown.replace(/^# .*(?:\r?\n)+/v, '');
}

/**
Makes the files of the design system's copy on claude.ai, where every session can find it. They're the package's own, under the names that claude.ai's Design System type gives them. Its index isn't one of them: `docs/agents/design.md` says how that's kept.
@param root - The repository's root.
@returns Each file's contents, by its path in the copy.
@throws A {@link SyntaxError} when tokens.json isn't JSON.
@example
```ts
const files = artifactFiles('.');
const hasButton = files.has('project/components/Button/preview.html'); // true
```
*/
export function artifactFiles(root: string): Map<string, string | Buffer> {
	const directory = path.join(root, designSystemDirectory);
	const text = (...names: string[]): string => readText(path.join(directory, ...names));
	const tokens = readTokens(root);
	const files = new Map<string, string | Buffer>([
		['project/README.md', withoutTitle(text('brand-book.md'))],
		['project/tokens.json', text('tokens.json')],
		['project/tokens.css', text('tokens.css')],
		['project/components/bundle.css', forClaudePage(text('components.css'), tokens)],
	]);
	for (const { file } of tokens.type.fonts) {
		files.set(`project/${file}`, readFileSync(path.join(directory, file)));
	}
	for (const name of componentNames(directory)) {
		if (name !== cover) {
			files.set(
				`project/components/${name}/README.md`,
				withoutTitle(text('components', name, 'README.md')),
			);
		}
		files.set(
			`project/components/${name}/preview.html`,
			// claude.ai loads the components' stylesheet itself, and the tokens (`forClaudePage`).
			text('components', name, 'example.html').replaceAll(
				/^\s*<link rel="stylesheet" href="\.\.\/\.\.\/[^"]+" \/>\r?\n/gmv,
				'',
			),
		);
	}
	return files;
}
