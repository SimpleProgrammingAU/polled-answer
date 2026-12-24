// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Where a link in Markdown leads, worked out as the link rules (eslint/markdown-links.ts) and `pnpm check:methods` both need it.

import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
	followedLinkTargets,
	linkTargets,
	nodesIn,
	parseMarkdown,
	sectionsIn,
} from './markdown.ts';
import { isSamePath } from './workspace.ts';

/** Where a relative link leads. */
export interface Target {
	/**
	The file or directory, or nothing when its URL names none on this machine, as when it has a
	host, or on Windows no drive.
	*/
	readonly file: string | undefined;
	/** The fragment, decoded, or nothing when there's none. */
	readonly fragment: string | undefined;
}

// A URL with a scheme, such as `https:` or `mailto:`, or a protocol-relative one. Lint never
// fetches these, so it stays offline and gives the same result every time.
const external = /^(?:[a-z][a-z\d+\-.]*:|\/\/)/iv;

/**
Percent-decodes part of a URL, as a browser does a fragment to find the heading it names.
@param text - The part, such as a path or a fragment.
@returns It decoded, or as written when it holds a malformed escape.
*/
function decode(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/**
Works out the file a `file:` URL names, with this platform's separators, so `/C:/docs` is `C:\docs`
on Windows.
@param url - A link's URL, resolved.
@returns The file, decoded, or nothing when `fileURLToPath` can't give one: when an escape is
malformed or encodes a separator (a `/`, and on Windows a `\`), when the URL has a host, except on
Windows, or on Windows when it has no drive.
*/
function fileOf(url: URL): string | undefined {
	try {
		return fileURLToPath(url);
	} catch {
		return undefined;
	}
}

/**
Resolves a relative link's URL against the file it's in, or the repository's root when it starts with `/`.
@param root - The repository's root.
@param from - The file the link is in.
@param url - The link's URL, as written.
@returns The `file:` URL it names.
*/
function resolve(root: string, from: string, url: string): URL {
	return url.startsWith('/')
		? new URL(`.${url}`, pathToFileURL(`${root}/`))
		: new URL(url, pathToFileURL(from));
}

/**
Works out where a link in a Markdown file leads: to which file or directory, if any, and to which fragment. A link that starts with `/` starts from the repository's root, and an external link, or an empty one, leads nowhere here.
@param root - The repository's root, an absolute path.
@param from - The absolute path of the file the link is in.
@param url - The link's URL, as written.
@returns Where it leads, or nothing when it's external or empty.
@example
```ts
import path from 'node:path';
const root = process.cwd();
const { fragment } = linkTarget(root, path.join(root, 'docs/roadmap.md'), 'methods/references.md#zwicker-2016') ?? {}; // 'zwicker-2016'
```
*/
export function linkTarget(root: string, from: string, url: string): Target | undefined {
	if (url === '' || external.test(url)) {
		return undefined;
	}
	const resolved = resolve(root, from, url);
	return {
		// When the link's escapes can't be decoded, it keeps them as written, so it names a file that doesn't exist. Only its own are kept, not those of the folder it's in, such as the `%20` of a space.
		file: fileOf(resolved) ?? fileOf(resolve(root, from, url.replaceAll('%', '%25'))),
		fragment: resolved.hash === '' ? undefined : decode(resolved.hash.slice(1)),
	};
}

/**
Says whether a link leads to a file.
@param target - Where the link leads.
@param file - An absolute path, compared with `isSamePath`.
@returns Whether it does.
@example
```ts
import path from 'node:path';
const root = process.cwd();
isAt(linkTarget(root, path.join(root, 'docs/roadmap.md'), '/docs/methods/README.md'), path.join(root, 'docs/methods/README.md')); // true
```
*/
export function isAt(target: Target | undefined, file: string): boolean {
	return target?.file !== undefined && isSamePath(target.file, file);
}

/**
Finds the fragments that links in a page name in a file, as `references.md#<id>` names a reference.
@param root - The repository's root, an absolute path.
@param pageFile - The page's path from the repository's root.
@param urls - The links' targets, as written in the page.
@param file - The file the links lead to, from the repository's root.
@returns The fragments, decoded.
*/
function fragmentsIn(
	root: string,
	pageFile: string,
	urls: readonly string[],
	file: string,
): ReadonlySet<string> {
	const from = path.join(root, pageFile);
	const to = path.join(root, file);
	const linked = new Set<string>();
	for (const url of urls) {
		const target = linkTarget(root, from, url);
		if (target?.fragment !== undefined && isAt(target, to)) {
			linked.add(target.fragment);
		}
	}
	return linked;
}

/**
Finds the fragments that a page's links name in a file, as `fragmentsIn` does.
@param root - The repository's root, an absolute path.
@param pageFile - The page's path from the repository's root.
@param page - The page's text.
@param file - The file the links lead to, from the repository's root.
@returns The fragments, decoded.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const linked = linkedFragments(process.cwd(), 'docs/roadmap.md', 'See [Zwicker (2016)](methods/references.md#zwicker-2016).', 'docs/methods/references.md'); // new Set(['zwicker-2016'])
```
*/
export function linkedFragments(
	root: string,
	pageFile: string,
	page: string,
	file: string,
): ReadonlySet<string> {
	return fragmentsIn(root, pageFile, linkTargets(parseMarkdown(page, pageFile)), file);
}

/**
Finds the fragments that a spec version's page links to in a file from its normative sections, or from its explanatory ones, whether a link gives its target or refers to a definition elsewhere on the page. Only a normative section's links name what they lead to, as a page names a golden dataset by linking `datasets.md#<id>` from one.
@param root - The repository's root, an absolute path, which the page's links resolve against.
@param pageFile - The page's path from the repository's root.
@param page - The page's text.
@param target - The file the links lead to, from the repository's root.
@param sections - Which of the page's sections to read the links in.
@returns The fragments the links lead to, decoded.
@throws An {@link AssertionError} when the Markdown parser fails.
@example
```ts
const page = '## Rules\n\nSee [it](../../references.md#zwicker-2016).\n\n## About\n\n_This section is explanatory._';
const linked = fragmentsLinkedFromSections(process.cwd(), 'docs/methods/specs/borda/1.md', page, 'docs/methods/references.md', 'normative'); // new Set(['zwicker-2016'])
```
*/
export function fragmentsLinkedFromSections(
	root: string,
	pageFile: string,
	page: string,
	target: string,
	sections: 'normative' | 'explanatory',
): ReadonlySet<string> {
	const tree = parseMarkdown(page, pageFile);
	// A reference link follows the first definition of its identifier, so each later one is set first.
	const definitions = new Map(
		nodesIn(tree)
			.flatMap((node) =>
				node.type === 'definition' ? [[node.identifier, node.url] as const] : [],
			)
			.toReversed(),
	);
	const urls = sectionsIn(tree)
		.filter(({ isExplanatory }) => isExplanatory === (sections === 'explanatory'))
		.flatMap(({ heading, blocks }) => [heading, ...blocks])
		.flatMap((node) => followedLinkTargets(node, definitions));
	return fragmentsIn(root, pageFile, urls, target);
}
