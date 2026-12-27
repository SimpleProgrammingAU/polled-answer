// Copyright 2026 Sam Janda
// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website

import { readGuidelines } from '../../../scripts/lib/guidelines.ts';

const readmes = import.meta.glob<string>('../components/*/README.md', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/**
Finds the guidelines to show on a component's page: its README.md, without the title and the first paragraph, which the page has already.
@param title - The component's title in the sidebar, such as `Page/SiteFooter`.
@returns The Markdown.
*/
export function guidelinesFor(title: string): string {
	const name = title.split('/').at(-1) ?? '';
	return readGuidelines(readmes[`../components/${name}/README.md`] ?? '').rest;
}
