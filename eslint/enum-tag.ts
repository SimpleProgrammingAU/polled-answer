// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

/** A property of an object literal: enough to tell whether its value is a string or number. */
interface Property {
	readonly type: string;
	readonly computed?: boolean;
	readonly value?: { readonly type: string; readonly value?: unknown };
}

/** A declarator's initializer. TypeScript's `as` and `satisfies` wrap the expression they type. */
interface Initializer {
	readonly type: string;
	readonly expression?: Initializer;
	readonly typeAnnotation?: { readonly typeName?: { readonly name?: string } };
	readonly properties?: readonly Property[];
}

function isLiteral(property: Property): boolean {
	const value = property.value?.value;
	return (
		property.type === 'Property' &&
		property.computed === false &&
		property.value?.type === 'Literal' &&
		(typeof value === 'string' || typeof value === 'number')
	);
}

/**
Whether an initializer is an enumeration: an object of string or number literals, `as const`, and
optionally `satisfies` a type.
@param initializer - The declarator's initializer.
@returns Whether it's an enumeration.
*/
function isEnumeration(initializer: Initializer | null | undefined): boolean {
	const typed =
		initializer?.type === 'TSSatisfiesExpression' ? initializer.expression : initializer;
	if (typed?.type !== 'TSAsExpression' || typed.typeAnnotation?.typeName?.name !== 'const') {
		return false;
	}
	const properties = typed.expression?.properties ?? [];
	return (
		typed.expression?.type === 'ObjectExpression' &&
		properties.length > 0 &&
		properties.every((property) => isLiteral(property))
	);
}

/**
Requires `@enum` on an exported `as const` object whose values are all string or number literals.
`erasableSyntaxOnly` rules out TypeScript's `enum`s, so these objects are how enumerations are
written, and TypeDoc shows one as an enumeration only when it's marked.
*/
export const enumTag: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: { description: 'Require `@enum` on an exported `as const` object of literals' },
		schema: [],
		messages: {
			missing:
				'Mark an exported `as const` object of string or number literals `@enum`, so TypeDoc shows it as an enumeration.',
		},
	},
	create: (context) => {
		const { sourceCode } = context;
		return {
			ExportNamedDeclaration(node) {
				const { declaration } = node;
				if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') {
					return;
				}
				const isEnumerated = declaration.declarations.some((declarator) =>
					isEnumeration(declarator.init as Initializer | null | undefined),
				);
				if (!isEnumerated) {
					return;
				}
				const comment = sourceCode.getCommentsBefore(node).at(-1);
				const isMarked =
					comment?.type === 'Block' &&
					comment.value.startsWith('*') &&
					// A modifier tag, which TSDoc reads wherever it follows whitespace.
					/(?:^|\s)@enum\b/v.test(comment.value);
				if (!isMarked) {
					context.report({ node, messageId: 'missing' });
				}
			},
		};
	},
};
