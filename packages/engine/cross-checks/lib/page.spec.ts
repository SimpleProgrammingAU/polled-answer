// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks that docs/methods/cross-checks.md has a section on each spec version the engine counts, titled as its spec page is, so that a spec version the engine starts counting says what it's cross-checked against (CONTRIBUTING.md, "Cross-checks").

import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { readText } from '../../../../scripts/lib/workspace.ts';
import { specVersions } from '../../src/spec-versions.ts';

const methods = path.resolve(import.meta.dirname, '../../../../docs/methods');

// A voting method's name, from its catalogue entry (docs/methods/README.md, "A catalogue entry").
function methodName(method: string): string {
	const file = path.join(methods, 'specs', method, 'method.json');
	return (JSON.parse(readText(file)) as { readonly name: string }).name;
}

// The headings of a page's section: each `###` from its `##` heading to the next.
function sectionHeadings(page: string, section: string): string[] {
	const lines = page.split(/\r?\n/v);
	const start = lines.indexOf(`## ${section}`);
	const rest = lines.slice(start + 1);
	const end = rest.findIndex((line) => line.startsWith('## '));
	return rest
		.slice(0, end === -1 ? undefined : end)
		.filter((line) => line.startsWith('### '))
		.map((line) => line.slice('### '.length));
}

describe('docs/methods/cross-checks.md', () => {
	it('has a section on each spec version the engine counts, and on no other', () => {
		const page = readText(path.join(methods, 'cross-checks.md'));
		const expected = Object.keys(specVersions).map((key) => {
			const [method = '', version = ''] = key.split('/', 2);
			return `${methodName(method)}, spec version ${version}`;
		});
		const headings = sectionHeadings(page, 'Spec versions');
		expect(headings).toHaveLength(expected.length);
		expect(new Set(headings)).toStrictEqual(new Set(expected));
	});
});
