// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

const header =
	/^\/\/ Copyright \d{4}(?:-\d{4})? Sam Janda\n\/\/ SPDX-License-Identifier: Apache-2\.0$/;

/**
Requires every source file to open with its copyright and licence lines (see LICENSE). The fix
inserts them, dated `year`.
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
			schema: [],
			messages: {
				missing:
					'Start the file with `// Copyright <year> Sam Janda` and `// SPDX-License-Identifier: Apache-2.0`.',
			},
		},
		create: (context) => {
			return {
				Program(node) {
					// ESLint's lines end at CRLF too, so a file saved with Windows line endings isn't given a
					// second header.
					const opening = context.sourceCode.lines.slice(0, 2).join('\n');
					if (header.test(opening)) {
						return;
					}
					context.report({
						node,
						loc: { line: 1, column: 0 },
						messageId: 'missing',
						fix: (fixer) => {
							return fixer.insertTextBeforeRange(
								[0, 0],
								`// Copyright ${String(year)} Sam Janda\n// SPDX-License-Identifier: Apache-2.0\n\n`,
							);
						},
					});
				},
			};
		},
	};
}
