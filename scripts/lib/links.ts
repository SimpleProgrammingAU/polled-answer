// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// Where a link in Markdown leads, worked out as the link rules (eslint/markdown-links.ts) and `pnpm check:methods` both need it.

import { fileURLToPath, pathToFileURL } from 'node:url';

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
