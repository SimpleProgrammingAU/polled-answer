// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Checks what lint can't about `@since` (CONTRIBUTING.md, "Versions"), by comparing what a package declares with what its last package release does: that whatever is new says so, and that whatever was there says what it did then. It finds the package's API as lint does, with the selectors in eslint/package-api.ts.

import assert from 'node:assert/strict';
import path from 'node:path';

import { Linter, type Rule } from 'eslint';
import ts from 'typescript-eslint';

import {
	documentationCommentOf,
	isDocumentationComment,
	tagsOf,
} from '../../eslint/api-comments.ts';
import { nameOf, type NamedNode } from '../../eslint/api-names.ts';
import { apiDeclarations, apiMembers } from '../../eslint/package-api.ts';
import { tagsStarting, type Commit, type Tag } from './git.ts';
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
}

/** A member of the package's API. */
interface Member extends Item {
	/** The nearest member that holds it, when one does. */
	readonly holder: Member | undefined;
}

/** What a top-level statement declares, exported or not. */
interface Declaration extends Item {
	/** Whether it's a type, which can share its name with a value, as a schema's type does. */
	readonly isType: boolean;
	/** Whether it's exported, and so in the package's API itself. */
	readonly isExported: boolean;
	/** The API's members in it, by name. */
	readonly members: ReadonlyMap<string, Member>;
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

const linter = new Linter();
const typeDeclarations: ReadonlySet<string | undefined> = new Set([
	'TSInterfaceDeclaration',
	'TSTypeAliasDeclaration',
]);

// The rule that messages cite, how they list versions, and how to get a tag that isn't here.
const rule = 'CONTRIBUTING.md, "Versions"';
const allOf = new Intl.ListFormat('en-AU', { type: 'conjunction' });
const fetchTags =
	'git fetch --tags https://github.com/SimpleProgrammingAU/polled-answer.git (CONTRIBUTING.md, "Getting set up")';

// Whether two declarations are of the same thing, whichever module each is in. A type and a value
// with one name are two things.
function isSame(a: Declaration, b: Declaration): boolean {
	return a.name === b.name && a.isType === b.isType;
}

/**
Reads what a file declares, and what of it is the package's API. An overloaded function, or method,
goes by its first signature.
@param file - The file's path from the root.
@param text - Its text.
@returns Its declarations, and each `@since` in its doc comments, in order.
@throws A {@link SyntaxError} when the file doesn't parse.
*/
function declaredIn(file: string, text: string): Declared {
	const declarations: Declaration[] = [];
	const tags: SinceTag[] = [];
	const reader: Rule.RuleModule = {
		create: ({ sourceCode }) => {
			const exported = new Set<unknown>();
			const members = new Map<unknown, { statement: unknown; member: Member }>();
			const itemAt = (node: Rule.Node): Item => {
				const comment = documentationCommentOf(sourceCode, node);
				const since = comment && tagsOf(comment).find(({ name }) => name === 'since');
				return {
					name: nameOf(node as unknown as NamedNode),
					file,
					line: since?.line ?? sourceCode.getLoc(node).start.line,
					since: since?.text,
				};
			};
			return {
				[apiDeclarations.join(', ')](statement: Rule.Node) {
					exported.add(statement);
				},
				[apiMembers.join(', ')](node: Rule.Node) {
					const ancestors = sourceCode.getAncestors(node);
					// What holds a member is visited before it, so it's here already.
					const holder = ancestors.findLast((ancestor) => members.has(ancestor));
					const member = { ...itemAt(node), holder: members.get(holder)?.member };
					members.set(node, { statement: ancestors[1], member });
				},
				'Program:exit'(program) {
					for (const statement of program.body as Rule.Node[]) {
						const {
							type,
							declaration,
							declarations: variables,
							id,
						} = statement as unknown as NamedNode;
						// An import, an export list or an expression declares nothing.
						if (!(declaration ?? variables ?? id)) {
							continue;
						}
						const held = members
							.values()
							.filter((each) => each.statement === statement)
							.map(({ member }) => [member.name, member] as const)
							.toArray();
						const declared: Declaration = {
							...itemAt(statement),
							isType: typeDeclarations.has(declaration?.type ?? type),
							isExported: exported.has(statement),
							// Reversed, so that the first with a name is the one that stays.
							members: new Map(held.toReversed()),
						};
						if (declarations.every((other) => !isSame(other, declared))) {
							declarations.push(declared);
						}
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

// What a package's documented code declares, in the files whose doc comments lint checks.
function declaredBy({ list, read }: Files, { directories, files }: DocumentedCode): Declared {
	const all = directories
		.flatMap((directory) => list(directory))
		.filter((file) => isIn(file, files) && !isIn(file, undocumented))
		.map((file) => declaredIn(file, read(file)));
	return {
		declarations: all.flatMap(({ declarations }) => declarations),
		tags: all.flatMap(({ tags }) => tags),
	};
}

/**
Finds what a declaration was in the last release: the one with its name in the same file, or else in
a file that no longer declares it, which it moved from.
@param declaration - The declaration, as it is now.
@param before - What the release declares.
@param now - What the package declares now.
@returns What it was, or nothing when the release doesn't have it.
*/
function formerOf(
	declaration: Declaration,
	before: readonly Declaration[],
	now: readonly Declaration[],
): Declaration | undefined {
	const same = before.filter((other) => isSame(other, declaration));
	const isStillIn = (file: string): boolean =>
		now.some((other) => other.file === file && isSame(other, declaration));
	return (
		same.find(({ file }) => file === declaration.file) ??
		same.find(({ file }) => !isStillIn(file))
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

// Whether an `@since` names something newer than a release.
function isAfter(since: string | undefined, { version }: Release): boolean {
	const said = since === undefined ? undefined : exactVersion(since);
	return since === unreleased || (said !== undefined && compareVersions(said, version) > 0);
}

/**
Says what's wrong with an item's `@since`.
@param item - The item, as it is now.
@param former - What it was in the last release, or nothing when it's new to the API.
@param last - The last release, or nothing before the first.
@param next - What a new item's `@since` says.
@param packageText - The package's name.
@returns What it should say, or nothing when it's right.
*/
function problemWith(
	{ name, since }: Item,
	former: Item | undefined,
	last: Release | undefined,
	next: string,
	packageText: string,
): string | undefined {
	const release = last === undefined ? 'any release' : `${packageText} ${last.text}`;
	if (former === undefined || last === undefined) {
		return since === next
			? undefined
			: `${name} isn't in ${release}, so it needs \`@since ${next}\``;
	}
	if (former.since !== undefined) {
		return since === former.since
			? undefined
			: `${name} has \`@since ${former.since}\` in ${release}, so it keeps that`;
	}
	return isAfter(since, last)
		? `${name} is in ${release} already, so its \`@since\` names the release that added it`
		: undefined;
}

// Each violation's message, after the place it's at.
function messagesOf(violations: ReadonlyMap<string, string>): string[] {
	return [...violations].map(([place, message]) => `${place}: ${message}`);
}

/**
Pairs what needs its `@since` checked with what it was in the last release: each export, and each
member of something that release has too. A member that a new one holds goes by that one.
@param now - What the package declares now.
@param before - What the last release declares.
@returns Each item, with what it was, or nothing when it's new to the API.
*/
function pairsOf(
	now: readonly Declaration[],
	before: readonly Declaration[],
): (readonly [now: Item, former: Item | undefined])[] {
	return now.flatMap((declaration) => {
		const found = formerOf(declaration, before, now);
		// Something that wasn't exported before is new to the API, and its members go by it.
		const former = declaration.isExported && found?.isExported !== true ? undefined : found;
		const own = declaration.isExported ? [[declaration, former] as const] : [];
		if (former === undefined) {
			return own;
		}
		const members = declaration.members
			.values()
			.filter(({ holder }) => holder === undefined || former.members.has(holder.name))
			.map((member) => [member, former.members.get(member.name)] as const);
		return [...own, ...members];
	});
}

/**
Checks each `@since` in a package that has been released against its last package release: the newest
that has a tag here and isn't newer than the package. An export that the release doesn't have says
`Unreleased`, or the package's own version while that has no tag, as on a release PR, when no
`Unreleased` may be left. One that it does have says what it said there. A member that it doesn't
have, of something that it does, has an `@since` of its own. What the release has without one, as
every release did before the tags were added, may gain one that names that release or an older one.
Review checks an overload's later signatures, since they share the first one's name.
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
	const now = declaredBy(
		{
			list: (each) => filesIn(root, each),
			read: (file) => readText(path.join(root, file)),
		},
		documented,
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
	const before = last && {
		list: (each: string) => last.commit.list(each),
		read: (file: string) => withoutByteOrderMark(String(last.commit.read(file))),
	};
	const pairs = pairsOf(
		now.declarations,
		before === undefined ? [] : declaredBy(before, documented).declarations,
	);
	const violations = new Map<string, string>();
	for (const [item, former] of pairs) {
		const problem = problemWith(item, former, last, next, name);
		if (problem === undefined) {
			continue;
		}
		const not = item.since === undefined ? '' : `, not \`@since ${item.since}\``;
		violations.set(`${item.file}:${String(item.line)}`, `${problem}${not} (${rule}).`);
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
				...messagesOf(violations),
				`${directory} is at ${own}, which has no tag here, so its new \`@since\` tags name it. If it has been released, fetch its tag with ${fetchTags}.`,
			];
}
