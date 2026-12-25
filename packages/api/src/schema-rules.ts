// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The rules every schema the API registers follows, the names shared schemas take in the OpenAPI document, and the descriptions the document needs (docs/api-conventions.md, "Schemas and the OpenAPI document"; ADRs 0009 and 0010), and how they reach an app. schemaRuleOptions gives Fastify the compilers, which check each route's schemas as Fastify compiles them, and validate requests. schemaRules fills in the defaults of the API's own routes, checks each route as it's added, and checks every shared schema once the app has loaded. Every broken rule fails the app's ready, so an app that breaks one never starts.

import { SerializerSelector } from '@fastify/fast-json-stringify-compiler';
import ajvFormats from 'ajv-formats';
import { Ajv2020, type AnySchema, type Options, type ValidateFunction } from 'ajv/dist/2020.js';
import type {
	FastifyInstance,
	FastifySchema,
	FastifySchemaCompiler,
	FastifyServerOptions,
	HTTPMethods,
	onRouteHookHandler,
} from 'fastify';
import fastifyPlugin from 'fastify-plugin';
import { Type } from 'typebox';

import { escapeToken, unescapeToken } from './json-pointer.ts';

/**
Where every trace and record schema's `$id` starts (ADR 0010).
@since 0.1.0
*/
export const schemaIdPrefix = 'https://polledanswer.com/schemas/';

/**
The dialect of every schema (ADR 0009).
@since 0.1.0
*/
export const dialect = 'https://json-schema.org/draft/2020-12/schema';

// OpenAPI's rule for the name of a component.
const componentNamePattern = /^[\w.\-]+$/v;

// The keywords that mean the same in draft-07, which fast-json-stringify reads, and in 2020-12, which Ajv and the OpenAPI document read. The annotations at the end change nothing either does.
const keywords = new Set([
	'type',
	'enum',
	'const',
	'multipleOf',
	'maximum',
	'exclusiveMaximum',
	'minimum',
	'exclusiveMinimum',
	'maxLength',
	'minLength',
	'pattern',
	'format',
	'contentEncoding',
	'contentMediaType',
	'items',
	'maxItems',
	'minItems',
	'uniqueItems',
	'contains',
	'properties',
	'patternProperties',
	'additionalProperties',
	'propertyNames',
	'required',
	'maxProperties',
	'minProperties',
	'allOf',
	'anyOf',
	'oneOf',
	'not',
	'if',
	'then',
	'else',
	'$ref',
	'$comment',
	'title',
	'description',
	'default',
	'examples',
	'readOnly',
	'writeOnly',
	'deprecated',
]);

// Keywords only the root of a shared schema may have. The OpenAPI document drops `$id` and `$schema` and hoists `$defs` into components, which only works from there.
const rootKeywords = new Set(['$id', '$schema', '$defs']);

// The other ways of writing a tuple, besides `items` as an array.
const tupleKeywords = new Set(['prefixItems', 'additionalItems']);

// Subschemas that say what a value may be, rather than test it.
const valueKeywords = ['items', 'additionalProperties'] as const;
const valueListKeywords = ['allOf', 'anyOf', 'oneOf'] as const;
const valueMapKeywords = ['properties', 'patternProperties'] as const;

// Subschemas that test a value, or refine what another subschema says it may be.
const testKeywords = ['contains', 'propertyNames', 'not', 'if', 'then', 'else'] as const;

// A path parameter in Fastify's URL syntax: `:name`, but not the `::` that stands for a colon, or the `*` wildcard. The OpenAPI document makes each a parameter.
const pathParameter = /(?<!:):(?!:)|\*/v;

// Without one of these, a schema in a request accepts any value.
const constraints = ['type', 'const', 'enum', '$ref', 'anyOf', 'oneOf', 'allOf'] as const;

type SchemaObject = Readonly<Record<string, unknown>>;

/** Shared schemas by `$id`, as one of an app's contexts holds them. */
type SharedSchemas = Readonly<Record<string, unknown>>;

function isSchemaObject(value: unknown): value is SchemaObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Whether a value is a string with more than white space in it, as a summary or a description must be.
function isText(value: unknown): boolean {
	return typeof value === 'string' && value.trim() !== '';
}

