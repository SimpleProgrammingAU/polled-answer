// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks what lint can't about `@since` (CONTRIBUTING.md, "Versions"), by comparing what a package declares with what its last package release does: that whatever is new says so, and that whatever was there says what it did then. It finds the package's API as lint does, with the selectors in eslint/package-api.ts.

import assert from 'node:assert/strict';
import path from 'node:path';

import { Linter, type Rule } from 'eslint';
import { globalIgnores } from 'eslint/config';
import ts from 'typescript-eslint';

import {
	documentationCommentOf,
	isDocumentationComment,
	tagsOf,
} from '../../eslint/api-comments.ts';
import { nameOf, type NamedNode, type TextOf } from '../../eslint/api-names.ts';
import { apiDeclarations, apiMembers } from '../../eslint/package-api.ts';
import { fetchTags, tagsStarting, type Commit, type Tag } from './git.ts';
import {
	compareVersions,
	exactVersion,
	isReleased,
	releaseVersion,
	unreleased,
	type Version,
} from './versions.ts';
import {
	code,
	documentedCode,
	filesIn,
	ignored,
	packageName,
	packageVersion,
	readText,
	undocumented,
	withoutByteOrderMark,
	type DocumentedCode,
} from './workspace.ts';

/** An `@since` in a doc comment. */
interface SinceTag {
	/** The file it's in, from the root. */
	readonly file: string;
	readonly line: number;
	/** What it says, such as `0.1.0`. */
	readonly text: string;
}

/** Something a doc comment documents. */
interface Item {
	/** Its name, as eslint/api-names.ts gives it, such as `Direction.up`. */
	readonly name: string;
	/** The file it's in, from the root. */
	readonly file: string;
	/** The line its `@since` is on, or that it starts on when it has none. */
	readonly line: number;
	/** What its `@since` says, when it has one. Lint rejects a second. */
	readonly since: string | undefined;
	/**
	What it goes by without an `@since` of its own: the nearest member that holds it, or else the
	statement it's in, or a function's first signature for a later one.
	*/
	readonly holder: Item | undefined;
	/** Whether it's a function's or method's signature alone, or has its body. */
	readonly form: 'signature' | 'body' | undefined;
}

/** What a file declares under one name, exported or not. */
interface Declaration {
	readonly name: string;
	/** The file it's in, from the root. */
	readonly file: string;
	/** Whether it's a type, which can share its name with a value, as a schema's type does. */
	readonly isType: boolean;
	/** Whether it's exported, and so in the package's API itself. */
	readonly isExported: boolean;
	/** Each statement that declares it: one, or an overloaded function's signatures. */
	readonly statements: readonly Item[];
	/** The API's members in it, each after what holds it. */
	readonly members: readonly Item[];
}

/** What some code declares, and each `@since` in it. */
interface Declared {
	readonly declarations: readonly Declaration[];
	readonly tags: readonly SinceTag[];
}

/** A package's files, as they are now or as a release has them. */
interface Files {
	/** Lists those in a directory and the directories in it, from the root. */
	readonly list: (directory: string) => readonly string[];
	/** Reads one, without a byte-order mark. */
	readonly read: (file: string) => string;
}

/** A package release that has a tag here. */
interface Release {
	/** Its version, as its tag writes it. */
	readonly text: string;
	readonly version: Version;
	readonly commit: Commit;
}

/** Something in the package now, and what it was in the last release. */
interface Pair {
	readonly item: Item;
	/** What it was, or nothing when it's new to the API. */
	readonly former: Item | undefined;
	/** Whether the release has anything with its name, as it does for a new signature. */
	readonly isAnother: boolean;
}

/**
Whether something now could be something in the last release.
@typeParam Kind - What both are.
*/
type Test<Kind> = (now: Kind, former: Kind) => boolean;

/** What a package's `@since` tags are checked against. */
interface Basis {
	/** What messages call the last release, such as `@polledanswer/api 0.3.0`. */
	readonly release: string;
	/** Its version, or 0.0.0 before the first. */
	readonly version: Version;
	/** What the `@since` of something new says. */
	readonly next: string;
}

const linter = new Linter();
const typeDeclarations: ReadonlySet<string | undefined> = new Set([
	'TSInterfaceDeclaration',
	'TSTypeAliasDeclaration',
]);

