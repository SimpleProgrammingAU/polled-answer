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
	type Tag as ApiTag,
} from '../../eslint/api-comments.ts';
import { nameOf, type NamedNode } from '../../eslint/api-names.ts';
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
	/** What the `@since` that it goes by without one of its own says, when what it's in has one. */
	readonly heldSince: string | undefined;
	/** Whether it's a function's or method's signature, without a body, as an overload's are. */
	readonly isSignature: boolean;
}

/** A member of the package's API. */
interface Member extends Item {
	/** The nearest member that holds it, when one does. */
	readonly holder: Member | undefined;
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
	readonly members: readonly Member[];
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
	/** Whether the release has something else with its name, as it does for a new signature. */
	readonly isAnother: boolean;
}

/** What a package's `@since` tags are checked against. */
interface Basis {
	/** What messages call the last release, such as `@polledanswer/api 0.3.0`. */
	readonly release: string;
	/** Its version, or nothing before the first. */
	readonly version: Version | undefined;
	/** What the `@since` of something new says. */
	readonly next: string;
}

const linter = new Linter();
const typeDeclarations: ReadonlySet<string | undefined> = new Set([
	'TSInterfaceDeclaration',
	'TSTypeAliasDeclaration',
]);

const signatures: ReadonlySet<string | undefined> = new Set([
	'TSDeclareFunction',
	'TSEmptyBodyFunctionExpression',
]);

// The rule that messages cite, and how they list versions.
const rule = 'CONTRIBUTING.md, "Versions"';
const allOf = new Intl.ListFormat('en-AU', { type: 'conjunction' });

