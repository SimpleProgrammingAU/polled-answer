// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Which nodes are a package's API (CONTRIBUTING.md, "Doc comments"), as selectors that jsdoc/require-jsdoc takes as contexts and local/version-tags as visitors, so the nodes that need a doc comment are the nodes that may carry `@since`. Each of those selectors matches the node a doc comment sits above: an export statement, or a member. Lint reads no types, so it goes by what's written: TypeDoc checks what's reached through types, in each package with a `src`.

// A top-level export statement that declares what it exports, rather than listing names declared elsewhere. Exports inside a `declare namespace` are the namespace's, not the package's.
const exported =
	'Program > :matches(ExportNamedDeclaration[declaration], ExportDefaultDeclaration)';

// What an exported object literal's own type shows through: a binding without a type annotation, `as const`, `satisfies`, and the literals it's nested in. Anything else, such as a call, an array, a function or an annotation, gives what's inside it a type of its own.
const objectPath = [
	'Program',
	'ExportNamedDeclaration',
	'ExportDefaultDeclaration',
	'VariableDeclaration',
	'VariableDeclarator[id.type="Identifier"]:not([id.typeAnnotation])',
	'ObjectExpression',
	'Property',
	'TSAsExpression[typeAnnotation.typeName.name="const"]',
	'TSSatisfiesExpression',
].join(', ');

// A class member that isn't `private` or `#name`.
const notPrivate = ':not([accessibility="private"], [key.type="PrivateIdentifier"])';

// What an exported type alias, interface member or class property shows a type literal's members through: unions, intersections, index signatures' values, and the type literals they're nested in. Anything else, such as a function's parameters or return type, or a generic's type arguments, isn't followed.
const typePath = [
	'Program',
	'ExportNamedDeclaration',
	'ExportDefaultDeclaration',
	'TSTypeAliasDeclaration',
	'TSInterfaceDeclaration',
	'TSInterfaceBody',
	'TSPropertySignature',
	'TSIndexSignature',
	'ClassDeclaration',
	'ClassBody',
	`:matches(PropertyDefinition, AccessorProperty, TSAbstractPropertyDefinition, TSAbstractAccessorProperty)${notPrivate}`,
	'TSTypeAnnotation',
	'TSTypeLiteral',
	'TSUnionType',
	'TSIntersectionType',
].join(', ');

/**
The declarations that are a package's API: every top-level export statement that declares
something, so each overload signature and its implementation, though jsdoc/require-jsdoc asks a
named export's overloads for a doc comment only on the first. An export list is left to
local/inline-exports, which rejects it, and a re-export is documented in the module it comes from.
*/
export const apiDeclarations: readonly string[] = [
	'Program > ExportNamedDeclaration[declaration]',
	'Program > ExportDefaultDeclaration',
];

/**
The members that are a package's API, matched on themselves, where their doc comments sit. They are
an exported class's members other than `private` or `#name` ones and static blocks; every member of
an exported interface, index, call and construct signatures included; the properties of an exported
object literal without a type annotation, nested ones included; a TypeBox schema's properties,
wherever the schema is written, since they're the fields of an API's requests and responses
(ADR 0007); and the members of a type literal that an exported type alias, interface member or class
property is made of. A node is reached only through a path when none of its ancestors is anything
else: `:not(:not(path) node)`.
*/
export const apiMembers: readonly string[] = [
	`${exported} > ClassDeclaration > ClassBody > ${notPrivate}:not(StaticBlock)`,
	`${exported} > TSInterfaceDeclaration > TSInterfaceBody > *`,
	`${exported} Property:not(:not(${objectPath}) Property)`,
	'CallExpression[callee.object.name="Type"][callee.property.name="Object"] > ObjectExpression:first-child > Property',
	'CallExpression[callee.object.name="Type"][callee.property.name="Interface"] > ObjectExpression:nth-child(2) > Property',
	`${exported} TSTypeLiteral > *:not(:not(${typePath}) *)`,
];

/**
The exported functions and classes, which take `@example`, matched on the function or class: jsdoc
follows each up to its export's doc comment. A function in any of an exported constant's declarators
counts, and an overload's signatures don't, though its implementation does.
*/
export const apiFunctionsAndClasses: readonly string[] = [
	`${exported} > :matches(FunctionDeclaration, ClassDeclaration, ArrowFunctionExpression, FunctionExpression)`,
	`${exported} > VariableDeclaration > VariableDeclarator > :matches(ArrowFunctionExpression, FunctionExpression)`,
];