const functionForms: ReadonlyMap<string | undefined, Item['form']> = new Map([
	['TSDeclareFunction', 'signature'],
	['TSEmptyBodyFunctionExpression', 'signature'],
	['FunctionDeclaration', 'body'],
	['FunctionExpression', 'body'],
]);

// The rule that messages cite, and how they list versions.
const rule = 'CONTRIBUTING.md, "Versions"';
const allOf = new Intl.ListFormat('en-AU', { type: 'conjunction' });

// What an overload shows its users: its signatures, and not the implementation below them.
function withoutImplementations(items: readonly Item[]): Item[] {
	const signatures = items.filter(({ form }) => form === 'signature');
	const overloaded = new Set(signatures.map(({ name }) => name));
	return items.filter(({ name, form }) => form !== 'body' || !overloaded.has(name));
}

// What tells one declaration from another. A type and a value with one name are two things.
function keyOf({ name, isType }: Pick<Declaration, 'name' | 'isType'>): string {
	return `${name} ${String(isType)}`;
}

// What an item's `@since` works out to: its own, or the one it goes by.
function versionOf(item: Item): string | undefined {
	let from: Item | undefined = item;
	while (from !== undefined && from.since === undefined) {
		from = from.holder;
	}
	return from?.since;
}

/**
Reads what a file declares, and what of it is the package's API.
@param file - The file's path from the root.
@param text - Its text.
@param ignores - Globs, from the root, for what lint ignores.
@returns Its declarations, and each `@since` in its doc comments, in order, or none of either when
lint ignores the file.
@throws A {@link SyntaxError} when the file doesn't parse.
*/
function declaredIn(file: string, text: string, ignores: readonly string[]): Declared {
	const declarations: Declaration[] = [];
	const tags: SinceTag[] = [];
	const reader: Rule.RuleModule = {
		create: ({ sourceCode }) => {
			const exported = new Set<unknown>();
			const statements = new Map<unknown, Item>();
			const members = new Map<unknown, { statement: unknown; item: Item }>();
			const textOf: TextOf = (node) => sourceCode.getText(node as unknown as Rule.Node);
			const itemAt = (node: Rule.Node, holder: Item | undefined): Item => {
				const named = node as unknown as NamedNode;
				const comment = documentationCommentOf(sourceCode, node);
				const since = comment && tagsOf(comment).find(({ name }) => name === 'since');
				const { type } =
					named.declaration ?? (named.value as NamedNode | undefined) ?? named;
				return {
					name: nameOf(named, textOf),
					file,
					line: since?.line ?? sourceCode.getLoc(node).start.line,
					since: since?.text,
					holder,
					form: functionForms.get(type),
				};
			};
			return {
				Program({ body }) {
					for (const statement of body as Rule.Node[]) {
						const {
							declaration,
							declarations: variables,
							id,
						} = statement as unknown as NamedNode;
						// An import, an export list or an expression declares nothing.
						if (!(declaration ?? variables ?? id)) {
							continue;
						}
						const item = itemAt(statement, undefined);
						const first = statements
							.values()
							.find(({ name, form }) => name === item.name && form === 'signature');
						const holder = item.form === undefined ? undefined : first;
						statements.set(statement, { ...item, holder });
					}
				},
				[apiDeclarations.join(', ')](statement: Rule.Node) {
					exported.add(statement);
				},
				[apiMembers.join(', ')](node: Rule.Node) {
					const ancestors = sourceCode.getAncestors(node);
					const [, statement] = ancestors;
					// What holds a member is visited before it, so it's here already.
					const held = ancestors.findLast((ancestor) => members.has(ancestor));
					const holder = members.get(held)?.item ?? statements.get(statement);
					members.set(node, { statement, item: itemAt(node, holder) });
				},
				'Program:exit'() {
					const parts = [...statements].map(([statement, item]) => {
						const { type, declaration } = statement as NamedNode;
						const held = members
							.values()
							.filter((each) => each.statement === statement);
						return {
							name: item.name,
							item,
							isType: typeDeclarations.has(declaration?.type ?? type),
							isExported: exported.has(statement),
							members: held.map((each) => each.item).toArray(),
						};
					});
					const named = Map.groupBy(parts, keyOf);
					for (const same of named.values()) {
						const [first] = same;
						assert.ok(first);
						const { name, isType, isExported } = first;
						declarations.push({
							name,
							file,
							isType,
							isExported,
							statements: withoutImplementations(same.map((each) => each.item)),
							members: withoutImplementations(same.flatMap((each) => each.members)),
						});
					}
					const found = sourceCode
						.getAllComments()
						.filter(isDocumentationComment)
						.flatMap((comment) => tagsOf(comment))
						.filter(({ name }) => name === 'since');
					tags.push(...found.map(({ line, text: said }) => ({ file, line, text: said })));
				},
			};
		},
	};
	const messages = linter.verify(
		text,
		[
			globalIgnores([...ignores]),
			{
				files: [code],
				languageOptions: { parser: ts.parser },
				linterOptions: { noInlineConfig: true },
				plugins: { since: { rules: { reader } } },
				rules: { 'since/reader': 'error' },
			},
		],
		file,
	);
	const failure = messages.find(({ fatal }) => fatal);
	if (failure !== undefined) {
		throw new SyntaxError(`${file}:${String(failure.line)}: ${failure.message}`);
	}
	return { declarations, tags };
}

