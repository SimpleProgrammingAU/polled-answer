// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Gives each component that isn't in Svelte yet a page in Storybook, made from its README.md and its example.html, so that every component has one from the day its folder is made. Its README.md stands for its stories.

import { existsSync } from 'node:fs';
import path from 'node:path';

import type { StorybookConfig } from '@storybook/svelte-vite';

import { readGuidelines } from '../../../scripts/lib/guidelines.ts';
import { readText, toPosix } from '../../../scripts/lib/workspace.ts';

type Indexer = NonNullable<
	Extract<StorybookConfig['experimental_indexers'], readonly unknown[]>
>[number];
type Plugin = NonNullable<
	Awaited<ReturnType<NonNullable<StorybookConfig['viteFinal']>>>['plugins']
>[number];

const guidelines = /\/components\/(?<name>[^\/]+)\/README\.md$/v;

// The comment that an example starts with, which gives its group in the sidebar and its height.
const card = /^<!-- @dsCard group="(?<group>[^"]+)" height=(?<height>\d+) -->/v;

interface Example {
	readonly name: string;
	readonly group: string;
	readonly height: number;
	/** What's in the example's body, which is what a page copies. */
	readonly markup: string;
	/** The guidelines' first paragraph, which says what the component is. */
	readonly description: string;
}

// The example that a README.md is beside, or nothing when the component is in Svelte and has stories of its own.
function exampleFor(file: string): Example | undefined {
	const name = guidelines.exec(toPosix(file))?.groups?.name;
	const folder = path.dirname(file);
	if (name === undefined || existsSync(path.join(folder, `${name}.svelte`))) {
		return undefined;
	}
	const html = readText(path.join(folder, 'example.html')).replaceAll('\r\n', '\n');
	const { group = '', height = '' } = card.exec(html)?.groups ?? {};
	const body =
		/<body class="pa-page">\n(?<body>.*?)\n\t<\/body>/sv.exec(html)?.groups?.body ?? '';
	return {
		name,
		group,
		height: Number(height),
		markup: body.replaceAll(/^\t\t/gmv, ''),
		description: readGuidelines(readText(file)).description,
	};
}

/** Lists each such component's example in the sidebar, under its group. */
export const htmlExampleIndexer: Indexer = {
	test: guidelines,
	createIndex: (file) => {
		const example = exampleFor(file);
		return Promise.resolve(
			example === undefined
				? []
				: [
						{
							type: 'story',
							importPath: file,
							exportName: 'Example',
							title: `${example.group}/${example.name}`,
						},
					],
		);
	},
};

/**
Turns each such component's README.md into the stories that Storybook imports from it. A README.md imported as text, with `?raw`, is left alone.
@returns The Vite plugin.
*/
export function htmlExamplePlugin(): Plugin {
	return {
		name: 'polled-answer:html-examples',
		enforce: 'pre',
		transform(_code: string, id: string) {
			const example = exampleFor(id);
			if (example === undefined) {
				return;
			}
			const { name, group, height, markup, description } = example;
			const meta = {
				title: `${group}/${name}`,
				parameters: {
					controls: { disable: true },
					docs: {
						description: { component: description },
						source: { code: markup, language: 'html' },
					},
				},
			};
			const component = path.join(import.meta.dirname, 'HtmlExample.svelte');
			return {
				code: `import Component from ${JSON.stringify(component)};
export default ${JSON.stringify(meta)};
export const Example = {
	render: (_args, { globals: { theme } }) => ({
		Component,
		props: { name: ${JSON.stringify(name)}, height: ${String(height)}, theme },
	}),
};`,
			};
		},
	};
}