// What an overload shows its users: its signatures, and not the implementation below them.
function withoutImplementations<Kind extends Item>(items: readonly Kind[]): Kind[] {
	const overloaded = new Set(
		items.filter(({ isSignature }) => isSignature).map(({ name }) => name),
	);
	return items.filter(({ name, isSignature }) => isSignature || !overloaded.has(name));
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
			const members = new Map<unknown, { statement: unknown; member: Member }>();
			const sinceAt = (node: Rule.Node): ApiTag | undefined => {
				const comment = documentationCommentOf(sourceCode, node);
				return comment && tagsOf(comment).find(({ name }) => name === 'since');
			};
			const itemAt = (node: Rule.Node, heldSince?: string): Item => {
				const since = sinceAt(node);
				const { declaration, value } = node as unknown as NamedNode;
				return {
					name: nameOf(node as unknown as NamedNode),
					file,
					line: since?.line ?? sourceCode.getLoc(node).start.line,
					since: since?.text,
					heldSince,
					isSignature: signatures.has(
						(declaration ?? (value as NamedNode | undefined))?.type,
					),
				};
			};
			return {
				[apiDeclarations.join(', ')](statement: Rule.Node) {
					exported.add(statement);
				},
				[apiMembers.join(', ')](node: Rule.Node) {
					const ancestors = sourceCode.getAncestors(node) as Rule.Node[];
					const [, statement] = ancestors;
					assert.ok(statement);
					// What holds a member is visited before it, so it's here already.
					const held = ancestors.findLast((ancestor) => members.has(ancestor));
					const holder = members.get(held)?.member;
					const heldSince = holder
						? (holder.since ?? holder.heldSince)
						: sinceAt(statement)?.text;
					const member = { ...itemAt(node, heldSince), holder };
					members.set(node, { statement, member });
				},
				'Program:exit'(program) {
					// An import, an export list or an expression declares nothing.
					const declaring = (program.body as Rule.Node[]).filter((statement) => {
						const {
							declaration,
							declarations: variables,
							id,
						} = statement as unknown as NamedNode;
						return declaration ?? variables ?? id;
					});
					const kinds = declaring.map((statement) => {
						const { type, declaration } = statement as unknown as NamedNode;
						return {
							item: itemAt(statement),
							isType: typeDeclarations.has(declaration?.type ?? type),
							isExported: exported.has(statement),
							held: members
								.values()
								.filter((each) => each.statement === statement)
								.map(({ member }) => member)
								.toArray(),
						};
					});
					const named = Map.groupBy(
						kinds,
						({ item, isType }) => `${item.name} ${String(isType)}`,
					);
					for (const same of named.values()) {
						const [first] = same;
						assert.ok(first);
						const { item, isType, isExported } = first;
						// A later signature goes by the first one, as a member of it.
						const later = same
							.slice(1)
							.map((each) => ({ ...each.item, heldSince: item.since }));
						declarations.push({
							name: item.name,
							file,
							isType,
							isExported,
							statements: withoutImplementations([item, ...later]),
							members: withoutImplementations(same.flatMap(({ held }) => held)),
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
Finds what a declaration was in the last release: the one with its name in the same file, or else in
a file that no longer declares it, which it moved from. A type and a value with one name are two
things. An export was one there too, since anything else is new to the API. A declaration that isn't
exported may have been, and the API's members in it are still the same ones.
@param declaration - The declaration, as it is now.
@param before - What the release declares.
@param now - What the package declares now.
@returns What it was, or nothing when the release doesn't have it.
*/
function formerOf(
	{ name, file, isType, isExported }: Declaration,
	before: readonly Declaration[],
	now: readonly Declaration[],
): Declaration | undefined {
	const formerThatIs = (wasExported: boolean): Declaration | undefined => {
		const isSame = (other: Declaration): boolean =>
			other.name === name && other.isType === isType && other.isExported === wasExported;
		const same = before.filter((other) => isSame(other));
		const isStillIn = (place: string): boolean =>
			now.some((other) => other.file === place && isSame(other));
		return (
			same.find((other) => other.file === file) ??
			same.find((other) => !isStillIn(other.file))
		);
	};
	return formerThatIs(isExported) ?? formerThatIs(true);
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
function isAfter(since: string | undefined, version: Version): boolean {
	const said = since === undefined ? undefined : exactVersion(since);
	return since === unreleased || (said !== undefined && compareVersions(said, version) > 0);
}

/**
Says what's wrong with an item's `@since`.
@param pair - The item, and what it was in the last release.
@param basis - What it's checked against.
@returns What it should say, or nothing when it's right.
*/
function problemWith(
	{ item: { name, since }, former, isAnother }: Pair,
	{ release, version, next }: Basis,
): string | undefined {
	if (former === undefined || version === undefined) {
		const why = isAnother
			? `there are more of ${name} than in ${release}, so a new one`
			: `${name} isn't in ${release}, so it`;
		return since === next ? undefined : `${why} needs \`@since ${next}\``;
	}
	if (former.since !== undefined) {
		return since === former.since
			? undefined
			: `${name} has \`@since ${former.since}\` in ${release}, so it keeps that`;
	}
	if (former.heldSince !== undefined) {
		return since === undefined
			? undefined
			: `${name} goes by \`@since ${former.heldSince}\` in ${release}, from what it's in, so it needs none of its own`;
	}
	return isAfter(since, version)
		? `${name} is in ${release} already, so its \`@since\` names the release that added it`
		: undefined;
}

// Each violation's message, after the place it's at.
function messagesOf(violations: ReadonlyMap<string, string>): string[] {
	return [...violations].map(([place, message]) => `${place}: ${message}`);
}

/**
Pairs things that share a name with what they were in the last release. Several can, such as an
overload's signatures, or a property that two of a union's types have, and nothing else tells them
apart. So each goes with one that says what it does, and when there are more than there were, the
ones that say they're new are.
@param items - Those there are now.
@param formers - Those in the last release.
@param next - What the `@since` of something new says.
@returns Each one, in order, with what it was.
*/
function pairsOf(items: readonly Item[], formers: readonly Item[], next: string): Pair[] {
	const left = [...formers];
	const formerly = new Map<Item, Item | undefined>();
	for (const item of items) {
		const index = left.findIndex(({ since }) => since === item.since);
		if (index === -1) {
			continue;
		}
		formerly.set(item, left[index]);
		left.splice(index, 1);
	}
	const saysNew = ({ since }: Item): number => Number(since === next);
	const changed = items
		.filter((item) => !formerly.has(item))
		.toSorted((a, b) => saysNew(a) - saysNew(b));
	for (const [index, item] of changed.entries()) {
		formerly.set(item, left[index]);
	}
	const isAnother = formers.length > 0;
	return items.map((item) => ({ item, former: formerly.get(item), isAnother }));
}

/**
Pairs a declaration's members with what they were in the last release. What a new member holds goes
by that member, so it's left out.
@param members - The members there are now, each after what holds it.
@param formers - Those in the last release.
@param next - What the `@since` of something new says.
@returns Each member that nothing new holds, with what it was.
*/
function memberPairs(members: readonly Member[], formers: readonly Member[], next: string): Pair[] {
	const added = new Set<Item | undefined>();
	// Every member with a name comes before any that one of them holds, so what's new is known by then.
	const named = Map.groupBy(members, ({ name }) => name);
	const pairs: Pair[] = [];
	for (const [name, same] of named) {
		const found = pairsOf(
			same.filter(({ holder }) => !added.has(holder)),
			formers.filter((former) => former.name === name),
			next,
		);
		pairs.push(...found);
		const known = found.filter(({ former }) => former !== undefined);
		const old = new Set(known.map(({ item }) => item));
		for (const member of same) {
			if (!old.has(member)) {
				added.add(member);
			}
		}
	}
	return pairs;
}

/**
Pairs everything whose `@since` needs checking with what it was in the last release: each export, and
each member of something that release has too.
@param now - What the package declares now.
@param before - What the last release declares.
@param next - What the `@since` of something new says.
@returns Each one, with what it was.
*/
function allPairs(
	now: readonly Declaration[],
	before: readonly Declaration[],
	next: string,
): Pair[] {
	return now.flatMap((declaration) => {
		const { statements, members, isExported } = declaration;
		const former = formerOf(declaration, before, now);
		return [
			...(isExported ? pairsOf(statements, former?.statements ?? [], next) : []),
			...(former ? memberPairs(members, former.members, next) : []),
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
		version: last?.version,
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
	for (const pair of pairs) {
		const problem = problemWith(pair, basis);
		if (problem === undefined) {
			continue;
		}
		const { file, line, since } = pair.item;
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