// Whether any of some globs matches a file.
function isIn(file: string, globs: readonly string[]): boolean {
	return globs.some((glob) => path.matchesGlob(file, glob));
}

/**
Reads what a package's documented code declares, in the files whose doc comments lint checks.
@param files - The package's files, now or in a release.
@param documented - Where its documented code is.
@param ignores - Globs, from the root, for what else lint ignores.
@returns What they declare, and each `@since` in them.
*/
function declaredBy(
	{ list, read }: Files,
	{ directories, files }: DocumentedCode,
	ignores: readonly string[],
): Declared {
	const all = directories
		.flatMap((directory) => list(directory))
		.filter((file) => isIn(file, files) && !isIn(file, undocumented))
		.map((file) => declaredIn(file, read(file), ignores));
	return {
		declarations: all.flatMap(({ declarations }) => declarations),
		tags: all.flatMap(({ tags }) => tags),
	};
}

/**
Matches things there are now with what they were in the last release, each of those once at most.
@typeParam Kind - What they are.
@param items - Those there are now.
@param formers - Those in the last release.
@param tests - What makes one of each a match, the surest test first.
@returns What each one was, for those that have a match.
*/
function matchesOf<Kind>(
	items: readonly Kind[],
	formers: readonly Kind[],
	tests: readonly Test<Kind>[],
): Map<Kind, Kind> {
	const matches = new Map<Kind, Kind>();
	const left = new Set(formers);
	for (const isMatch of tests) {
		for (const item of items) {
			const former = matches.has(item)
				? undefined
				: left.values().find((each) => isMatch(item, each));
			if (former === undefined) {
				continue;
			}
			matches.set(item, former);
			left.delete(former);
		}
	}
	return matches;
}

// Whether two declarations are both exported, or neither is.
function isAlike(a: Declaration, b: Declaration): boolean {
	return a.isExported === b.isExported;
}

// Whether a declaration could have moved from another file. Every default export without a name is
// called `default`, so nothing says that one did.
function canMove({ name }: Declaration): boolean {
	return name !== 'default';
}

/**
Finds what each declaration was in the last release: the one with its name in the same file, or else
in a file that no longer declares it, which it moved from. When several could have moved, it goes by
what each `@since` says. An export was one there too, since anything else is new to the API. One
that's no longer exported may have been, and the API's members in it are still the same ones.
@param now - What the package declares now.
@param before - What the release declares.
@param next - What the `@since` of something new says.
@returns What each one was, for those that the release has.
*/
function formersOf(
	now: readonly Declaration[],
	before: readonly Declaration[],
	next: string,
): Map<Declaration, Declaration> {
	const sinceOf = ({ statements }: Declaration): string | undefined => statements[0]?.since;
	const tests: Test<Declaration>[] = [
		(a, b) => isAlike(a, b) && a.file === b.file,
		(a, b) => isAlike(a, b) && canMove(a) && sinceOf(a) === sinceOf(b),
		(a, b) => isAlike(a, b) && canMove(a) && sinceOf(a) !== next,
		(a, b) => isAlike(a, b) && canMove(a),
		(a, b) => b.isExported && canMove(a),
	];
	const formers = Map.groupBy(before, keyOf);
	const named = [...Map.groupBy(now, keyOf)];
	return new Map(
		named.flatMap(([key, same]) => [...matchesOf(same, formers.get(key) ?? [], tests)]),
	);
}

