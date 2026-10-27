// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

/**
Requires each export to be written on its declaration (CONTRIBUTING.md, "Doc comments"), because
that's where the doc comment rules look for exports. An `export { … }` list, or an
`export default` of a name, exports a declaration they'd take for a private one. A re-export from
another module is documented there, so it's left alone.
*/
export const inlineExports: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: { description: 'Require each export to be written on its declaration' },
		schema: [],
		messages: {
			list: 'Export each declaration where it is written, as in `export const`, so lint checks its doc comment.',
			defaultName:
				'Write `export default` on the declaration itself, so lint checks its doc comment.',
		},
	},
	create: (context) => {
		return {
			'ExportNamedDeclaration[declaration=null][source=null]'(node: Rule.Node) {
				context.report({ node, messageId: 'list' });
			},
			'ExportDefaultDeclaration[declaration.type="Identifier"]'(node: Rule.Node) {
				context.report({ node, messageId: 'defaultName' });
			},
		};
	},
};
