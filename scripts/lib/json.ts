// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Reads JSON without a schema, so that a file can still be compared or searched when today's schema rejects it.

/**
Parses JSON, or gives nothing when it isn't JSON, such as a file with a merge conflict in it.
@param json - The text.
@returns What it holds, or nothing.
@example
```ts
const { version } = parsed('{ "version": 1 }') as { version: number }; // 1
```
*/
export function parsed(json: string): unknown {
	try {
		return JSON.parse(json) as unknown;
	} catch {
		return undefined;
	}
}

/**
Reads a JSON object's fields, whatever else is wrong with it, so that two fields can be compared even when today's schema rejects the rest.
@param json - The text.
@returns Its fields, or none when it isn't a JSON object.
@example
```ts
const { name } = fieldsOf('{ "name": "Spoiler effect" }'); // 'Spoiler effect'
```
*/
export function fieldsOf(json: string): Readonly<Record<string, unknown>> {
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		return {};
	}
	return fieldsIn(value);
}

/**
Reads a parsed JSON value's fields, whatever their values.
@param value - The value, of any type.
@returns Its fields, or none when it isn't an object.
@example
```ts
fieldsIn('Spoiler effect'); // {}
```
*/
export function fieldsIn(value: unknown): Readonly<Record<string, unknown>> {
	// An object's fields, read by name, whatever their values.
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/**
Reads a parsed JSON value's items, whatever their values.
@param value - The value, of any type.
@returns Its items, or none when it isn't an array.
@example
```ts
itemsIn('Spoiler effect'); // []
```
*/
export function itemsIn(value: unknown): readonly unknown[] {
	return Array.isArray(value) ? value : [];
}
