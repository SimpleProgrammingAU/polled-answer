// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

import type { Rule } from 'eslint';

import { documentationCommentOf, tagsOf } from './api-comments.ts';

/** A return type: enough to tell whether it means nothing comes back. */
interface Type {
	readonly type: string;
	readonly range: readonly [number, number];
}

/** A union of types. */
interface Union extends Type {
	readonly types: readonly Type[];
}

/** A type predicate, such as `value is string` or `asserts value`. */
interface Predicate extends Type {
	readonly asserts: boolean;
}

/** A named type, such as `Promise<void>`. */
interface Reference extends Type {
	readonly typeName: Type;
	readonly typeArguments?: { readonly params: readonly Type[] };
}

/** A function, or what holds one: as much of either as the rule reads. */
interface Part {
	readonly kind?: string;
	readonly returnType?: { readonly typeAnnotation: Type };
}

/** A class's method without a body, which the rule visits rather than its function. */
interface Method {
	readonly value: Part;
}

// The keywords for a return type that means nothing comes back.
const nothing: ReadonlySet<string> = new Set([
	'TSVoidKeyword',
	'TSUndefinedKeyword',
	'TSNeverKeyword',
]);

// The promises that mean nothing comes back when what they settle to does.
const promises: ReadonlySet<string> = new Set([
	'Promise',
	'PromiseLike',
	'globalThis.Promise',
	'globalThis.PromiseLike',
]);

// What holds a function as its value, and carries its doc comment and its kind: a method, or an
// object's or class's property.
const holders: ReadonlySet<string> = new Set([
	'MethodDefinition',
	'TSAbstractMethodDefinition',
	'Property',
	'PropertyDefinition',
	'AccessorProperty',
]);

// The statements whose doc comment is that of what they declare.
const exportStatements: ReadonlySet<string> = new Set([
	'ExportNamedDeclaration',
	'ExportDefaultDeclaration',
]);

/**
Every function, with a body or without, that the rule decides `@returns` for and
jsdoc/require-param checks: function declarations and expressions, arrow functions, `declare`d
functions, overloads' signatures, and interfaces' and object types' methods, call signatures and
construct signatures. A class's method without a body, abstract or an overload's signature, is
matched on the method rather than its function, because jsdoc reads an undocumented one's function
as documented by its class's doc comment.
*/
export const functions: readonly string[] = [
	'ArrowFunctionExpression',
	'FunctionDeclaration',
	'FunctionExpression',
	'TSDeclareFunction',
	'TSMethodSignature',
	'TSCallSignatureDeclaration',
	'TSConstructSignatureDeclaration',
	'TSAbstractMethodDefinition',
	'MethodDefinition[value.type="TSEmptyBodyFunctionExpression"]',
];

/**
The functions the rule leaves to jsdoc/require-returns, which goes by their `return` statements:
those with a body and no return type.
*/
export const untypedFunctions: readonly string[] = [
	'ArrowFunctionExpression:not([returnType])',
	'FunctionDeclaration:not([returnType])',
	'FunctionExpression:not([returnType])',
];

/**
Whether a return type means nothing comes back, read as it's written.
@param type - The return type.
@param source - The module's source, which names are read from.
@returns Whether it's `void`, `undefined` or `never`, a promise of one, a union of them, or an
assertion signature.
*/
function isNothing(type: Type, source: string): boolean {
	switch (type.type) {
		case 'TSUnionType': {
			return (type as Union).types.every((member) => isNothing(member, source));
		}
		case 'TSTypePredicate': {
			return (type as Predicate).asserts;
		}
		case 'TSTypeReference': {
			const { typeName, typeArguments } = type as Reference;
			const settled = typeArguments?.params[0];
			return (
				promises.has(source.slice(...typeName.range)) &&
				settled !== undefined &&
				isNothing(settled, source)
			);
		}
		default: {
			return nothing.has(type.type);
		}
	}
}

/**
Requires `@returns` exactly when a function returns a value, judged by its return type, so that a
signature and its implementation always agree (CONTRIBUTING.md, "Tags"). The type means nothing
comes back when it's `void`, `undefined` or `never`, a `Promise` or `PromiseLike` of one, a union of
them, or an assertion signature. Types are read as written, so an alias of `void` is a value. A
getter always takes `@returns`, since it returns its property's value, and a setter never does. A
function without a return type is left to jsdoc/require-returns.
*/
export const returnsTag: Rule.RuleModule = {
	meta: {
		type: 'problem',
		docs: { description: 'Require `@returns` exactly when a function returns a value' },
		schema: [],
		messages: {
			missing: 'Add `@returns`: the function returns a value.',
			getter: "Add `@returns`: a getter returns its property's value.",
			nothing: 'Leave out `@returns`: the function returns nothing (`{{type}}`).',
			setter: 'Leave out `@returns`: a setter returns nothing.',
		},
	},
	create: (context) => {
		const { sourceCode } = context;
		return {
			[functions.join(', ')](node: Rule.Node) {
				// Only the module itself has no parent, and it's no function.
				const { parent } = node;
				// A class's method without a body is visited itself. Any other function may be held by a
				// method or a property, which has its kind and its doc comment.
				const isMethod = holders.has(node.type);
				const holder = parent !== null && holders.has(parent.type) ? parent : undefined;
				const owner = isMethod ? node : holder;
				const { kind } = (owner ?? node) as unknown as Part;
				const callable = isMethod
					? (node as unknown as Method).value
					: (node as unknown as Part);
				const returnType = callable.returnType?.typeAnnotation;
				const declared =
					owner ?? (parent?.type === 'VariableDeclarator' ? parent.parent : node);
				const outer = declared.parent;
				const documented =
					outer !== null && exportStatements.has(outer.type) ? outer : declared;
				const comment = documentationCommentOf(sourceCode, documented);
				if (comment === undefined) {
					return;
				}
				const returns = tagsOf(comment).filter((tag) => tag.name === 'returns');
				const requireTag = (messageId: string): void => {
					if (returns.length === 0) {
						context.report({ loc: comment.loc, messageId });
					}
				};
				const rejectTags = (messageId: string, data: Record<string, string> = {}): void => {
					for (const tag of returns) {
						context.report({ loc: { line: tag.line, column: 0 }, messageId, data });
					}
				};
				if (kind === 'set') {
					rejectTags('setter');
				} else if (kind === 'get') {
					requireTag('getter');
				} else if (returnType !== undefined) {
					if (isNothing(returnType, sourceCode.text)) {
						rejectTags('nothing', { type: sourceCode.text.slice(...returnType.range) });
					} else {
						requireTag('missing');
					}
				}
			},
		};
	},
};