// Whether a schema has a description, or is a `$ref`. Nothing may sit beside a `$ref` (ADR 0009), so the schema it names carries the description.
function isDescribed(schema: unknown): boolean {
	return (
		isSchemaObject(schema) && (typeof schema.$ref === 'string' || isText(schema.description))
	);
}

function nameOf(id: string): string | undefined {
	const name = id.startsWith(schemaIdPrefix)
		? id.slice(schemaIdPrefix.length).replaceAll('/', '.')
		: id;
	return componentNamePattern.test(name) ? name : undefined;
}

/**
The name a shared schema takes under the OpenAPI document's `components.schemas`, which is also its `$ref` token there.
@param id - The schema's `$id`: a plain name, such as `ErrorBody`, or a URL under {@link schemaIdPrefix}, such as `https://polledanswer.com/schemas/trace/1`.
@returns A plain name as it is, or the URL's path after the prefix with `/` as `.`, such as `trace.1`.
@throws An {@link Error} when the `$id` is any other URL, or the name has a character OpenAPI doesn't allow.
@example
```ts
componentName('https://polledanswer.com/schemas/trace/1'); // 'trace.1'
```
@since 0.1.0
*/
export function componentName(id: string): string {
	const name = nameOf(id);
	if (name === undefined) {
		throw new Error(unnameable(id));
	}
	return name;
}

/**
Names a shared schema's component in the OpenAPI document after its `$id`, as {@link componentName} does, for `@fastify/swagger`'s `refResolver.buildLocalReference`. Fastify requires every shared schema to have an `$id`.
@param schema - The shared schema.
@returns Its component's name.
@throws An {@link Error} when its `$id` can't name a component, as {@link componentName} says.
@example
```ts
componentReference({ $id: 'https://polledanswer.com/schemas/trace/1' }); // 'trace.1'
```
@since 0.2.0
*/
export function componentReference(schema: Readonly<Record<string, unknown>>): string {
	return componentName(schema.$id as string);
}

function unnameable(id: string): string {
	return `${id} can't name a component in the OpenAPI document. A shared schema's $id is a name made of letters, digits, '.', '-' and '_', or a URL under ${schemaIdPrefix} (ADR 0010).`;
}

/**
What a walk does with a `$ref`:
- `follow` checks the schema it names by the rules where the `$ref` is, as a request needs;
- `check` only checks that the schema exists, because every shared schema is checked on its own;
- `forbid` refuses it, as a header schema does.
*/
type References = 'follow' | 'check' | 'forbid';

/** A schema that `$ref`s resolve within: a part of a route, or a shared schema. */
interface Resource {
	/** What violations call it, such as `body` or the shared schema's `$id`. */
	readonly label: string;
	/** The `$id`, for a shared schema. */
	readonly id?: string;
	readonly root: unknown;
}

interface Walker {
	/** Whether the request rules apply, as well as those for every schema. */
	readonly isRequest: boolean;
	readonly references: References;
	/** The shared schemas a `$ref` may name. */
	readonly shared: SharedSchemas;
	readonly visited: Set<string>;
	readonly violations: string[];
}

interface Node {
	readonly schema: unknown;
	readonly resource: Resource;
	readonly pointer: string;
	/** Whether the schema says what a value may be, rather than tests it. */
	readonly isValue: boolean;
}

function where({ resource, pointer }: Node): string {
	return pointer === '' ? resource.label : `${resource.label}#${pointer}`;
}

function child(node: Node, schema: unknown, path: readonly string[], isValue: boolean): Node {
	const pointer = `${node.pointer}/${path.map((segment) => escapeToken(segment)).join('/')}`;
	return { schema, resource: node.resource, pointer, isValue };
}

function isSharedRoot({ resource, pointer }: Node): boolean {
	return resource.id !== undefined && pointer === '';
}

function isType(type: unknown, name: string): boolean {
	return Array.isArray(type) ? type.includes(name) : type === name;
}

