// Copyright 2026 Sam Janda
// SPDX-License-Identifier: Apache-2.0

// The rule that a published schema version never changes (docs/versioning.md, "Schema versions").

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { mainHistory, type Commit, type MainHistory } from './git.ts';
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
	readonly commit: Commit;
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

// What's wrong with a published schema version's file now: that it's gone, or that it isn't byte for
// byte the one its release published. Bytes, not text, since the file is its own source (ADR 0015),
// which others may copy or hash.
function unchangedViolations(root: string, file: string, { version, commit }: Release): string[] {
	const full = path.join(root, file);
	if (!existsSync(full)) {
		return [
			`${file} is gone, though @polledanswer/schemas ${version} published it. No schema version is ever removed, because verifiers keep supporting every one (${rule}).`,
		];
	}
	return commit.read(file)?.equals(readFileSync(full)) === true
		? []
		: [
				`${file} isn't byte for byte the file that @polledanswer/schemas ${version} published. A published schema version never changes: put it back, and make the change in a new version beside it (${rule}).`,
			];
}

/**
Checks that each published schema version's file is still there, byte for byte (docs/versioning.md, "Schema versions"). The first package release that holds a schema version publishes it, so each file is compared with the one in that release. It goes by the releases on the main branch that this branch holds. A schema version that none of them holds isn't published yet, and can still change.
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
	return [...published].flatMap(([file, release]) => unchangedViolations(root, file, release));
}
