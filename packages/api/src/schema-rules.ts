// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The rules every schema the API registers follows, and the names shared schemas take in the OpenAPI document (docs/api-conventions.md, "Schemas and the OpenAPI document"; ADRs 0009 and 0010). buildApp checks them as each route registers and before the app is ready, so an app that breaks one never starts.

/** Where every trace and record schema's `$id` starts (ADR 0010). */
export const schemaIdPrefix = 'https://polledanswer.com/schemas/';

/** The dialect of every schema (ADR 0009). */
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

// Without one of these, a schema in a request accepts any value.
const constraints = ['type', 'const', 'enum', '$ref', 'anyOf', 'oneOf', 'allOf'] as const;

type SchemaObject = Readonly<Record<string, unknown>>;

function isSchemaObject(value: unknown): value is SchemaObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Escapes one JSON Pointer reference token (RFC 6901). */
function token(name: string): string {
	return name.replaceAll('~', '~0').replaceAll('/', '~1');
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
@throws When the `$id` is any other URL, or the name has a character OpenAPI doesn't allow.
*/
export function componentName(id: string): string {
	const name = nameOf(id);
	if (name === undefined) {
		throw new Error(unnamable(id));
	}
	return name;
}

function unnamable(id: string): string {
	return `${id} can't name a component in the OpenAPI document. A shared schema's $id is a name made of letters, digits, '.', '-' and '_', or a URL under ${schemaIdPrefix} (ADR 0010).`;
}

/** A schema that `$ref`s resolve within: a part of a route, or a shared schema. */
interface Resource {
	/** What violations call it, such as `body` or the shared schema's `$id`. */
	readonly label: string;
	/** The `$id` that relative `$ref`s resolve against, if it has one. */
	readonly id?: string;
	readonly root: unknown;
}

interface Walker {
	/** Whether the request rules apply, as well as those for every schema. */
	readonly isRequest: boolean;
	/** The shared schemas `$ref`s may name, by `$id`. When absent, `$ref`s aren't followed, because each shared schema is checked on its own. */
	readonly shared?: SchemaObject;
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
	const pointer = `${node.pointer}/${path.map((segment) => token(segment)).join('/')}`;
	return { schema, resource: node.resource, pointer, isValue };
}

function isSharedRoot({ resource, pointer }: Node): boolean {
	return resource.id !== undefined && pointer === '';
}

function isObjectType(type: unknown): boolean {
	return Array.isArray(type) ? type.includes('object') : type === 'object';
}

/** The violations of the rules for every schema, at one node. */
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

/** The violations of the request rules, at a node that says what a value may be. */
function requestViolations(schema: SchemaObject): string[] {
	const violations: string[] = [];
	if (constraints.every((keyword) => schema[keyword] === undefined)) {
		violations.push('accepts any value. Give it a type.');
	}
	if (isObjectType(schema.type) && schema.additionalProperties !== false) {
		violations.push(
			"is an object without additionalProperties: false, so it would accept fields it doesn't list.",
		);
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
		const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
		if (typeof target !== 'object' || target === null || !Object.hasOwn(target, key)) {
			return undefined;
		}
		target = (target as Readonly<Record<string, unknown>>)[key];
	}
	return target;
}

/** Finds the shared schema a `$ref`'s URI names, resolving it as Ajv does against the `$id` of the schema it's in. */
function sharedResource(
	shared: SchemaObject,
	uri: string,
	base: string | undefined,
): Resource | undefined {
	const url = base === undefined ? null : URL.parse(uri, base);
	const id = url === null ? uri : url.href;
	return Object.hasOwn(shared, id) ? { label: id, id, root: shared[id] } : undefined;
}

function follow(walker: Walker, shared: SchemaObject, node: Node, reference: string): void {
	const hash = reference.indexOf('#');
	const uri = hash === -1 ? reference : reference.slice(0, hash);
	const fragment = hash === -1 ? '' : reference.slice(hash + 1);
	const resource = uri === '' ? node.resource : sharedResource(shared, uri, node.resource.id);
	const target = resource === undefined ? undefined : resolvePointer(resource.root, fragment);
	if (resource === undefined || target === undefined) {
		walker.violations.push(`${where(node)} refers to ${reference}, which doesn't exist.`);
		return;
	}
	walk(walker, { schema: target, resource, pointer: fragment, isValue: node.isValue });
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
				walk(walker, child(node, value, [keyword, name], isValue));
			}
		}
	}
	for (const keyword of testKeywords) {
		if (schema[keyword] !== undefined) {
			walk(walker, child(node, schema[keyword], [keyword], false));
		}
	}
	if (walker.shared === undefined) {
		// Checked on its own, a shared schema's `$defs` are checked where they are. Otherwise they're checked where a `$ref` reaches them, by the rules that apply there.
		if (isSchemaObject(schema.$defs) && isSharedRoot(node)) {
			for (const [name, value] of Object.entries(schema.$defs)) {
				walk(walker, child(node, value, ['$defs', name], true));
			}
		}
	} else if (typeof schema.$ref === 'string') {
		follow(walker, walker.shared, node, schema.$ref);
	}
}

