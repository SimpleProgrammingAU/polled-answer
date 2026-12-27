// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

const copyright = /^\/\/ Copyright \d{4}(?:-\d{4})? Sam Janda$/;
const licence = '// SPDX-License-Identifier: ';

/**
Requires every source file to open with its copyright and licence lines. The rule's option is the
licence's SPDX identifier, and Apache-2.0 without one (see LICENSE). The fix inserts the lines, dated
`year`, unless the file already names a licence: which one it's under is then for a person to say.
@param year - The year a fixed file's copyright line names.
@returns The rule.
@example
```ts
const rules = { 'license-header': licenseHeader(Temporal.Now.plainDateISO().year) };
```
*/
export function licenseHeader(year: number): Rule.RuleModule {
	return {
		meta: {
			type: 'problem',
			docs: { description: 'Require the licence header at the top of every source file' },
			fixable: 'code',
			schema: [{ type: 'string' }],
			defaultOptions: ['Apache-2.0'],
			messages: {
				missing: `Start the file with \`// Copyright <year> Sam Janda\` and \`${licence}{{identifier}}\`.`,
			},
		},
		create: (context) => {
			const identifier = String(context.options[0]);
			return {
				Program(node) {
					// ESLint's lines end at CRLF too, so a file saved with Windows line endings isn't given a
					// second header.
					const [first = '', second = ''] = context.sourceCode.lines;
					if (copyright.test(first) && second === licence + identifier) {
						return;
					}
					context.report({
						node,
						loc: { line: 1, column: 0 },
						messageId: 'missing',
						data: { identifier },
						fix: (fixer) => {
							return second.startsWith(licence)
								? []
								: fixer.insertTextBeforeRange(
										[0, 0],
										`// Copyright ${String(year)} Sam Janda\n${licence}${identifier}\n\n`,
									);
						},
					});
				},
			};
		},
	};
}
