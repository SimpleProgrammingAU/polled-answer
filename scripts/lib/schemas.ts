// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The rule that a published schema version never changes (docs/versioning.md, "Schema versions").

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { branchBase, commitsChanging, isShallow, type Commit } from './git.ts';
import { manifestVersion, withoutByteOrderMark } from './workspace.ts';

const schemasPackage = '@polledanswer/schemas';
const directory = 'packages/schemas';
const manifestFile = `${directory}/package.json`;

// A schema version's file, at the path its `$id` gives, such as `packages/schemas/trace/1.json`.
const schemaFile = /^packages\/schemas\/[^\/]+\/[1-9]\d*\.json$/v;

const rule = 'docs/versioning.md, "Schema versions"';

// The schemas package's version at a commit, or nothing (`''`) when it has none, or isn't there.
function versionAt(commit: Commit): string {
	const manifest = commit.read(manifestFile)?.toString();
	return manifest === undefined ? '' : manifestVersion(withoutByteOrderMark(manifest));
}

// The commit that released a version of the schemas package: going back from a commit at that
// version, the earliest before the version was another. On the main branch, that's the release PR's
// merge commit, which gets the version's tag (CONTRIBUTING.md, "Tagging a package release").
function releaseOf(version: string, from: Commit, root: string): Commit {
	let release = from;
	for (const commit of commitsChanging(root, from, manifestFile)) {
		if (versionAt(commit) !== version) {
			break;
		}
		release = commit;
	}
	return release;
}

/**
Checks that each published schema version's file is still there, byte for byte (docs/versioning.md, "Schema versions"). A package release publishes the schema versions it holds, so the published ones are those in the commit that gave the schemas package the version it had where the branch left the main branch. A schema version added since then isn't published yet, and can still change.
@param root - The repository's root.
@returns A message for each published file that has changed or gone, or one saying why there's nothing to compare with, or none.
@throws An {@link Error} with what Git says when it can't read the history.
@example
```ts
publishedSchemaViolations('.'); // []
```
*/
export function publishedSchemaViolations(root: string): string[] {
	const unchecked = `Nothing checks that a published schema version in ${directory} hasn't changed, since the package release that published it can't be read:`;
	const base = branchBase(root);
	if (typeof base === 'string') {
		return [`${unchecked} ${base}`];
	}
	const version = versionAt(base);
	// A package that isn't there yet, or is at 0.0.0, has never been released.
	if (version === '' || version === '0.0.0') {
		return [];
	}
	if (isShallow(root)) {
		return [
			`${unchecked} this is a shallow clone, whose history may stop after it. Fetch the whole history, with git fetch --unshallow.`,
		];
	}
	const release = releaseOf(version, base, root);
	const published = release.list(directory).filter((file) => schemaFile.test(file));
	return published.flatMap((file) => {
		const full = path.join(root, file);
		if (!existsSync(full)) {
			return [
				`${file} is gone, though ${schemasPackage} ${version} published it. No schema version is ever removed, because verifiers keep supporting every one (${rule}).`,
			];
		}
		// Bytes, not text: the file is its own source (ADR 0015), which others may copy or hash.
		return release.read(file)?.equals(readFileSync(full)) === true
			? []
			: [
					`${file} isn't byte for byte the file that ${schemasPackage} ${version} published. A published schema version never changes: put it back, and make the change in a new version beside it (${rule}).`,
				];
	});
}