// The releases among a package's tags that aren't newer than its version, the newest first.
function releasesIn(tags: readonly Tag[], name: string, version: Version): Release[] {
	return tags
		.flatMap(({ name: tag, commit }) => {
			const text = tag.slice(name.length + 1);
			const released = exactVersion(text);
			return released === undefined || compareVersions(released, version) > 0
				? []
				: [{ text, version: released, commit }];
		})
		.toSorted((a, b) => compareVersions(b.version, a.version));
}

// The versions older than the package's that its `@since` tags name and that have no tag here.
function untaggedIn(
	tags: readonly SinceTag[],
	releases: readonly Release[],
	version: Version,
): Set<string> {
	const named = tags.filter(({ text }) => {
		const since = exactVersion(text);
		return (
			since !== undefined &&
			compareVersions(since, version) < 0 &&
			releases.every((release) => release.text !== text)
		);
	});
	return new Set(named.map(({ text }) => text));
}

// Whether an `@since` names something newer than a version.
function isAfter(since: string, version: Version): boolean {
	const said = exactVersion(since);
	return since === unreleased || (said !== undefined && compareVersions(said, version) > 0);
}

/**
Says what's wrong with an item's `@since`, by the version that it works out to.
@param pair - The item, and what it was in the last release.
@param basis - What it's checked against.
@returns What it should say, or nothing when it's right.
*/
function problemWith(
	{ item, former, isAnother }: Pair,
	{ release, version, next }: Basis,
): string | undefined {
	const { name, holder } = item;
	const now = versionOf(item);
	const expected = former === undefined ? next : versionOf(former);
	if (now === expected) {
		return undefined;
	}
	if (expected === undefined) {
		return now !== undefined && isAfter(now, version)
			? `${name} is in ${release} already, so its \`@since\` names the release that added it`
			: undefined;
	}
	// What an export held goes by nothing once that isn't exported.
	if (now === undefined && former !== undefined && former.since === undefined) {
		return undefined;
	}
	if (holder !== undefined && versionOf(holder) === expected) {
		return `${name} goes by \`@since ${expected}\`, from what it's in, so it needs none of its own`;
	}
	if (former !== undefined) {
		return `${name} has \`@since ${expected}\` in ${release}, so it keeps that`;
	}
	const why = isAnother
		? `there are more of ${name} than in ${release}, so a new one`
		: `${name} isn't in ${release}, so it`;
	return `${why} needs \`@since ${next}\``;
}

// Each violation's message, after the place it's at.
function messagesOf(violations: ReadonlyMap<string, string>): string[] {
	return [...violations].map(([place, message]) => `${place}: ${message}`);
}

/**
Pairs things that share a name with what they were in the last release. Several can, such as an
overload's signatures, or a property that two of a union's types have, and only what each `@since`
works out to tells them apart. So when there are more than there were, the ones that say they're new
are.
@param items - Those there are now.
@param formers - Those in the last release.
@param next - What the `@since` of something new says.
@returns Each one, in order, with what it was.
*/
function pairsOf(items: readonly Item[], formers: readonly Item[], next: string): Pair[] {
	const matches = matchesOf(items, formers, [
		(a, b) => versionOf(a) === versionOf(b),
		(a) => versionOf(a) !== next,
		(a) => a.since !== next,
		() => true,
	]);
	const isAnother = formers.length > 0;
	return items.map((item) => ({ item, former: matches.get(item), isAnother }));
}

/**
Pairs everything whose `@since` needs checking with what it was in the last release: each export, and
each of the API's members. What a new declaration holds isn't new to anything, so when that isn't
exported, and so has no `@since`, a member needs none either.
@param now - What the package declares now.
@param before - What the last release declares.
@param next - What the `@since` of something new says.
@returns Each one, after what it goes by, with what it was.
*/
function allPairs(
	now: readonly Declaration[],
	before: readonly Declaration[],
	next: string,
): Pair[] {
	const formers = formersOf(now, before, next);
	return now.flatMap((declaration) => {
		const { statements, isExported } = declaration;
		const former = formers.get(declaration);
		const formerMembers = Map.groupBy(former?.members ?? [], ({ name }) => name);
		const members = declaration.members.filter(
			(member) => isExported || former !== undefined || versionOf(member) !== undefined,
		);
		const named = [...Map.groupBy(members, ({ name }) => name)];
		return [
			...(isExported ? pairsOf(statements, former?.statements ?? [], next) : []),
			...named.flatMap(([name, same]) => pairsOf(same, formerMembers.get(name) ?? [], next)),
		];
	});
}