/**
Finds the violations of the rules for every schema, at one node.
@param node - Where the walk is.
@param schema - The schema at that node.
@returns What's wrong there, without saying where.
*/
function keywordViolations(node: Node, schema: SchemaObject): string[] {
	const violations: string[] = [];
	const keys = Object.keys(schema);
	if (Array.isArray(schema.items) || keys.some((key) => tupleKeywords.has(key))) {
		violations.push(
			"is a tuple. The response serialiser can't write one, so use an object (ADR 0009).",
		);
	}
	for (const key of keys) {
		if (rootKeywords.has(key)) {
			if (!isSharedRoot(node)) {
				violations.push(`has ${key}, which only the root of a shared schema may have.`);
			}
		} else if (!keywords.has(key) && !tupleKeywords.has(key)) {
			violations.push(
				`uses ${key}, which isn't in the part of JSON Schema the API keeps to (ADR 0009).`,
			);
		}
	}
	if ('$ref' in schema && keys.length > 1) {
		const beside = keys.filter((key) => key !== '$ref').join(', ');
		violations.push(
			`puts ${beside} beside its $ref. Nothing may sit beside a $ref, because the response serialiser and the OpenAPI document both ignore it (ADR 0009).`,
		);
	}
	return violations;
}

/**
Finds the violations of the request rules, at a node that says what a value may be.
@param schema - The schema at that node.
@returns What's wrong there, without saying where.
*/
function requestViolations(schema: SchemaObject): string[] {
	const violations: string[] = [];
	if (constraints.every((keyword) => schema[keyword] === undefined)) {
		violations.push('accepts any value. Give it a type.');
	}
	if (isType(schema.type, 'object') && schema.additionalProperties !== false) {
		violations.push(
			"is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		);
	}
	if (isType(schema.type, 'array') && schema.items === undefined) {
		violations.push('is an array without items, so its items could be any value.');
	}
	if ('allOf' in schema) {
		violations.push(
			'uses allOf. A request object is one flat object, so compose it with Type.Interface.',
		);
	}
	return violations;
}

function resolvePointer(root: unknown, pointer: string): unknown {
	if (pointer === '') {
		return root;
	}
	if (!pointer.startsWith('/')) {
		return undefined;
	}
	let target = root;
	for (const segment of pointer.slice(1).split('/')) {
		const key = unescapeToken(segment);
		if (typeof target !== 'object' || target === null || !Object.hasOwn(target, key)) {
			return undefined;
		}
		target = (target as Readonly<Record<string, unknown>>)[key];
	}
	return target;
}

/**
Decodes a `$ref`'s fragment, as a URI's is percent-decoded.
@param fragment - The part of the `$ref` after `#`.
@returns The decoded fragment, or nothing when it isn't valid percent-encoding.
*/
function decodeFragment(fragment: string): string | undefined {
	try {
		return decodeURIComponent(fragment);
	} catch {
		return undefined;
	}
}

/**
Finds what a `$ref` names: a JSON Pointer fragment within the schema it's in, or within the shared schema whose whole `$id` it gives. The OpenAPI document and the response serialiser resolve no other kind, such as one relative to a URL `$id`.
@param walker - The walk's state, which collects the violations.
@param node - Where the `$ref` is.
@param reference - The `$ref`'s value.
*/
function follow(walker: Walker, node: Node, reference: string): void {
	const hash = reference.indexOf('#');
	const uri = hash === -1 ? reference : reference.slice(0, hash);
	const fragment = decodeFragment(hash === -1 ? '' : reference.slice(hash + 1));
	const resource: Resource | undefined =
		uri === ''
			? node.resource
			: Object.hasOwn(walker.shared, uri)
				? { label: uri, id: uri, root: walker.shared[uri] }
				: undefined;
	const target =
		resource === undefined || fragment === undefined
			? undefined
			: resolvePointer(resource.root, fragment);
	if (resource === undefined || fragment === undefined || target === undefined) {
		walker.violations.push(
			`${where(node)} refers to ${reference}, which doesn't exist. A $ref is a JSON Pointer fragment, such as #/$defs/Event, or a shared schema's whole $id.`,
		);
	} else if (walker.references === 'follow') {
		walk(walker, { schema: target, resource, pointer: fragment, isValue: node.isValue });
	}
}

function walkChildren(walker: Walker, node: Node, schema: SchemaObject): void {
	// Within a test, every subschema is part of the test.
	const { isValue } = node;
	for (const keyword of valueKeywords) {
		const value = schema[keyword];
		if (value !== undefined && !Array.isArray(value)) {
			walk(walker, child(node, value, [keyword], isValue));
		}
	}
	for (const keyword of valueListKeywords) {
		const list = schema[keyword];
		if (Array.isArray(list)) {
			for (const [index, value] of list.entries()) {
				walk(walker, child(node, value, [keyword, String(index)], isValue));
			}
		}
	}
	for (const keyword of valueMapKeywords) {
		const map = schema[keyword];
		if (isSchemaObject(map)) {
			for (const [name, value] of Object.entries(map)) {
				const property = child(node, value, [keyword, name], isValue);
				// The OpenAPI document shows what a value is, so each property it lists says what it's for.
				if (keyword === 'properties' && isValue && !isDescribed(value)) {
					walker.violations.push(
						`${where(property)} has no description. Describe every property, or make it a $ref to a schema that has one.`,
					);
				}
				walk(walker, property);
			}
		}
	}
	for (const keyword of testKeywords) {
		if (schema[keyword] !== undefined) {
			walk(walker, child(node, schema[keyword], [keyword], false));
		}
	}
	// Checked on its own, a shared schema's `$defs` are checked where they are. Otherwise they're checked where a `$ref` reaches them, by the rules that apply there.
	if (walker.references === 'check' && isSharedRoot(node) && isSchemaObject(schema.$defs)) {
		for (const [name, value] of Object.entries(schema.$defs)) {
			walk(walker, child(node, value, ['$defs', name], true));
		}
	}
	if (typeof schema.$ref !== 'string') {
		return;
	}
	if (walker.references === 'forbid') {
		walker.violations.push(
			`${where(node)} refers to ${schema.$ref}. A header schema is written in full, because its header names are lowercased before it's checked, which a $ref would escape.`,
		);
	} else {
		follow(walker, node, schema.$ref);
	}
}

function walk(walker: Walker, node: Node): void {
	// Each node is checked once, however many ways lead to it, which also stops where a schema refers to itself.
	const key = `${node.resource.id === undefined ? 'part' : 'shared'} ${where(node)} ${String(node.isValue)}`;
	if (walker.visited.has(key)) {
		return;
	}
	walker.visited.add(key);
	const { schema } = node;
	if (isSchemaObject(schema)) {
		const violations = [
			...keywordViolations(node, schema),
			...(walker.isRequest && node.isValue ? requestViolations(schema) : []),
		];
		walker.violations.push(...violations.map((violation) => `${where(node)} ${violation}`));
		walkChildren(walker, node, schema);
	} else if (schema === true && walker.isRequest && node.isValue) {
		walker.violations.push(`${where(node)} accepts any value. Give it a type.`);
	}
}

/** One part of a route, as Fastify compiles it. */
interface RoutePart {
	/** What violations call it, such as `body` or `response 200`. */
	readonly label: string;
	/** Whose rules apply: a request's, for its body, query string and path parameters; its headers'; or a response's. */
	readonly kind: 'request' | 'headers' | 'response';
}

// How each kind of part treats `$ref`s.
const partReferences: Readonly<Record<RoutePart['kind'], References>> = {
	request: 'follow',
	headers: 'forbid',
	response: 'check',
};

/**
Checks one part of a route against the rules.
@param schema - The JSON Schema for that part of the route.
@param part - Which part it is.
@param shared - The shared schemas it can refer to, by `$id`.
@returns What's wrong, each starting with where, such as `body#/properties/name`. Empty when nothing is.
*/
function partViolations(schema: unknown, part: RoutePart, shared: SharedSchemas): string[] {
	const walker: Walker = {
		isRequest: part.kind === 'request',
		references: partReferences[part.kind],
		shared,
		visited: new Set(),
		violations: [],
	};
	walk(walker, {
		schema,
		resource: { label: part.label, root: schema },
		pointer: '',
		isValue: true,
	});
	return walker.violations;
}

/** A route, as Fastify adds it. */
interface Route {
	/** Its method, or methods. */
	readonly method: string | readonly string[];
	/** Its URL, in Fastify's syntax, such as `/v1/polls/:id`. */
	readonly url: string;
	/** Its schemas, and what the OpenAPI document says about it, such as its `summary`. */
	readonly schema?: unknown;
}

/**
Checks what the OpenAPI document says about a route: its summary, its description, each response's description, and its path parameters', which only a params schema can give. A route the document doesn't show, because it's hidden or for HEAD, has nothing to check.
@param route - The route, before the app adds the error responses, which are described already.
@returns What's wrong, each a sentence about the route. Empty when nothing is.
*/
function routeViolations(route: Route): string[] {
	const schema = isSchemaObject(route.schema) ? route.schema : {};
	if (schema.hide === true || route.method === 'HEAD') {
		return [];
	}
	const violations: string[] = [];
	if (!isText(schema.summary)) {
		violations.push('It has no summary.');
	}
	if (!isText(schema.description)) {
		violations.push('It has no description.');
	}
	// A response is its schema, or a `{ description, content }` wrapper, and either has the description at its top. A `$ref` takes the description of the schema it names.
	const responses = isSchemaObject(schema.response) ? Object.entries(schema.response) : [];
	for (const [status, response] of responses) {
		if (!isDescribed(response)) {
			violations.push(`Its response ${status} has no description.`);
		}
	}
	if (schema.params === undefined && pathParameter.test(route.url)) {
		violations.push('Its path has parameters, but it has no params schema to describe them.');
	}
	return violations;
}

/**
Finds the components a shared schema becomes in the OpenAPI document, itself and each of its `$defs`, that have no description.
@param schema - The shared schema.
@param id - Its `$id`.
@returns What's wrong, one for each.
*/
function componentViolations(schema: SchemaObject, id: string): string[] {
	const definitions = isSchemaObject(schema.$defs) ? Object.entries(schema.$defs) : [];
	const components = [
		[id, schema],
		...definitions.map(([key, value]) => [`${id}#/$defs/${escapeToken(key)}`, value] as const),
	] as const;
	return components
		.filter(([, component]) => !isDescribed(component))
		.map(
			([owner]) =>
				`${owner} has no description, which its component in the OpenAPI document needs.`,
		);
}

/**
Checks the names one shared schema and its `$defs` take in the OpenAPI document, and its dialect.
@param schema - The shared schema.
@param id - Its `$id`.
@param claim - Records each name, and reports one that another schema has taken.
@returns What's wrong with its names or its dialect.
*/
function namingViolations(
	schema: SchemaObject,
	id: string,
	claim: (name: string, owner: string) => void,
): string[] {
	const violations: string[] = [];
	const name = nameOf(id);
	if (name === undefined) {
		violations.push(unnameable(id));
	} else {
		claim(name, id);
		// The OpenAPI document hoists each of `$defs` into a component of its own, named after the schema.
		const definitions = isSchemaObject(schema.$defs) ? Object.keys(schema.$defs) : [];
		for (const key of definitions) {
			const hoisted = `${name}-${key}`;
			const owner = `${id}#/$defs/${escapeToken(key)}`;
			if (componentNamePattern.test(hoisted)) {
				claim(hoisted, owner);
			} else {
				violations.push(
					`${owner} can't name a component in the OpenAPI document. A $defs key is made of letters, digits, '.', '-' and '_'.`,
				);
			}
		}
	}
	if (schema.$schema === undefined ? id.startsWith(schemaIdPrefix) : schema.$schema !== dialect) {
		violations.push(`${id} must declare "$schema": "${dialect}" (ADR 0009).`);
	}
	return violations;
}

/** Checks the shared schemas one of an app's contexts holds, by `$id`. */
type SharedSchemaCheck = (schemas: SharedSchemas) => string[];

/**
Builds the check of one app's shared schemas. It checks that each has a name the OpenAPI document can use, and that no two in any of the app's contexts share one; that each, and each of its `$defs`, has a description; that each with a URL `$id` declares its dialect; that each follows the rules for every schema; and that each of its `$ref`s names something that exists.
@returns The check. It remembers what it has checked, because each of the app's contexts holds its own copy of the schemas it inherits, and returns what's wrong with the schemas it hasn't seen before.
*/
function sharedSchemaCheck(): SharedSchemaCheck {
	// Each schema's content by `$id`, and the owner of each name, across the app's contexts.
	const contents = new Map<string, string>();
	const owners = new Map<string, string>();
	const seen = new WeakSet<object>();
	return (schemas) => {
		const walker: Walker = {
			isRequest: false,
			references: 'check',
			shared: schemas,
			visited: new Set(),
			violations: [],
		};
		const { violations } = walker;
		const claim = (name: string, owner: string): void => {
			const previous = owners.get(name);
			if (previous === undefined) {
				owners.set(name, owner);
			} else {
				violations.push(
					`${previous} and ${owner} would both be named ${name} in the OpenAPI document.`,
				);
			}
		};
		// Fastify only holds a schema that has an `$id`, so each is an object.
		const unseen = (Object.values(schemas) as SchemaObject[]).filter(
			(schema) => !seen.has(schema),
		);
		for (const schema of unseen) {
			seen.add(schema);
			const id = String(schema.$id);
			const content = JSON.stringify(schema);
			const previous = contents.get(id);
			if (previous === undefined) {
				contents.set(id, content);
				violations.push(
					...namingViolations(schema, id, claim),
					...componentViolations(schema, id),
				);
				walk(walker, {
					schema,
					resource: { label: id, id, root: schema },
					pointer: '',
					isValue: true,
				});
			} else if (previous !== content) {
				violations.push(`Two different schemas have the $id ${id}.`);
			}
		}
		return violations;
	};
}

/**
Lists what breaks the schema rules, for an error's message.
@param groups - What's wrong, one line each, under the heading of what broke the rules, such as `POST /v1/polls breaks the schema rules`. A heading with nothing under it is left out.
@returns The error, listing each group in turn, or nothing when nothing is wrong.
*/
function rulesBroken(groups: Iterable<readonly [string, readonly string[]]>): Error | undefined {
	const listed = [...groups]
		.filter(([, violations]) => violations.length > 0)
		.map(
			([heading, violations]) =>
				`${heading} (docs/api-conventions.md):\n${violations.map((violation) => `- ${violation}`).join('\n')}`,
		);
	return listed.length === 0 ? undefined : new Error(listed.join('\n'));
}

/**
Throws when a part of a route, or a context's shared schemas, breaks the schema rules, as Fastify compiles it.
@param heading - What broke them, which the error's message starts with.
@param violations - What's wrong, one line each.
@throws An {@link Error} when there are any violations, listing them under `heading`.
*/
function failOn(heading: string, violations: readonly string[]): void {
	const error = rulesBroken([[heading, violations]]);
	if (error !== undefined) {
		throw error;
	}
}

const sharedRulesBroken = "The app's shared schemas break the schema rules";

// Fastify gives a route's methods as a list when it has more than one, even while compiling it.
function routeRulesBroken(method: string | readonly string[], url: string): string {
	return `${[method].flat().join(', ')} ${url} breaks the schema rules`;
}

// Fastify's own options for Ajv (@fastify/ajv-compiler), but where a schema sets additionalProperties: false, an unlisted property is rejected rather than silently dropped. Validation stops at the first failure, so a crafted request can't make it do more work. A `type` may list several types, such as a ballot's, which fails once, where it stands, rather than once for each type it isn't, as an `anyOf` would.
const ajvOptions = {
	coerceTypes: 'array',
	useDefaults: true,
	removeAdditional: false,
	addUsedSchema: false,
	allErrors: false,
	allowUnionTypes: true,
} as const satisfies Options;

type ExternalSchemas = Readonly<Record<string, AnySchema>>;

/** Fastify's factory for an app's validators, which it calls with a context's shared schemas. Each validator it returns is given a route's definition, although Ajv's types call it the schema. */
type ValidatorFactory = (
	externalSchemas: ExternalSchemas,
) => (schema: AnySchema) => ValidateFunction;

/** Fastify's factory for an app's response serialisers, which it calls with a context's shared schemas. */
type SerialiserFactory = ReturnType<typeof SerializerSelector>;

/**
Builds an Ajv for JSON Schema 2020-12 (ADR 0009), holding the app's shared schemas. Fastify's own compiler only speaks draft-07.
@param externalSchemas - The shared schemas, by `$id`.
@param options - How Ajv validates, such as whether it converts types.
@returns The Ajv, with ajv-formats' formats added.
*/
function buildAjv(externalSchemas: ExternalSchemas, options: Options): Ajv2020 {
	const ajv = new Ajv2020(options);
	ajvFormats.default(ajv);
	for (const schema of Object.values(externalSchemas)) {
		ajv.addSchema(schema);
	}
	return ajv;
}

/**
Lowercases the header names a schema lists in `properties` and `required`, wherever they appear in it. Node lowercases the name of every header it receives, and Fastify only does this for its own validator.
@param schema - A header schema, or any part of one.
@returns A copy, with the names lowercased.
*/
function lowercaseHeaderNames(schema: unknown): unknown {
	if (Array.isArray(schema)) {
		return schema.map((item) => lowercaseHeaderNames(item));
	}
	if (typeof schema !== 'object' || schema === null) {
		return schema;
	}
	return Object.fromEntries(
		Object.entries(schema).map(([keyword, value]: [string, unknown]) => {
			if (keyword === 'properties') {
				const properties = Object.entries(value as Record<string, unknown>).map(
					([name, property]) => [name.toLowerCase(), lowercaseHeaderNames(property)],
				);
				return [keyword, Object.fromEntries(properties)];
			}
			return [
				keyword,
				keyword === 'required'
					? (value as readonly string[]).map((name) => name.toLowerCase())
					: lowercaseHeaderNames(value),
			];
		}),
	);
}

/**
Builds the factory for one app's validators. For each set of shared schemas, it builds one Ajv instance that converts types, for the query string, path parameters and headers, which always arrive as text, and one that doesn't, for JSON bodies, so a body's `"5"` or `null` is never accepted as the integer a schema asks for. It builds them once per set, as Fastify's own compiler does.

The shared schemas, and each route part as it compiles, are checked against the schema rules first, so a broken rule is reported rather than whatever Ajv makes of it.
@param checkShared - The app's check of its shared schemas.
@returns The factory, for Fastify's `schemaController`.
*/
function validatorFactory(checkShared: SharedSchemaCheck): ValidatorFactory {
	const built = new Map<string, ReturnType<ValidatorFactory>>();
	return (externalSchemas) => {
		const key = JSON.stringify(externalSchemas);
		const existing = built.get(key);
		if (existing !== undefined) {
			return existing;
		}
		failOn(sharedRulesBroken, checkShared(externalSchemas));
		const converting = buildAjv(externalSchemas, ajvOptions);
		const exact = buildAjv(externalSchemas, { ...ajvOptions, coerceTypes: false });
		const compile: ReturnType<ValidatorFactory> = (schema) => {
			const definition = schema as Parameters<FastifySchemaCompiler<unknown>>[0];
			const part = String(definition.httpPart);
			const kind = part === 'headers' ? 'headers' : 'request';
			failOn(
				routeRulesBroken(definition.method, definition.url),
				partViolations(definition.schema, { label: part, kind }, externalSchemas),
			);
			switch (part) {
				case 'body': {
					return exact.compile(definition.schema as AnySchema);
				}
				case 'headers': {
					return converting.compile(lowercaseHeaderNames(definition.schema) as AnySchema);
				}
				default: {
					return converting.compile(definition.schema as AnySchema);
				}
			}
		};
		built.set(key, compile);
		return compile;
	};
}

/**
Builds the factory for one app's response serialisers, which are Fastify's own, after checking the shared schemas and each response's schema against the schema rules.
@param checkShared - The app's check of its shared schemas.
@returns The factory, for Fastify's `schemaController`.
*/
function serialiserFactory(checkShared: SharedSchemaCheck): SerialiserFactory {
	const buildSerialiser = SerializerSelector();
	return (externalSchemas, options) => {
		const shared = externalSchemas as ExternalSchemas;
		failOn(sharedRulesBroken, checkShared(shared));
		// fast-json-stringify rewrites some schemas for its own Ajv, such as a `propertyNames` that a trace's maps have, and its strict types would warn of each rewrite as the app starts.
		const compile = buildSerialiser(externalSchemas, {
			...options,
			ajv: { ...options?.ajv, strictTypes: false },
		});
		return (definition) => {
			const part = { label: `response ${definition.httpStatus}`, kind: 'response' } as const;
			failOn(
				routeRulesBroken(definition.method, definition.url),
				partViolations(definition.schema, part, shared),
			);
			return compile(definition);
		};
	};
}

/**
The options for the schema rules that Fastify takes only when an app is created: the compilers for its request validators and response serialisers. They check each part of a route, and the shared schemas it can refer to, as Fastify compiles it, which it does while the app gets ready, so a broken rule fails `ready`. Requests are validated by JSON Schema 2020-12 (ADR 0009): a body's values as they are, and the query string, path parameters and headers converted from text to the types their schemas give, with header names in any case.

{@link schemaRules} applies the rest of the rules, so an app needs both.
@returns The options, for one app alone, since the compilers remember the schemas they've checked.
@example
```ts
import Fastify from 'fastify';
const app = Fastify(schemaRuleOptions());
```
@since 0.1.0
*/
export function schemaRuleOptions(): Required<Pick<FastifyServerOptions, 'schemaController'>> {
	const checkShared = sharedSchemaCheck();
	return {
		schemaController: {
			compilersFactory: {
				buildValidator: validatorFactory(checkShared),
				buildSerializer: serialiserFactory(checkShared),
			},
		},
	};
}

/**
The path the API's own routes are under, where `buildApp` registers them, and whose shape the conventions fix. Others, such as `/health` or a plugin's, keep Fastify's defaults.
@since 0.1.0
*/
export const contractPath = '/v1';

/**
Whether a route is one of the API's own, at `/v1` itself or under it.
@param url - The route's URL, in Fastify's syntax.
@returns Whether the rules for the API's own routes apply to it.
*/
function isContract(url: string): boolean {
	return url === contractPath || url.startsWith(`${contractPath}/`);
}

// A route of the API's that declares no query string accepts none, so a misspelt parameter fails loudly instead of being ignored.
const noQuery = Type.Object({}, { additionalProperties: false });

// Methods whose requests carry a body. A route of the API's for one must say what its body is, if only a closed {}.
const writes: ReadonlySet<HTTPMethods> = new Set(['POST', 'PUT', 'PATCH']);

/** A route as it's added, before Fastify compiles its schemas. */
type AddedRoute = Parameters<onRouteHookHandler>[0];

/** A route's schemas, including the query string under Fastify's other name for it, which its types don't list. */
type RouteSchema = FastifySchema & { readonly query?: unknown };

/**
Checks a route of the API's against the rule for those alone: a write must declare its body.
@param route - The route, at `/v1` or under it.
@returns What's wrong, each a sentence about the route. Empty when nothing is.
*/
function contractViolations(route: AddedRoute): string[] {
	const schema: RouteSchema = route.schema ?? {};
	const isBodiless =
		schema.body === undefined && [route.method].flat().some((method) => writes.has(method));
	return isBodiless
		? ['It has no body schema. A write that takes nothing declares a closed {}.']
		: [];
}

/**
Gives a route of the API's that declares no query string a closed one, so that it accepts none.
@param route - The route, at `/v1` or under it, whose schema this replaces.
*/
function closeQuery(route: AddedRoute): void {
	const schema: RouteSchema = route.schema ?? {};
	if (schema.querystring === undefined && schema.query === undefined) {
		route.schema = { ...schema, querystring: noQuery };
	}
}

/**
Applies the schema rules that the compilers from {@link schemaRuleOptions} can't, so an app needs both (docs/api-conventions.md).

- A route of the API's, at `/v1` or under it, that declares no query string accepts none.
- Each route is checked as it's added, against the rules for what the OpenAPI document says about it, and, for one of the API's, the rule that a write declares its body.
- Once the app has loaded, the shared schemas of every one of its contexts are checked, including those no route compiles.

Anything broken fails `ready`. Once the app has loaded, it lists each rule broken under the route or the shared schemas that broke it. A part of a route that breaks a rule fails `ready` before that, as Fastify compiles the part, naming only what that part broke. It sets hooks on the app itself, rather than on a context of its own. Register it before any route or plugin, so that its hooks see each one.
@example
```ts
import Fastify from 'fastify';
const app = Fastify(schemaRuleOptions());
await app.register(schemaRules);
await app.ready();
```
@since 0.1.0
*/
export const schemaRules = fastifyPlugin(
	(app, _options, done) => {
		// What each route breaks, under its heading, in the order the routes were added. They're recorded rather than thrown, since a throw while a plugin's callback adds a route escapes Fastify as an uncaught exception.
		const broken: (readonly [string, readonly string[]])[] = [];
		// Every context's shared schemas, including plugins', since only the contexts with routes have their schemas compiled.
		const contexts: FastifyInstance[] = [app];
		app.addHook('onRegister', (instance) => {
			contexts.push(instance);
		});
		app.addHook('onRoute', (route) => {
			const isOwn = isContract(route.url);
			const violations = [
				...(isOwn ? contractViolations(route) : []),
				...routeViolations(route),
			];
			if (violations.length > 0) {
				broken.push([routeRulesBroken(route.method, route.url), violations]);
			}
			if (isOwn) {
				closeQuery(route);
			}
		});
		app.addHook('onReady', (ready) => {
			const checkShared = sharedSchemaCheck();
			const shared = contexts.flatMap((context) => checkShared(context.getSchemas()));
			ready(rulesBroken([...broken, [sharedRulesBroken, shared]]));
		});
		done();
	},
	{ name: 'schema-rules' },
);
