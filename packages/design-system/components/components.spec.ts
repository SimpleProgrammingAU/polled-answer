// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Holds each Svelte component to its example, so that what a page shows is what was designed. Browsers run the components in packages/website/browser/.

import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { Component, ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

import Logo from './Logo/Logo.svelte';
import SiteFooter from './SiteFooter/SiteFooter.svelte';
import SiteHeader from './SiteHeader/SiteHeader.svelte';

// HTML as a browser reads it, whatever white space and optional syntax it was written with.
function normalised(html: string): string {
	return (
		html
			.replaceAll(/<!--.*?-->/gsv, '')
			.replaceAll(/\s+/gv, ' ')
			.replaceAll(/ ?\/?>/gv, '>')
			.replaceAll('=""', '')
			// A shape in a drawing closes itself in an example, and has an end tag once Svelte has written it.
			.replaceAll('</path>', '')
			.replaceAll(/(?<tag><[a-z][^>]*>) /gv, '$<tag>')
			.replaceAll(' </', '</')
			.trim()
	);
}

function rendered<Props extends Record<string, unknown>>(
	component: Component<Props>,
	given: ComponentProps<Component<Props>>,
): string {
	return normalised(render(component, { props: given }).body);
}

function exampleOf(name: string): string {
	const html = readFileSync(path.join(import.meta.dirname, name, 'example.html'), 'utf8');
	return normalised(/<body class="pa-page">(?<body>.*)<\/body>/sv.exec(html)?.groups?.body ?? '');
}

// What each component's example shows, from the component itself.
const examples: Readonly<Record<string, string>> = {
	Logo: `<main class="pa-example"><div>${rendered(Logo, {})}</div></main>`,
	SiteFooter: rendered(SiteFooter, {})
		// What the switch works by, which an example with no script has no use for.
		.replaceAll(/ value="[a-z]+" autocomplete="off"/gv, '')
		// An example's links lead nowhere.
		.replace('https://simpleprogramming.com.au', '#simple-programming'),
	SiteHeader: rendered(SiteHeader, {
		homeHref: '#home',
		links: [
			{ href: '#compare', label: 'Compare', isCurrent: true },
			{ href: '#voting-methods', label: 'Voting methods' },
		],
	}),
};

const components = globSync('*/*.svelte', { cwd: import.meta.dirname })
	.map((file) => path.basename(file, '.svelte'))
	.filter((name) => !name.endsWith('.stories'));

describe('a Svelte component', () => {
	it.each(components)('%s draws what its example does', (name) => {
		expect(examples[name]).toBe(exampleOf(name));
	});
});

describe('SiteHeader', () => {
	it('has only the logo and the name when it has no links, as on a ballot', () => {
		const html = rendered(SiteHeader, {});
		expect(html).toContain('<a class="pa-home" href="/">');
		expect(html).not.toContain('<nav');
	});
});
