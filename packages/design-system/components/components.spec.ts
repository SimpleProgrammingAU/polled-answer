// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

// Holds each Svelte component to its example, so that what a page shows is what was designed. Browsers run the components in packages/website/browser/.

import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { createRawSnippet, type Component, type ComponentProps, type Snippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';

import Counting from './Counting/Counting.svelte';
import Credit from './Credit/Credit.svelte';
import ErrorSummary from './ErrorSummary/ErrorSummary.svelte';
import FieldError from './FieldError/FieldError.svelte';
import Icon from './Icon/Icon.svelte';
import Logo from './Logo/Logo.svelte';
import Notice from './Notice/Notice.svelte';
import Option from './Option/Option.svelte';
import Radio from './Radio/Radio.svelte';
import Select from './Select/Select.svelte';
import SiteFooter from './SiteFooter/SiteFooter.svelte';
import SiteHeader from './SiteHeader/SiteHeader.svelte';

// HTML as a browser reads it, whatever white space and optional syntax it was written with. White space between two elements goes too, since none of the components puts words on both sides of it.
function normalised(html: string): string {
	return html
		.replaceAll(/<!--.*?-->/gsv, '')
		.replaceAll(/\s+/gv, ' ')
		.replaceAll(/ ?\/?>/gv, '>')
		.replaceAll(/<\/(?:circle|path|rect)>/gv, '')
		.replaceAll('=""', '')
		.replaceAll(/(?<tag><[a-z][^>]*>) /gv, '$<tag>')
		.replaceAll(' </', '</')
		.replaceAll(/> (?=<)/gv, '>')
		.trim();
}

// What a control works by, which an example with no script has no use for: the value of a choice, the name that a group of them shares, and that a browser isn't to fill it in.
function withoutWorkings(html: string): string {
	return html
		.replaceAll(/(?<=<option[^>]*) value(?:="[^"]*")?/gv, '')
		.replaceAll(/(?<=type="radio"[^>]*) (?:name|value)="[^"]*"/gv, '')
		.replaceAll(' autocomplete="off"', '');
}

function rendered<const Props extends Record<string, unknown>>(
	component: Component<Props>,
	given: ComponentProps<Component<Props>>,
): string {
	return normalised(render(component, { props: given }).body);
}

function exampleOf(name: string): string {
	const html = readFileSync(path.join(import.meta.dirname, name, 'example.html'), 'utf8');
	const body = /<body class="pa-page">(?<body>.*)<\/body>/sv.exec(html)?.groups?.body ?? '';
	return withoutWorkings(normalised(body));
}

function holding(html: string): Snippet {
	return createRawSnippet(() => ({ render: () => html }));
}

function page(...parts: readonly string[]): string {
	return `<main class="pa-example">${parts.join('')}</main>`;
}

function followGalah(id: string, options: readonly string[]): string {
	return rendered(Select, {
		label: 'Follow an option through every result',
		id,
		choices: [
			{ value: '', label: 'None' },
			...options.map((name) => ({ value: name, label: name })),
		],
		value: 'Galah',
	});
}

const icons = [
	['arrow-up', 'Moves something up a list'],
	['arrow-down', 'Moves something down a list'],
	['chevron-down', 'Opens a list to choose from'],
	['plus', 'Adds something'],
	['info', 'Heads an information notice'],
	['octagon-alert', 'Heads a warning'],
	['triangle-alert', 'Heads an error'],
] as const;

// What each component's example shows, from the component itself.
const examples: Readonly<Record<string, string>> = {
	Counting: page(
		rendered(Counting, { message: 'Counting 55 ballots under five voting methods…' }),
	),
	Credit: page(
		rendered(Credit, {
			credit: 'The Brisbane Birdwatchers',
			url: '#ballots',
			licence: {
				name: 'Creative Commons Attribution 4.0',
				url: '#licence',
				notice: 'Bird of the year 2025, by the Brisbane Birdwatchers.',
			},
			changes:
				'Polled Answer grouped the ballots that are the same, and left out the 12 that were blank.',
		}),
	),
	ErrorSummary: page(
		rendered(ErrorSummary, {
			heading: 'Two issues to resolve before the count',
			problems: [
				{ field: 't-count', message: 'Enter a whole number of ballots, such as 12' },
				{ field: 't-name', message: 'Give each option a name of its own' },
			],
		}).replaceAll('"s1"', '"e-heading"'),
	),
	FieldError: page(rendered(FieldError, { id: 'f-error', message: '2 is used twice' })),
	Icon: page(
		'<ul class="pa-stack">',
		...icons.map(
			([name, use]) =>
				`<li class="pa-choices">${rendered(Icon, { name })}<span><strong>${name}</strong> ${use}</span></li>`,
		),
		'</ul>',
	),
	Logo: page(`<div>${rendered(Logo, { href: '#home' })}</div>`),
	Notice: page(
		rendered(Notice, {
			heading: 'Nothing you enter is kept',
			children: holding(
				'<p>Your ballots stay in this browser, and go to the server only to be counted.</p>',
			),
		}),
		rendered(Notice, {
			kind: 'warning',
			heading: 'This changes the ballots you’ve entered',
			children: holding('<p>Removing an option takes it off every ballot that ranks it.</p>'),
		}),
		rendered(Notice, {
			kind: 'error',
			heading: 'The ballots weren’t counted',
			children: holding(
				'<p>The server didn’t answer. Your ballots are still here, so try again in a minute.</p>',
			),
		}),
	),
	Option: page(
		followGalah('follow-names', ['Wombat', 'Galah', 'Echidna']),
		'<ul class="pa-others">',
		...['Wombat', 'Galah', 'Echidna'].map(
			(name) => `<li>${rendered(Option, { name, isFollowed: name === 'Galah' })}</li>`,
		),
		'</ul>',
	),
	Radio: page(
		rendered(Radio, {
			question: 'Which order should the options be in?',
			choices: [
				{ value: 'poll', label: 'The poll’s order' },
				{ value: 'names', label: 'A to Z' },
				{ value: 'random', label: 'A new order each time' },
			],
			value: 'poll',
		}),
	),
	Select: page(
		rendered(Select, {
			label: 'Scenario',
			id: 's-scenario',
			choices: [
				{
					label: 'Made-up ballots',
					choices: [
						{ value: 'same-ballots', label: 'Same ballots, different winners' },
						{ value: 'centre-squeeze', label: 'Centre squeeze' },
						{ value: 'condorcet-cycle', label: 'Condorcet cycle' },
						{ value: 'monotonicity-failure', label: 'Monotonicity failure' },
						{ value: 'spoiler-effect', label: 'Spoiler effect' },
					],
				},
				{
					label: 'Real elections',
					choices: [
						{ value: 'alaska-2022', label: 'Alaska special general election, 2022' },
						{ value: 'debian-2006', label: 'Debian Project Leader election, 2006' },
					],
				},
			],
			value: 'same-ballots',
		}),
	),
	SiteFooter: rendered(SiteFooter, {})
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
		expect(withoutWorkings(examples[name] ?? '')).toBe(exampleOf(name));
	});
});

describe('SiteHeader', () => {
	it('has only the name when it has no links, as on a ballot', () => {
		const html = rendered(SiteHeader, {});
		expect(html).toContain('<a class="pa-logo" href="/">');
		expect(html).not.toContain('<nav');
	});
});
