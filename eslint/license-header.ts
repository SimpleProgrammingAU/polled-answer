// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

const licence = 'SPDX-License-Identifier: ';

/** How a kind of file writes the header: what goes around its lines, which are comments. */
interface Style {
	/** What the copyright line starts with. */
	readonly beforeCopyright: string;
	/** What the licence's line starts with. */
	readonly beforeLicence: string;
	/** What the licence's line ends with. */
	readonly afterLicence: string;
}

const codeStyle: Style = { beforeCopyright: '// ', beforeLicence: '// ', afterLicence: '' };

// A Svelte file is markup, so its header is an HTML comment.
const svelteStyle: Style = { beforeCopyright: '<!-- ', beforeLicence: '', afterLicence: ' -->' };

const copyright = /^Copyright \d{4}(?:-\d{4})? Sam Janda$/v;

/**
Requires every source file to open with its copyright and licence lines, which are `//` comments in
code, and one HTML comment in a Svelte file. The rule's option is the licence's SPDX identifier, and
Apache-2.0 without one (see LICENSE). The fix inserts the lines, dated `year`, unless the file
already names a licence: which one it's under is then for a person to say.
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
				missing: 'Start the file with `{{first}}` and `{{second}}`.',
			},
		},
		create: (context) => {
			const identifier = String(context.options[0]);
			const style = context.filename.endsWith('.svelte') ? svelteStyle : codeStyle;
			const licenceLine = `${style.beforeLicence}${licence}${identifier}${style.afterLicence}`;
			return {
				Program(node) {
					// ESLint's lines end at CRLF too, so a file saved with Windows line endings isn't given a
					// second header.
					const [first = '', second = ''] = context.sourceCode.lines;
					if (
						second === licenceLine &&
						first.startsWith(style.beforeCopyright) &&
						copyright.test(first.slice(style.beforeCopyright.length))
					) {
						return;
					}
					context.report({
						node,
						loc: { line: 1, column: 0 },
						messageId: 'missing',
						data: {
							first: `${style.beforeCopyright}Copyright <year> Sam Janda`,
							second: licenceLine,
						},
						fix: (fixer) => {
							return second.startsWith(style.beforeLicence + licence)
								? []
								: fixer.insertTextBeforeRange(
										[0, 0],
										`${style.beforeCopyright}Copyright ${String(year)} Sam Janda\n${licenceLine}\n\n`,
									);
						},
					});
				},
			};
		},
	};
}
