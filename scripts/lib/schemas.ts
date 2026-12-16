// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The rule that a published schema version never changes (docs/versioning.md, "Schema versions").

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { mainHistory, type Commit, type MainCommit, type MainHistory } from './git.ts';
import { isReleased, releaseVersion } from './versions.ts';
import { manifestVersion, withoutByteOrderMark } from './workspace.ts';

const directory = 'packages/schemas';
const manifestFile = `${directory}/package.json`;

// A schema version's file, at the path its `$id` gives, such as `packages/schemas/trace/1.json`.
const schemaFile = /^packages\/schemas\/[^\/]+\/[1-9]\d*\.json$/v;

const rule = 'docs/versioning.md, "Schema versions"';

// A package release of the schemas package: its version, and the commit on the main branch that
// released it.
interface Release {
	readonly version: string;
	readonly commit: MainCommit;
}

// The schemas package's version at a commit, or nothing (`''`) when it has none, or isn't there.
function versionAt(commit: Commit): string {
	const manifest = commit.read(manifestFile)?.toString();
	return manifest === undefined ? '' : manifestVersion(withoutByteOrderMark(manifest));
}

// The schemas package's releases, the oldest first: each commit on the main branch that gave the
// package a version past 0.0.0, which is the release PR's merge. That commit gets the version's tag,
// and the tag is how anyone else finds it (ADR 0011). But the tag comes only after the merge, so
// until then a check that went by tags would leave what was just published free to change.
function releasesIn(history: MainHistory): Release[] {
	const releases: Release[] = [];
	let before = '';
	for (const commit of history.changesTo(manifestFile)) {
		const version = versionAt(commit);
		const release = releaseVersion(version);
		if (version !== before && release !== undefined && isReleased(release)) {
			releases.push({ version, commit });
		}
		before = version;
	}
	return releases;
}

// The release that published each schema version, by its file: the first that holds it. A later one
// holds it too, but could hold a changed copy.
function publishedIn(releases: readonly Release[]): Map<string, Release> {
	const published = new Map<string, Release>();
	for (const release of releases) {
		for (const file of release.commit.list(directory)) {
			if (schemaFile.test(file) && !published.has(file)) {
				published.set(file, release);
			}
		}
	}
	return published;
}

// Whether two files are the same: the same bytes, or both missing. Bytes, not text, since a schema
// version's file is its own source (ADR 0015), which others may copy or hash.
function isSame(a: Buffer | undefined, b: Buffer | undefined): boolean {
	return a === undefined || b === undefined ? a === b : a.equals(b);
}

// What's wrong with a published schema version's file now: that it's gone, or that it isn't byte for
// byte the one its release published. A branch that left the main branch before the release can hold
// an earlier draft of the file, or not have it yet, which merging the main branch in puts right. So
// there, only a change that the branch makes to the file itself is wrong.
function unchangedViolations(
	root: string,
	base: Commit,
	file: string,
	{ version, commit }: Release,
): string[] {
	const full = path.join(root, file);
	const now = existsSync(full) ? readFileSync(full) : undefined;
	if (isSame(now, commit.read(file)) || (!commit.isHeld && isSame(now, base.read(file)))) {
		return [];
	}
	const first = commit.isHeld
		? ''
		: ' This branch left the main branch before that release, so merge the main branch in first.';
	return [
		now === undefined
			? `${file} is gone, though @polledanswer/schemas ${version} published it. No schema version is ever removed, because verifiers keep supporting every one (${rule}).${first}`
			: `${file} isn't byte for byte the file that @polledanswer/schemas ${version} published. A published schema version never changes: put it back, and make the change in a new version beside it (${rule}).${first}`,
	];
}

/**
Checks that each published schema version's file is still there, byte for byte (docs/versioning.md, "Schema versions"). The first package release that holds a schema version publishes it, so each file is compared with the one in that release. It goes by every release on the main branch. When this branch left the main branch before a release, only a file that the branch has changed itself is compared. A schema version that no release holds isn't published yet, and can still change.
@param root - The repository's root.
@returns A message for each published file that has changed or gone, or one saying why there's nothing to compare with, or none.
@throws An {@link Error} with what Git says when it can't read a release.
@throws A {@link SyntaxError} when the schemas package's package.json isn't JSON at a commit that changed it.
@example
```ts
publishedSchemaViolations('.'); // []
```
*/
export function publishedSchemaViolations(root: string): string[] {
	const unchecked = `Nothing checks that a published schema version in ${directory} hasn't changed, since the package releases that published them can't be read:`;
	const history = mainHistory(root);
	if (typeof history === 'string') {
		return [`${unchecked} ${history}`];
	}
	if (history.isShallow) {
		return [
			`${unchecked} this is a shallow clone, whose history may stop after them. Fetch the whole history, with git fetch --unshallow.`,
		];
	}
	const published = publishedIn(releasesIn(history));
	return [...published].flatMap(([file, release]) =>
		unchangedViolations(root, history.base, file, release),
	);
}
