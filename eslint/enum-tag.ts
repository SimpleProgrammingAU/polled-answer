// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

import { documentationCommentOf, tagsOf } from './api-comments.ts';

/** A value in an object literal: enough to tell whether it's a string or number. */
interface Value {
	readonly type: string;
	readonly value?: unknown;
	readonly operator?: string;
	readonly argument?: Value;
}

/** A property of an object literal. */
interface Property {
	readonly type: string;
	readonly computed?: boolean;
	readonly value?: Value;
}

/** An expression. TypeScript's `as` and `satisfies` wrap the expression they type. */
interface Expression {
	readonly type: string;
	readonly expression?: Expression;
	readonly typeAnnotation?: { readonly typeName?: { readonly name?: string } };
	readonly properties?: readonly Property[];
}

/** A variable declaration. */
interface Variable {
	readonly kind: string;
	readonly declarations: readonly { readonly init?: Expression | null }[];
}

// A string, a number, or a negative number, which is `-` applied to one.
function isLiteral(value: Value | undefined): boolean {
	const literal = value?.operator === '-' ? value.argument : value;
	const raw = literal?.type === 'Literal' ? literal.value : undefined;
	return typeof raw === 'number' || (typeof raw === 'string' && value === literal);
}

/**
Unwraps `satisfies`, which may sit on either side of `as const`.
@param expression - The expression, perhaps wrapped.
@returns The expression inside any `satisfies`.
*/
function withoutSatisfies(expression: Expression | null | undefined): Expression | undefined {
	return expression?.type === 'TSSatisfiesExpression'
		? expression.expression
		: (expression ?? undefined);
}

/**
Whether an initialiser is an enumeration: an object of string or number literals, `as const`,
perhaps also `satisfies` a type.
@param initialiser - The declarator's initialiser.
@returns Whether it's an enumeration.
*/
function isEnumeration(initialiser: Expression | null | undefined): boolean {
	const typed = withoutSatisfies(initialiser);
	if (typed?.type !== 'TSAsExpression' || typed.typeAnnotation?.typeName?.name !== 'const') {
		return false;
	}
	const object = withoutSatisfies(typed.expression);
	const properties = object?.properties ?? [];
	return (
		object?.type === 'ObjectExpression' &&
		properties.length > 0 &&
		properties.every((property) => {
			return (
				property.type === 'Property' &&
				property.computed === false &&
				isLiteral(property.value)
			);
		})
	);
}

/**
Whether an exported variable is a `const` holding an enumeration.
@param variable - The declaration.
@returns Whether any of its declarators holds one.
*/
function isEnumerationConstant(variable: Variable): boolean {
	return (
		variable.kind === 'const' &&
		variable.declarations.some((declarator) => isEnumeration(declarator.init))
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
				if (node.declaration?.type !== 'VariableDeclaration') {
					return;
				}
				// ESTree's own types clash with the narrower ones above, which read only what they need.
				if (!isEnumerationConstant(node.declaration as unknown as Variable)) {
					return;
				}
				const comment = documentationCommentOf(sourceCode, node);
				const isMarked =
					comment !== undefined && tagsOf(comment).some((tag) => tag.name === 'enum');
				if (!isMarked) {
					context.report({ node, messageId: 'missing' });
				}
			},
		};
	},
};