function walk(walker: Walker, node: Node): void {
	// Each node is checked once, however many ways lead to it, which also stops where a schema refers to itself.
	const key = `${where(node)} ${String(node.isValue)}`;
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

/** A route's schemas, as Fastify's `onRoute` hook holds them. `query` is Fastify's other name for `querystring`. */
export interface RouteSchemas {
	readonly body?: unknown;
	readonly querystring?: unknown;
	readonly query?: unknown;
	readonly params?: unknown;
	readonly headers?: unknown;
	readonly response?: unknown;
}

function schemaOf(media: unknown): unknown {
	return isSchemaObject(media) ? media.schema : undefined;
}

/** The schemas in one part of a route, which is a schema itself or, as Fastify allows for bodies and responses, one per media type under `content`. */
function mediaSchemas(label: string, definition: unknown): (readonly [string, unknown])[] {
	if (isSchemaObject(definition) && isSchemaObject(definition.content)) {
		const media = Object.entries(definition.content);
		return media.map(([type, content]) => [`${label} ${type}`, schemaOf(content)]);
	}
	return definition === undefined ? [] : [[label, definition]];
}

/**
Checks one route's schemas, and the shared schemas they refer to, against the rules.
@param schemas - The route's schemas.
@param shared - The shared schemas the route can refer to, by `$id`.
@returns What's wrong, each starting with where, such as `body#/properties/name`. Empty when nothing is.
*/
export function routeViolations(schemas: RouteSchemas, shared: SchemaObject): string[] {
	const responses = isSchemaObject(schemas.response) ? Object.entries(schemas.response) : [];
	const parts: (readonly [string, unknown, boolean])[] = [
		...mediaSchemas('body', schemas.body).map(
			([label, schema]) => [label, schema, true] as const,
		),
		['querystring', schemas.querystring ?? schemas.query, true],
		['params', schemas.params, true],
		// Headers stay open, because clients and proxies add their own.
		['headers', schemas.headers, false],
		...responses.flatMap(([status, definition]) => {
			return mediaSchemas(`response ${status}`, definition).map(
				([label, schema]) => [label, schema, false] as const,
			);
		}),
	];
	const violations: string[] = [];
	for (const [label, schema, isRequest] of parts) {
		if (schema === undefined) {
			continue;
		}
		const walker: Walker = { isRequest, shared, visited: new Set(), violations };
		walk(walker, { schema, resource: { label, root: schema }, pointer: '', isValue: true });
	}
	return violations;
}

/** Checks one shared schema's name, `$defs` names and dialect, and the rules for every schema. `claim` records each name it takes in the OpenAPI document. */
function sharedSchemaViolationsOf(
	schema: SchemaObject,
	id: string,
	claim: (name: string, owner: string) => void,
): string[] {
	const violations: string[] = [];
	const name = nameOf(id);
	if (name === undefined) {
		violations.push(unnamable(id));
	} else {
		claim(name, id);
		// The OpenAPI document hoists each of `$defs` into a component of its own, named after the schema.
		const definitions = isSchemaObject(schema.$defs) ? Object.keys(schema.$defs) : [];
		for (const key of definitions) {
			const hoisted = `${name}-${key}`;
			const owner = `${id}#/$defs/${token(key)}`;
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
	const walker: Walker = { isRequest: false, visited: new Set(), violations };
	walk(walker, { schema, resource: { label: id, id, root: schema }, pointer: '', isValue: true });
	return violations;
}

/**
Checks an app's shared schemas: that each has a name the OpenAPI document can use, and no two share one; that each with a URL `$id` declares its dialect; and that each follows the rules for every schema.
@param contexts - The shared schemas of each of the app's contexts, by `$id`, as `getSchemas()` returns them. A schema a context inherits is checked once.
@returns What's wrong. Empty when nothing is.
*/
export function sharedSchemaViolations(
	contexts: Iterable<Readonly<Record<string, unknown>>>,
): string[] {
	const violations: string[] = [];
	const owners = new Map<string, string>();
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
	// Each context holds its own copy of the schemas it inherits, so schemas are told apart by their content. Fastify only holds a schema that has an `$id`, so each is an object.
	const contents = new Map<string, string>();
	const schemas = [...contexts].flatMap((context) => Object.values(context) as SchemaObject[]);
	for (const schema of schemas) {
		const id = String(schema.$id);
		const content = JSON.stringify(schema);
		const previous = contents.get(id);
		if (previous === undefined) {
			contents.set(id, content);
			violations.push(...sharedSchemaViolationsOf(schema, id, claim));
		} else if (previous !== content) {
			violations.push(`Two different schemas have the $id ${id}.`);
		}
	}
	return violations;
}
