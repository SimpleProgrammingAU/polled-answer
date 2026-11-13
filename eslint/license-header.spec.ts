// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import { licenseHeader } from './license-header.ts';

const config = [
	{
		plugins: { local: { rules: { 'license-header': licenseHeader(2031) } } },
		rules: { 'local/license-header': 'error' as const },
	},
];

const linter = new Linter();

function messages(code: string): string[] {
	return linter.verify(code, config).map((message) => message.message);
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
		const { output } = linter.verifyAndFix('export const a = 1;\n', config);
		expect(output).toBe(
			'// Copyright 2031 Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n\nexport const a = 1;\n',
		);
	});
});
