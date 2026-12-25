// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Names for the parts of a package's API, by which the spec of eslint/package-api.ts lists them, and the check of `@since` (scripts/lib/since.ts) finds the same part in two versions of a package.

import assert from 'node:assert/strict';

/** A node, read only as far as naming it needs. */
export interface NamedNode {
	/** Its kind, such as `Property`. */
	readonly type: string;
	/** What it's in, or nothing for the program. */
	readonly parent?: NamedNode | null;
	/** A member's key. */
	readonly key?: NamedNode;
	/** A property's value, or a literal's. */
	readonly value?: unknown;
	/** An identifier's name. */
	readonly name?: string;
	/** What a declaration names, or a variable's name or pattern. */
	readonly id?: NamedNode | null;
	/** What an `export` declares. */
	readonly declaration?: NamedNode | null;
	/** A variable declaration's variables. */
	readonly declarations?: readonly NamedNode[];
	/** An object pattern's properties. */
	readonly properties?: readonly NamedNode[];
	/** An export list's names. */
	readonly specifiers?: readonly {
		/** The name it exports. */
		readonly exported: NamedNode;
	}[];
}

// A member's name: its key, with `#` for a private name.
function keyName({ type, name, value }: NamedNode): string {
	return `${type === 'PrivateIdentifier' ? '#' : ''}${String(name ?? value)}`;
}

// The names a declaration binds: its own, or its variables', or a destructured object's.
function namesOf(declaration: NamedNode): string[] {
	const { declarations: variables = [declaration] } = declaration;
	return variables.flatMap(({ id }) => {
		return (
			id?.properties?.map(({ value }) => String((value as NamedNode).name)) ?? [
				String(id?.name),
			]
		);
	});
}

/**
Names a top-level statement.
@param statement - A node in a program's body.
@returns What it declares, such as `Box`, with a comma between several, or the names an export list
exports, as `export { Box }`.
@example
```ts
statementName({ type: 'ClassDeclaration', id: { type: 'Identifier', name: 'Box' } }); // 'Box'
```
*/
export function statementName(statement: NamedNode): string {
	const { type, declaration, specifiers = [] } = statement;
	if (type === 'ExportDefaultDeclaration') {
		return declaration?.id?.name ?? 'default';
	}
	const listed = specifiers.map(({ exported }) => String(exported.name));
	return !declaration && type === 'ExportNamedDeclaration'
		? `export { ${listed.join(', ')} }`
		: namesOf(declaration ?? statement).join(', ');
}

// Whether a doc comment could document a node.
function isCandidate(node: NamedNode): boolean {
	const parent = node.parent?.type;
	return (
		parent === 'Program' ||
		parent === 'TSModuleBlock' ||
		parent === 'ClassBody' ||
		parent === 'TSInterfaceBody' ||
		parent === 'TSTypeLiteral' ||
		(node.type === 'Property' && parent === 'ObjectExpression')
	);
}

/**
Names what a doc comment could document by its path from its top-level statement, as in
`Direction.up`, `Box[index]`, `Box()`, `new Box()` and `Doubler.#secret`.
@param node - A top-level statement, a namespace's statement, a class's or interface's member, a type
literal's member, or an object literal's property.
@returns Its name.
@throws An {@link AssertionError} when the node isn't one of those.
@example
```ts
const program = { type: 'Program' };
const box = { type: 'ClassDeclaration', id: { type: 'Identifier', name: 'Box' }, parent: program };
const width = { type: 'PropertyDefinition', key: { type: 'Identifier', name: 'width' }, parent: { type: 'ClassBody', parent: box } };
nameOf(width); // 'Box.width'
```
*/
export function nameOf(node: NamedNode): string {
	if (node.parent?.type === 'Program') {
		return statementName(node);
	}
	let owner = node.parent;
	while (owner && !isCandidate(owner)) {
		owner = owner.parent;
	}
	assert.ok(owner);
	const ownerName = nameOf(owner);
	if (node.parent?.type === 'TSModuleBlock') {
		return `${ownerName}.${statementName(node)}`;
	}
	switch (node.type) {
		case 'TSIndexSignature': {
			return `${ownerName}[index]`;
		}
		case 'TSCallSignatureDeclaration': {
			return `${ownerName}()`;
		}
		case 'TSConstructSignatureDeclaration': {
			return `new ${ownerName}()`;
		}
		case 'StaticBlock': {
			return `${ownerName}.static`;
		}
		default: {
			assert.ok(node.key);
			return `${ownerName}.${keyName(node.key)}`;
		}
	}
}
