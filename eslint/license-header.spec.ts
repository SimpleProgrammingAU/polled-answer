// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import path from 'node:path';

import { ESLint, Linter } from 'eslint';
import * as svelteParser from 'svelte-eslint-parser';
import { describe, expect, it } from 'vitest';

import config from '../eslint.config.js';
import { licenseHeader } from './license-header.ts';

const plugins = { local: { rules: { 'license-header': licenseHeader(2031) } } };
const apache: Linter.Config[] = [{ plugins, rules: { 'local/license-header': 'error' } }];
const website: Linter.Config[] = [
	{
		plugins,
		rules: { 'local/license-header': ['error', 'LicenseRef-Polled-Answer-Website'] },
	},
];

const linter = new Linter();

function messages(code: string, rules = apache, file?: string): string[] {
	return linter.verify(code, rules, file).map((message) => message.message);
}

describe('license-header', () => {
	it('accepts a file that opens with the header', () => {
		expect(
			messages(
				'// Copyright 2026 Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n\nexport const a = 1;\n',
			),
		).toEqual([]);
	});

	it('accepts a file with Windows line endings', () => {
		expect(
			messages(
				'// Copyright 2026 Sam Janda\r\n// SPDX-License-Identifier: Apache-2.0\r\n\r\nexport const a = 1;\r\n',
			),
		).toEqual([]);
	});

	it('accepts a range of years', () => {
		expect(
			messages('// Copyright 2026-2031 Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n'),
		).toEqual([]);
	});

	it('rejects a file without the header', () => {
		expect(messages('export const a = 1;\n')).toHaveLength(1);
	});

	it('rejects a header that is not the first thing in the file', () => {
		expect(
			messages(
				'export const a = 1;\n// Copyright 2026 Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n',
			),
		).toHaveLength(1);
	});

	it('rejects another licence', () => {
		expect(
			messages('// Copyright 2026 Sam Janda\n// SPDX-License-Identifier: MIT\n'),
		).toHaveLength(1);
	});

	it('rejects another copyright holder', () => {
		expect(
			messages('// Copyright 2026 Someone Else\n// SPDX-License-Identifier: Apache-2.0\n'),
		).toHaveLength(1);
	});

	it('fixes a file by inserting the header, dated the given year', () => {
		const { output } = linter.verifyAndFix('export const a = 1;\n', apache);
		expect(output).toBe(
			'// Copyright 2031 Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n\nexport const a = 1;\n',
		);
	});

	it('takes the licence a file has to name as its option', () => {
		const websiteFile =
			'// Copyright 2026 Sam Janda\n// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website\n';
		expect(messages(websiteFile, website)).toEqual([]);
		expect(messages(websiteFile)).toHaveLength(1);
		expect(linter.verifyAndFix('export const a = 1;\n', website).output).toBe(
			'// Copyright 2031 Sam Janda\n// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website\n\nexport const a = 1;\n',
		);
	});

	it('names the licence a file should have, and leaves the one it names for a person to change', () => {
		const apacheFile =
			'// Copyright 2026 Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n\nexport const a = 1;\n';
		expect(messages(apacheFile, website)).toEqual([
			'Start the file with `// Copyright <year> Sam Janda` and `// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website`.',
		]);
		expect(linter.verifyAndFix(apacheFile, website).output).toBe(apacheFile);
	});
});

describe('license-header in a Svelte file', () => {
	const file = 'SiteFooter.svelte';
	const svelte: Linter.Config[] = [
		{ files: ['**/*.svelte'], languageOptions: { parser: svelteParser } },
		...website,
	];

	it.each(['\n', '\r\n'])('accepts the header as one HTML comment, with %j', (lineEnding) => {
		const lines = [
			'<!-- Copyright 2026-2031 Sam Janda',
			'SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->',
			'',
			'<p>Text.</p>',
			'',
		];
		expect(messages(lines.join(lineEnding), svelte, file)).toEqual([]);
	});

	it('rejects the header that code has', () => {
		expect(
			messages(
				'// Copyright 2026 Sam Janda\n// SPDX-License-Identifier: LicenseRef-Polled-Answer-Website\n',
				svelte,
				file,
			),
		).toEqual([
			'Start the file with `<!-- Copyright <year> Sam Janda` and `SPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->`.',
		]);
	});

	it('fixes a file by inserting the header', () => {
		expect(linter.verifyAndFix('<p>Text.</p>\n', svelte, file).output).toBe(
			'<!-- Copyright 2031 Sam Janda\nSPDX-License-Identifier: LicenseRef-Polled-Answer-Website -->\n\n<p>Text.</p>\n',
		);
	});
});

describe('the licence that eslint.config.js asks for', () => {
	const root = path.resolve(import.meta.dirname, '..');
	const eslint = new ESLint({ cwd: root, overrideConfigFile: true, overrideConfig: config });

	it.each([
		['packages/design-system/src/fixture.ts', 'LicenseRef-Polled-Answer-Website'],
		['packages/design-system/fixture.spec.ts', 'LicenseRef-Polled-Answer-Website'],
		['packages/design-system/components/Logo/Logo.svelte', 'LicenseRef-Polled-Answer-Website'],
		['packages/website/src/fixture.ts', 'LicenseRef-Polled-Answer-Website'],
		['packages/website/src/routes/+page.svelte', 'LicenseRef-Polled-Answer-Website'],
		['packages/api/src/fixture.ts', 'Apache-2.0'],
		['scripts/fixture.ts', 'Apache-2.0'],
	])('in %s is %s', async (file, identifier) => {
		const { rules } = (await eslint.calculateConfigForFile(path.join(root, file))) as {
			rules: Record<string, unknown>;
		};
		expect(rules['local/license-header']).toEqual([2, identifier]);
	});
});