/**
Checks each `@since` in a package that has been released against its last package release: the newest
that has a tag here and isn't newer than the package. An export that the release doesn't have says
`Unreleased`, or the package's own version while that has no tag, as on a release PR, when no
`Unreleased` may be left. One that it does have says what it said there. A member that it doesn't
have, of something that it does, has an `@since` of its own, and so does an overload's new signature.
What the release has without one, in something else without one, as every release did before the tags
were added, may gain one that names that release or an older one.
@param root - The repository's root.
@param directory - The package's directory, from there, such as `packages/api`.
@returns A message for each `@since` that's wrong or missing, or one saying why they can't be
compared, or none.
@throws An {@link Error} with what Git says when it can't read a release.
@throws A {@link SyntaxError} when the package's package.json isn't JSON, or a file doesn't parse.
@example
```ts
sinceViolations('.', 'packages/verifier'); // []
```
*/
export function sinceViolations(root: string, directory: string): string[] {
	const folder = path.join(root, directory);
	const version = releaseVersion(packageVersion(folder));
	if (version === undefined || !isReleased(version)) {
		return [];
	}
	const name = packageName(folder);
	const tags = tagsStarting(root, `${name}@`);
	if (typeof tags === 'string') {
		return [
			`${directory}: nothing checks its \`@since\` tags against its last release. ${tags}`,
		];
	}
	const documented = documentedCode(root).find(({ versionedBy }) => versionedBy === directory);
	assert.ok(documented !== undefined);
	const ignores = ignored(root);
	const now = declaredBy(
		{
			list: (each) => filesIn(root, each),
			read: (file) => readText(path.join(root, file)),
		},
		documented,
		ignores,
	);
	const releases = releasesIn(tags, name, version);
	const untagged = untaggedIn(now.tags, releases, version);
	if (untagged.size > 0) {
		return [
			`${directory}: there's no tag here for ${allOf.format(untagged)}, which its \`@since\` tags name, so nothing checks them. Fetch the tags with ${fetchTags}, or correct a version that was never released (${rule}).`,
		];
	}

	const [last] = releases;
	const own = version.join('.');
	const isTagged = last?.text === own;
	const next = isTagged ? unreleased : own;
	const basis: Basis = {
		release: last === undefined ? 'any release' : `${name} ${last.text}`,
		version: last?.version ?? [0, 0, 0],
		next,
	};
	const before = last && {
		list: (each: string) => last.commit.list(each),
		read: (file: string) => withoutByteOrderMark(String(last.commit.read(file))),
	};
	const pairs = allPairs(
		now.declarations,
		before === undefined ? [] : declaredBy(before, documented, ignores).declarations,
		next,
	);
	const violations = new Map<string, string>();
	const wrong = new Set<Item | undefined>();
	for (const pair of pairs) {
		const problem = problemWith(pair, basis);
		if (problem === undefined) {
			continue;
		}
		wrong.add(pair.item);
		const { file, line, since, holder } = pair.item;
		// It goes by something that's wrong itself, so putting that right may put this right.
		if (since === undefined && wrong.has(holder)) {
			continue;
		}
		const not = since === undefined ? '' : `, not \`@since ${since}\``;
		violations.set(`${file}:${String(line)}`, `${problem}${not} (${rule}).`);
	}
	if (isTagged) {
		return messagesOf(violations);
	}
	for (const { file, line, text } of now.tags) {
		const place = `${file}:${String(line)}`;
		if (text === unreleased && !violations.has(place)) {
			violations.set(place, `write \`@since ${own}\`, the version being released (${rule}).`);
		}
	}
	return violations.size === 0
		? []
		: [
				`${directory} is at ${own}, which has no tag here. If it has been released, the messages below may be wrong: fetch its tag with ${fetchTags}. If not, its new \`@since\` tags name it.`,
				...messagesOf(violations),
			];
}
